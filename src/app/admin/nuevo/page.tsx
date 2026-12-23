import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import OrderForm from '@/components/OrderForm'
import { loadMenu } from '@/lib/menu-server'
import { todayDate } from '@/lib/date'
import { cleanGuestName } from '@/lib/orders'
import type { Order } from '@/types'

export const revalidate = 0

/** Un admin pone el pedido de hoy de otra persona: con cuenta (?user=) o invitado sin cuenta (?invitado=nombre). */
export default async function AdminNewOrderPage({ searchParams }: { searchParams: Promise<{ user?: string; invitado?: string }> }) {
  const { user: userId, invitado } = await searchParams

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('is_admin').eq('id', user.id).single()
  if (!profile?.is_admin) redirect('/')

  const guestName = cleanGuestName(invitado)
  let name = guestName
  if (!guestName) {
    if (!userId) redirect('/admin')
    const admin = createAdminClient()
    const { data: target } = await admin.from('profiles').select('display_name').eq('id', userId).maybeSingle()
    if (!target) redirect('/admin')
    name = target.display_name

    // Si esa persona ya tiene pedido hoy, se edita el suyo en vez de crear otro
    const { data: existing } = await admin.from('orders').select('*').eq('user_id', userId).eq('order_date', todayDate()).maybeSingle() as { data: Order | null }
    if (existing) redirect(`/admin/editar/${existing.id}`)
  }

  return (
    <div>
      <div className="mb-6">
        <p className="text-xs font-bold tracking-wide mb-1" style={{ color: 'var(--muted)' }}>
          {guestName ? 'NUEVO PEDIDO DE HOY PARA UN INVITADO' : 'NUEVO PEDIDO DE HOY PARA'}
        </p>
        <h1 className="text-3xl font-extrabold">{name}</h1>
      </div>
      <OrderForm existing={null} menu={await loadMenu()} adminEdit
        forUserId={guestName ? undefined : userId} forGuestName={guestName || undefined} />
    </div>
  )
}
