import { createAdminClient } from '@/lib/supabase/admin'
import { requireCollector } from '@/lib/auth'
import { pickDate, shortDay } from '@/lib/date'
import { money } from '@/lib/menu'
import { deleteClaims } from '@/lib/claims'
import { logAudit } from '@/lib/audit'
import { NextResponse } from 'next/server'

/** Marca como pagados todos los pedidos de un día (hoy si no se indica) que sigan pendientes. */
export async function POST(req: Request) {
  const auth = await requireCollector()
  if ('error' in auth) return auth.error

  const { date } = await req.json().catch(() => ({}))
  const day = pickDate(date)

  const admin = createAdminClient()
  const { data: done, error } = await admin.from('orders')
    .update({ paid: true, paid_at: new Date().toISOString() })
    .eq('order_date', day)
    .neq('protein', 'no_por_hoy')
    .eq('paid', false)
    .select('id, total')
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  await deleteClaims((done ?? []).map(o => `c:${o.id}`)) // ya pagados: se borran sus comprobantes
  if ((done ?? []).length > 0) {
    const total = (done ?? []).reduce((n, o) => n + Number(o.total), 0)
    await logAudit({
      actor: auth.staff, action: 'mark_all_paid', module: 'cevichao', amount: total,
      detail: `${done!.length} pedido${done!.length !== 1 ? 's' : ''} del ${shortDay(day)} · ${money(total)}`,
    })
  }

  return NextResponse.json({ ok: true })
}
