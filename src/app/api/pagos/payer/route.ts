import { createAdminClient } from '@/lib/supabase/admin'
import { requireCollector } from '@/lib/auth'
import { shortDay, todayDate } from '@/lib/date'
import { logAudit, nameOfUser } from '@/lib/audit'
import { getSavedAccount, nextPayerAccount } from '@/lib/saved-account'
import { NextResponse } from 'next/server'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Define quién pagó la cuenta en el local (o lo quita con userId = null).
 * Su pedido se marca como pagado: no se cobra a sí mismo.
 * Si había otro pagador antes, su pedido vuelve a pendiente.
 */
export async function POST(req: Request) {
  const auth = await requireCollector()
  if ('error' in auth) return auth.error

  const { userId } = await req.json().catch(() => ({}))
  if (userId !== null && !(typeof userId === 'string' && UUID.test(userId))) {
    return NextResponse.json({ error: 'Usuario inválido' }, { status: 400 })
  }

  const admin = createAdminClient()
  const today = todayDate()

  const { data: current } = await admin.from('settings').select('value').eq('key', 'payer').maybeSingle()
  const [prevDate, prevId] = String(current?.value ?? '').split('|')
  if (prevDate === today && prevId && prevId !== userId) {
    await admin.from('orders').update({ paid: false, paid_at: null })
      .eq('user_id', prevId).eq('order_date', today)
  }

  const { error } = await admin.from('settings').upsert([
    { key: 'payer', value: userId ? `${today}|${userId}` : '' },
    // Historial: quién pagó cada día (lo usa Morosos para decir a quién se le debe)
    { key: `payer_day:${today}`, value: userId ?? '' },
  ])
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  await logAudit({
    actor: auth.staff, action: 'set_payer', module: 'cevichao', targetUserId: userId, targetName: await nameOfUser(userId),
    detail: userId ? `Pagador del ${shortDay(today)}` : `Quitó el pagador del ${shortDay(today)}`,
  })

  if (userId) {
    await admin.from('orders').update({ paid: true, paid_at: new Date().toISOString() })
      .eq('user_id', userId).eq('order_date', today)

    // La cuenta de cobro es de quien paga: se pone la guardada de esta persona (o queda vacía si cambió de pagador y no tiene)
    const { data: cur } = await admin.from('settings').select('key, value').in('key', ['payment_info', 'payment_qr'])
    const c = Object.fromEntries((cur ?? []).map(r => [r.key, String(r.value ?? '')]))
    const next = nextPayerAccount({ info: c.payment_info ?? '', qr: c.payment_qr ?? '' }, prevId, userId, await getSavedAccount(userId))
    if (next) await admin.from('settings').upsert([{ key: 'payment_info', value: next.info }, { key: 'payment_qr', value: next.qr }])
  }

  return NextResponse.json({ ok: true })
}
