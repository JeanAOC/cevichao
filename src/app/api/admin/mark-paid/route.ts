import { createAdminClient } from '@/lib/supabase/admin'
import { getStaff } from '@/lib/auth'
import { todayDate } from '@/lib/date'
import { isPayerToday } from '@/lib/payer'
import { deleteClaims } from '@/lib/claims'
import { debtInfo, logDebtAudit } from '@/lib/audit'
import { NextResponse } from 'next/server'

export async function POST(req: Request) {
  const staff = await getStaff()
  if (!staff) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { orderId, paid } = await req.json().catch(() => ({}))
  if (typeof orderId !== 'string') return NextResponse.json({ error: 'Pedido inválido' }, { status: 400 })

  const admin = createAdminClient()

  // Cobradores y admins marcan cualquier pedido; el pagador de hoy solo los pedidos de hoy
  if (!staff.canCollect) {
    const { data: o } = await admin.from('orders').select('order_date').eq('id', orderId).maybeSingle()
    const allowed = !!o && o.order_date === todayDate() && await isPayerToday('cevichao', staff.userId)
    if (!allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const info = await debtInfo(`c:${orderId}`)
  const { error } = await admin.from('orders').update({
    paid: !!paid,
    paid_at: paid ? new Date().toISOString() : null,
  }).eq('id', orderId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (paid) await deleteClaims([`c:${orderId}`]) // ya pagado: el comprobante (si había) se borra
  await logDebtAudit(staff, paid ? 'mark_paid' : 'unmark_paid', info, staff.canCollect ? '' : 'Lo marcó el pagador del día')

  return NextResponse.json({ ok: true })
}
