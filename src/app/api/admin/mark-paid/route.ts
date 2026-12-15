import { createAdminClient } from '@/lib/supabase/admin'
import { requireCollector } from '@/lib/auth'
import { deleteClaims } from '@/lib/claims'
import { debtInfo, logDebtAudit } from '@/lib/audit'
import { NextResponse } from 'next/server'

export async function POST(req: Request) {
  const auth = await requireCollector()
  if ('error' in auth) return auth.error

  const { orderId, paid } = await req.json().catch(() => ({}))
  if (typeof orderId !== 'string') return NextResponse.json({ error: 'Pedido inválido' }, { status: 400 })

  const admin = createAdminClient()
  const info = await debtInfo(`c:${orderId}`)
  const { error } = await admin.from('orders').update({
    paid: !!paid,
    paid_at: paid ? new Date().toISOString() : null,
  }).eq('id', orderId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (paid) await deleteClaims([`c:${orderId}`]) // ya pagado: el comprobante (si había) se borra
  await logDebtAudit(auth.staff, paid ? 'mark_paid' : 'unmark_paid', info)

  return NextResponse.json({ ok: true })
}
