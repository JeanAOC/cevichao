import { createAdminClient } from '@/lib/supabase/admin'
import { getStaff } from '@/lib/auth'
import { isPayerToday } from '@/lib/payer'
import { pickDate, shortDay, todayDate } from '@/lib/date'
import { money } from '@/lib/menu'
import { deleteClaims } from '@/lib/claims'
import { logAudit, nameMapOf } from '@/lib/audit'
import { NextResponse } from 'next/server'

/** Marca como pagados todos los pedidos de un día (hoy si no se indica) que sigan pendientes. */
export async function POST(req: Request) {
  const staff = await getStaff()
  if (!staff) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  // Cobradores y admins: cualquier día. El pagador de hoy: solo hoy.
  const asPayer = !staff.canCollect
  if (asPayer && !(await isPayerToday('cevichao', staff.userId))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const auth = { staff }

  const { date } = await req.json().catch(() => ({}))
  const day = asPayer ? todayDate() : pickDate(date)

  const admin = createAdminClient()
  const { data: done, error } = await admin.from('orders')
    .update({ paid: true, paid_at: new Date().toISOString() })
    .eq('order_date', day)
    .neq('protein', 'no_por_hoy')
    .eq('paid', false)
    .select('id, total, user_id, guest_name')
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  await deleteClaims((done ?? []).map(o => `c:${o.id}`)) // ya pagados: se borran sus comprobantes
  if ((done ?? []).length > 0) {
    const total = (done ?? []).reduce((n, o) => n + Number(o.total), 0)
    const names = await nameMapOf(done!.map(o => o.user_id))
    await logAudit({
      actor: auth.staff, action: 'mark_all_paid', module: 'cevichao', amount: total,
      detail: `${done!.length} pedido${done!.length !== 1 ? 's' : ''} del ${shortDay(day)} · ${money(total)}`,
      meta: {
        date: day,
        people: done!.map(o => ({ name: (o.user_id ? names.get(o.user_id) : null) ?? o.guest_name ?? 'Usuario', amount: Number(o.total) })),
      },
    })
  }

  return NextResponse.json({ ok: true })
}
