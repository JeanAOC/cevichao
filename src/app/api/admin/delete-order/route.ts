import { createAdminClient } from '@/lib/supabase/admin'
import { requireCollector } from '@/lib/auth'
import { deleteClaims } from '@/lib/claims'
import { NextResponse } from 'next/server'

/** Borra un pedido (de cualquier día). Lo pueden hacer admins y cobradores (los admins también cobran). */
export async function POST(req: Request) {
  const auth = await requireCollector()
  if ('error' in auth) return auth.error

  const { orderId } = await req.json().catch(() => ({}))
  if (typeof orderId !== 'string') return NextResponse.json({ error: 'Pedido inválido' }, { status: 400 })
  const admin = createAdminClient()
  const { error } = await admin.from('orders').delete().eq('id', orderId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  await deleteClaims([`c:${orderId}`])

  return NextResponse.json({ ok: true })
}
