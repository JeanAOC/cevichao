import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { todayDate } from '@/lib/date'
import { cleanGuestName, sanitizeOrder } from '@/lib/orders'
import { loadMenu } from '@/lib/menu-server'
import { NextResponse } from 'next/server'

/**
 * Un admin crea el pedido de HOY de otra persona:
 *  - con cuenta (`userId`): si ya tenía uno hoy, lo reemplaza;
 *  - invitado sin cuenta (`guestName`): siempre es un pedido nuevo (user_id null, nombre en guest_name).
 */
export async function POST(req: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: profile } = await supabase.from('profiles').select('is_admin').eq('id', user.id).single()
  if (!profile?.is_admin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await req.json().catch(() => null)
  const userId = typeof body?.userId === 'string' ? body.userId : ''
  const guestName = cleanGuestName(body?.guestName)
  // El total lo recalcula el servidor; la fecha también la pone el servidor
  const order = sanitizeOrder(body?.payload, await loadMenu())
  if ((!userId && !guestName) || !order) return NextResponse.json({ error: 'Pedido inválido' }, { status: 400 })

  const admin = createAdminClient()
  const today = todayDate()

  if (!userId) {
    const { error } = await admin.from('orders').insert({ ...order, user_id: null, guest_name: guestName, order_date: today })
    if (error) {
      const missing = /guest_name|null value in column "user_id"|schema cache/i.test(error.message)
      return NextResponse.json({
        error: missing ? 'Falta correr en Supabase la migración 2026-12-23-invitados-cevichao.sql' : error.message,
      }, { status: 500 })
    }
    return NextResponse.json({ ok: true })
  }

  const { data: target } = await admin.from('profiles').select('id').eq('id', userId).maybeSingle()
  if (!target) return NextResponse.json({ error: 'No se encontró esa cuenta' }, { status: 404 })

  const { data: existing } = await admin.from('orders').select('id').eq('user_id', userId).eq('order_date', today).maybeSingle()
  const { error } = existing
    ? await admin.from('orders').update(order).eq('id', existing.id)
    : await admin.from('orders').insert({ ...order, user_id: userId, order_date: today })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Igual que al guardar su propio pedido: si esa persona es quien paga hoy, queda como pagado
  const { data: payer } = await admin.from('settings').select('value').eq('key', 'payer').maybeSingle()
  if (payer?.value === `${today}|${userId}` && order.protein !== 'no_por_hoy') {
    await admin.from('orders')
      .update({ paid: true, paid_at: new Date().toISOString() })
      .eq('user_id', userId).eq('order_date', today)
  }

  return NextResponse.json({ ok: true })
}
