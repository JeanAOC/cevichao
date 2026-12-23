import { redirect } from 'next/navigation'
import Link from 'next/link'
import { getStaff } from '@/lib/auth'
import { isPayerToday, payerCandidates } from '@/lib/payer'
import { createAdminClient } from '@/lib/supabase/admin'
import { dayLabel, pickDate, todayDate } from '@/lib/date'
import DayPicker from '@/components/DayPicker'
import { loadClaims, signedProofUrls } from '@/lib/claims'
import ReviewControls from '@/app/morosos/ReviewControls'
import ActionButton from '@/components/ActionButton'
import type { Order } from '@/types'
import { orderName } from '@/lib/orders'
import LockButton from '@/app/admin/LockButton'
import MarkPaidButton from '@/app/admin/MarkPaidButton'
import MarkAllButton from './MarkAllButton'
import PayerSelect from './PayerSelect'
import AccountForm from './AccountForm'
import QrForm from './QrForm'
import { parseAccount } from '@/lib/payment'

export const revalidate = 0

const TABS = [
  { id: 'cobros', label: 'Cobros', icon: '💵' },
  { id: 'pagador', label: 'Pagador', icon: '🙋' },
  { id: 'cierre', label: 'Cierre', icon: '🔒' },
  { id: 'datos', label: 'Datos de cobro', icon: '🏦' },
] as const
type TabId = (typeof TABS)[number]['id']

function Card({ title, hint, action, children }: { title: string; hint?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border p-5 shadow-card" style={{ background: 'var(--card)', borderColor: 'var(--border)' }}>
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <h2 className="font-extrabold text-xl">{title}</h2>
          {hint && <p className="text-sm mt-0.5" style={{ color: 'var(--muted)' }}>{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

export default async function PagosPage({ searchParams }: { searchParams: Promise<{ tab?: string; fecha?: string }> }) {
  const staff = await getStaff()
  if (!staff) redirect('/login')
  // Cobradores y admins entran completo. El pagador de hoy entra solo a «Cobros» de hoy (marcar quién le pagó).
  const payerOnly = !staff.canCollect
  if (payerOnly && !(await isPayerToday('cevichao', staff.userId))) redirect('/dashboard')

  const { tab: rawTab, fecha } = await searchParams
  const tab: TabId = !payerOnly && TABS.some(t => t.id === rawTab) ? (rawTab as TabId) : 'cobros'

  const admin = createAdminClient()
  const today = todayDate()
  // Cobros de otro día (?fecha=): solo en la pestaña de cobros; las demás pestañas son siempre de hoy
  const date = tab === 'cobros' && !payerOnly ? pickDate(fecha, today) : today
  const isToday = date === today

  const [{ data: orders }, { data: settings }, { data: oldUnpaid }] = await Promise.all([
    admin.from('orders').select('*, profile:profiles(display_name)')
      .eq('order_date', date).order('created_at', { ascending: true }) as unknown as Promise<{ data: Order[] | null }>,
    admin.from('settings').select('key, value').in('key', ['orders_locked', 'payer', 'payment_info', 'payment_qr']),
    // Días anteriores con pedidos sin pagar (para saltar directo a ellos)
    admin.from('orders').select('order_date').lt('order_date', today).eq('paid', false).neq('protein', 'no_por_hoy')
      .order('order_date', { ascending: false }).limit(500),
  ])

  // Avisos «Ya pagué» por revisar: se revisan en Morosos (ahí se avisa que la foto se borra al aprobar)
  const pendingClaims = new Map((await loadClaims()).filter(c => c.status === 'pending').map(c => [c.debt_id, c]))

  const proofUrls = staff.isAdmin
    ? await signedProofUrls([...pendingClaims.values()].map(c => c.proof_path).filter((p): p is string => !!p))
    : new Map<string, string>()

  const counts = new Map<string, number>()
  for (const r of oldUnpaid ?? []) counts.set(r.order_date, (counts.get(r.order_date) ?? 0) + 1)
  const pendingDays = [...counts].slice(0, 14).map(([d, count]) => ({ date: d, count }))

  const s: Record<string, string> = Object.fromEntries((settings ?? []).map(r => [r.key, String(r.value ?? '')]))
  const isLocked = s.orders_locked === 'true'
  // El pagador solo se guarda para el día de hoy; en días anteriores se marca pedido por pedido
  const [payerDate, payerId] = (s.payer ?? '').split('|')
  const payerUserId = payerDate === date && payerId ? payerId : null

  const real = (orders ?? []).filter(o => o.protein !== 'no_por_hoy')
  const isPaid = (o: Order) => o.paid || (!!o.user_id && o.user_id === payerUserId)
  const totalHoy = real.reduce((n, o) => n + Number(o.total), 0)
  const pagado = real.filter(isPaid).reduce((n, o) => n + Number(o.total), 0)
  const falta = totalHoy - pagado
  const pendientes = real.filter(o => !isPaid(o))
  const rows = [...real].sort((a, b) => Number(isPaid(a)) - Number(isPaid(b))) // pendientes primero
  // Todas las cuentas se pueden elegir como pagador (aunque aún no hayan pedido), por eso el nombre sale de esa lista
  const candidates = await payerCandidates(real.map(o => o.user_id).filter((id): id is string => !!id))
  const payerName = candidates.find(c => c.userId === payerUserId)?.name

  const dateLabel = dayLabel(date)

  // Mini indicador al lado de cada pestaña
  const badge: Partial<Record<TabId, string>> = {
    cobros: pendientes.length > 0 ? String(pendientes.length) : '',
    pagador: payerName ? '✓' : '',
    cierre: isLocked ? '🔒' : '',
    datos: s.payment_info || s.payment_qr ? '✓' : '',
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold">Pagos</h1>
          <p className="text-sm mt-0.5" style={{ color: 'var(--muted)' }}>{dateLabel}</p>
        </div>
        {staff.isAdmin && (
          <Link href="/admin" className="text-sm font-bold px-3 min-h-11 inline-flex items-center rounded-lg border shrink-0"
            style={{ borderColor: 'var(--accent)', color: 'var(--accent)' }}>
            Administrar menú →
          </Link>
        )}
      </div>

      {/* Pestañas */}
      {!payerOnly && <nav aria-label="Secciones de pagos" className="tabs-fade flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
        {TABS.map(t => {
          const active = t.id === tab
          return (
            <Link key={t.id} href={t.id === 'cobros' ? '/pagos' : `/pagos?tab=${t.id}`} scroll={false}
              aria-current={active ? 'page' : undefined}
              className="shrink-0 flex items-center gap-1.5 px-4 min-h-11 rounded-xl text-sm font-bold whitespace-nowrap border transition-colors"
              style={active
                ? { background: 'var(--primary)', color: 'var(--primary-fg)', borderColor: 'var(--primary)' }
                : { background: 'var(--card)', color: 'var(--text)', borderColor: 'var(--border)' }}>
              <span aria-hidden>{t.icon}</span>
              {t.label}
              {badge[t.id] && (
                <span className="text-xs px-1.5 rounded-full font-black"
                  style={active
                    ? { background: 'rgb(255 255 255 / 0.25)', color: 'var(--primary-fg)' }
                    : { background: 'color-mix(in srgb, var(--accent) 18%, var(--card))', color: 'var(--accent)' }}>
                  {badge[t.id]}
                </span>
              )}
            </Link>
          )
        })}
      </nav>}

      {/* Cobros */}
      {tab === 'cobros' && (
        <>
          {payerOnly
            ? <p className="text-sm rounded-xl border px-4 py-3" style={{ background: 'var(--card)', borderColor: 'var(--border)', color: 'var(--muted)' }}>
                Hoy te pagan a ti. Marca a quien ya te pagó; lo demás lo maneja el administrador.
              </p>
            : <DayPicker basePath="/pagos" date={date} today={today} pendingDays={pendingDays} />}

          <div className="grid grid-cols-3 gap-3">
            {[
              { label: 'Total', value: totalHoy, color: 'var(--text)' },
              { label: 'Pagado', value: pagado, color: 'var(--success)' },
              { label: 'Falta', value: falta, color: falta > 0 ? 'var(--accent)' : 'var(--muted)' },
            ].map(x => (
              <div key={x.label} className="rounded-2xl border p-4 text-center shadow-card" style={{ background: 'var(--card)', borderColor: 'var(--border)' }}>
                <p className="text-2xl font-extrabold font-display" style={{ color: x.color }}>${x.value.toFixed(2)}</p>
                <p className="text-xs mt-0.5" style={{ color: 'var(--muted)' }}>{x.label}</p>
              </div>
            ))}
          </div>

          <Card title={`${isToday ? 'Pedidos de hoy' : 'Pedidos del día'} (${real.length})`}
            hint={pendientes.length > 0 ? `${pendientes.length} sin pagar` : real.length > 0 ? 'Todos pagaron 🎉' : undefined}
            action={pendientes.length > 0
              ? <MarkAllButton pending={pendientes.length} date={date}
                  withProof={pendientes.filter(o => pendingClaims.get(`c:${o.id}`)?.proof_path).length} />
              : undefined}>
            {real.length === 0 ? (
              <p className="text-center py-6" style={{ color: 'var(--muted)' }}>{isToday ? 'Nadie ha pedido todavía' : 'Ese día no hubo pedidos'}</p>
            ) : (
              <ul>
                {rows.map(o => {
                  const isPayer = !!o.user_id && o.user_id === payerUserId
                  const name = orderName(o)
                  return (
                    <li key={o.id} className="flex items-center gap-3 py-3 border-t first:border-t-0" style={{ borderColor: 'var(--border)' }}>
                      <div className="w-10 h-10 rounded-full flex items-center justify-center font-black shrink-0"
                        style={isPaid(o)
                          ? { background: 'var(--success)', color: 'var(--success-fg)' }
                          : { background: 'var(--accent)', color: 'var(--accent-fg)' }}>
                        {name[0].toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-bold truncate leading-tight">{name}</p>
                        <p className="text-sm font-extrabold font-display" style={{ color: 'var(--accent)' }}>${Number(o.total).toFixed(2)}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {isPayer
                          ? <span className="chip chip-info">Pagó en el local</span>
                          : staff.isAdmin && pendingClaims.has(`c:${o.id}`) && !o.paid
                            ? <ReviewControls compact debtId={`c:${o.id}`} who={name}
                                method={pendingClaims.get(`c:${o.id}`)!.method}
                                proofUrl={proofUrls.get(pendingClaims.get(`c:${o.id}`)!.proof_path ?? '') ?? null} />
                            : <MarkPaidButton orderId={o.id} paid={o.paid} />}
                        {!payerOnly && (
                          <ActionButton endpoint="/api/admin/delete-order" body={{ orderId: o.id }} variant="danger" confirmText="Sí, borrar">
                            🗑
                          </ActionButton>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>
        </>
      )}

      {/* Pagador */}
      {tab === 'pagador' && (
        <Card title="¿Quién pagó en el local?"
          hint="Su pedido queda como pagado y no se le cobra a sí mismo. Los demás le pagan a esta persona.">
          {/* Todas las cuentas: quien va a pagar al local puede elegirse antes de poner su pedido */}
          <PayerSelect current={payerUserId} people={candidates} />
          {payerName && (
            <p className="text-sm mt-3" style={{ color: 'var(--muted)' }}>
              Hoy le pagan a <span className="font-bold" style={{ color: 'var(--text)' }}>{payerName}</span>.
              Falta que le paguen <span className="font-bold" style={{ color: 'var(--accent)' }}>${falta.toFixed(2)}</span>.
            </p>
          )}
        </Card>
      )}

      {/* Cierre */}
      {tab === 'cierre' && (
        <Card title="Cerrar pedidos"
          hint={isLocked ? 'Cerrados: nadie puede pedir, editar ni cancelar.' : 'Ciérralos cuando el pedido ya llegó al local.'}
          action={<LockButton locked={isLocked} />}>
          <p className="text-sm font-semibold" style={{ color: isLocked ? 'var(--danger)' : 'var(--success)' }}>
            {isLocked ? '🔒 Los pedidos están cerrados' : '🔓 Los pedidos están abiertos'}
          </p>
        </Card>
      )}

      {/* Datos de cobro */}
      {tab === 'datos' && (
        <>
          <Card title="Cuenta bancaria" hint="Lo ven todos en «Mi pedido» mientras no hayan pagado.">
            <AccountForm initial={parseAccount(s.payment_info)?.legacy ? null : parseAccount(s.payment_info)} />
          </Card>
          <Card title="Código QR" hint="Opcional. Se muestra junto a la cuenta.">
            <QrForm initialQr={s.payment_qr ?? ''} />
          </Card>
        </>
      )}
    </div>
  )
}
