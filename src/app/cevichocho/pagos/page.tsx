import { redirect } from 'next/navigation'
import { getStaff } from '@/lib/auth'
import { isPayerToday, payerCandidates } from '@/lib/payer'
import { createAdminClient } from '@/lib/supabase/admin'
import { dayLabel, pickDate, todayDate } from '@/lib/date'
import DayPicker from '@/components/DayPicker'
import { loadClaims, signedProofUrls } from '@/lib/claims'
import ReviewControls from '@/app/morosos/ReviewControls'
import { CHOCHO_KEYS, chochoLabel, itemsOfOrder, type ChochoOrder } from '@/lib/chocho'
import { loadChochoMenu, loadChochoSettings } from '@/lib/chocho-server'
import { parseAccount } from '@/lib/payment'
import { money } from '@/lib/menu'
import TabNav from '@/components/TabNav'
import ActionButton from '@/components/ActionButton'
import AccountForm from '@/app/(app)/pagos/AccountForm'
import QrForm from '@/app/(app)/pagos/QrForm'
import ChochoPayerSelect from './PayerSelect'
import ChochoMenuEditor from './MenuEditor'

export const revalidate = 0

const ENDPOINT = '/api/chocho/admin'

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

export default async function ChochoPagosPage({ searchParams }: { searchParams: Promise<{ tab?: string; fecha?: string }> }) {
  const staff = await getStaff()
  if (!staff) redirect('/login')
  // Cobradores y admins entran completo. El pagador de hoy entra solo a «Cobros» de hoy (marcar quién le pagó).
  const payerOnly = !staff.canCollect
  if (payerOnly && !(await isPayerToday('cevichocho', staff.userId))) redirect('/cevichocho')

  const { tab: rawTabParam, fecha } = await searchParams
  const rawTab = payerOnly ? 'cobros' : rawTabParam
  const today = todayDate()
  // Cobros de otro día (?fecha=): solo en la pestaña de cobros; las demás pestañas son siempre de hoy
  const date = (rawTab ?? 'cobros') === 'cobros' && !payerOnly ? pickDate(fecha, today) : today
  const isToday = date === today

  const db = createAdminClient()
  const [{ menu, missing }, s, { data }, { data: oldUnpaid }] = await Promise.all([
    loadChochoMenu(),
    loadChochoSettings(),
    db.from('chocho_orders').select('*, profile:profiles(display_name)')
      .eq('order_date', date).order('created_at', { ascending: true }),
    // Días anteriores con pedidos sin pagar (para saltar directo a ellos)
    db.from('chocho_orders').select('order_date').lt('order_date', today).eq('paid', false)
      .order('order_date', { ascending: false }).limit(500),
  ])
  const orders = (data ?? []) as unknown as ChochoOrder[]

  // Avisos «Ya pagué» por revisar: se revisan en Morosos (ahí se avisa que la foto se borra al aprobar)
  const pendingClaims = new Map((await loadClaims()).filter(c => c.status === 'pending').map(c => [c.debt_id, c]))

  const proofUrls = staff.isAdmin
    ? await signedProofUrls([...pendingClaims.values()].map(c => c.proof_path).filter((p): p is string => !!p))
    : new Map<string, string>()

  const counts = new Map<string, number>()
  for (const r of oldUnpaid ?? []) counts.set(r.order_date, (counts.get(r.order_date) ?? 0) + 1)
  const pendingDays = [...counts].slice(0, 14).map(([d, count]) => ({ date: d, count }))

  const isLocked = s[CHOCHO_KEYS.locked] === 'true'
  // El pagador solo se guarda para el día de hoy; en días anteriores se marca pedido por pedido
  const [payerDate, payerId] = (s[CHOCHO_KEYS.payer] ?? '').split('|')
  const payerUserId = payerDate === date && payerId ? payerId : null
  // Todas las cuentas se pueden elegir como pagador (aunque aún no hayan pedido), por eso el nombre sale de esa lista
  const candidates = await payerCandidates(orders.map(o => o.user_id))
  const payerName = candidates.find(c => c.userId === payerUserId)?.name

  const isPaid = (o: ChochoOrder) => o.paid || o.user_id === payerUserId
  const totalHoy = orders.reduce((n, o) => n + Number(o.total), 0)
  const pagado = orders.filter(isPaid).reduce((n, o) => n + Number(o.total), 0)
  const falta = totalHoy - pagado
  const pendientes = orders.filter(o => !isPaid(o))
  const rows = [...orders].sort((a, b) => Number(isPaid(a)) - Number(isPaid(b)))

  const tabs = [
    { id: 'cobros', label: 'Cobros', icon: '💵', badge: pendientes.length > 0 ? String(pendientes.length) : undefined },
    { id: 'pagador', label: 'Pagador', icon: '🙋', badge: payerName ? '✓' : undefined },
    { id: 'cierre', label: 'Cierre', icon: '🔒', badge: isLocked ? '🔒' : undefined },
    { id: 'datos', label: 'Datos de cobro', icon: '🏦', badge: s[CHOCHO_KEYS.info] || s[CHOCHO_KEYS.qr] ? '✓' : undefined },
    ...(staff.isAdmin ? [{ id: 'menu', label: 'Menú', icon: '📖' }] : []),
  ]
  const tab = tabs.some(t => t.id === rawTab) ? (rawTab as string) : 'cobros'

  const dateLabel = dayLabel(date)

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-3xl font-extrabold">Pagos · Cevichocho</h1>
        <p className="text-sm mt-0.5" style={{ color: 'var(--muted)' }}>{dateLabel}</p>
      </div>

      {missing && (
        <div className="rounded-2xl border p-5" style={{ background: 'color-mix(in srgb, var(--accent) 10%, var(--card))', borderColor: 'var(--accent)' }}>
          <p className="font-black">Falta activar Cevichocho</p>
          <p className="text-sm">Ejecuta <code className="font-bold">migrations/2026-11-15-cevichocho.sql</code> en Supabase y recarga.</p>
        </div>
      )}

      {!payerOnly && <TabNav ariaLabel="Secciones de pagos de Cevichocho" basePath="/cevichocho/pagos" defaultTab="cobros" active={tab} tabs={tabs} />}

      {tab === 'cobros' && (
        <>
          {payerOnly
            ? <p className="text-sm rounded-xl border px-4 py-3" style={{ background: 'var(--card)', borderColor: 'var(--border)', color: 'var(--muted)' }}>
                Hoy te pagan a ti. Marca a quien ya te pagó; lo demás lo maneja el administrador.
              </p>
            : <DayPicker basePath="/cevichocho/pagos" date={date} today={today} pendingDays={pendingDays} />}

          <div className="grid grid-cols-3 gap-3">
            {[
              { label: 'Total', value: totalHoy, color: 'var(--text)' },
              { label: 'Pagado', value: pagado, color: 'var(--success)' },
              { label: 'Falta', value: falta, color: falta > 0 ? 'var(--accent)' : 'var(--muted)' },
            ].map(x => (
              <div key={x.label} className="rounded-2xl border p-4 text-center shadow-card" style={{ background: 'var(--card)', borderColor: 'var(--border)' }}>
                <p className="text-2xl font-extrabold font-display" style={{ color: x.color }}>{money(x.value)}</p>
                <p className="text-xs mt-0.5" style={{ color: 'var(--muted)' }}>{x.label}</p>
              </div>
            ))}
          </div>

          <Card title={`${isToday ? 'Pedidos de hoy' : 'Pedidos del día'} (${orders.length})`}
            hint={pendientes.length > 0 ? `${pendientes.length} sin pagar` : orders.length > 0 ? 'Todos pagaron 🎉' : undefined}
            action={pendientes.length > 0
              ? <ActionButton endpoint={ENDPOINT} body={{ action: 'markAllPaid', date }} variant="success"
                  confirmText={(() => {
                    const n = pendientes.filter(o => pendingClaims.get(`h:${o.id}`)?.proof_path).length
                    return n > 0 ? `Sí, marcar todos (⚠️ ${n} comprobante${n !== 1 ? 's se borran' : ' se borra'})` : 'Sí, marcar todos'
                  })()}>Marcar todos pagados</ActionButton>
              : undefined}>
            {orders.length === 0 ? (
              <p className="text-center py-6" style={{ color: 'var(--muted)' }}>{isToday ? 'Nadie ha pedido todavía' : 'Ese día no hubo pedidos'}</p>
            ) : (
              <ul>
                {rows.map(o => {
                  const name = o.profile?.display_name ?? 'Usuario'
                  const isPayer = o.user_id === payerUserId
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
                        <p className="text-xs truncate" style={{ color: 'var(--muted)' }}>
                          {itemsOfOrder(menu, o.items).map(([k, n]) => `${n > 1 ? `${n}× ` : ''}${chochoLabel(menu, k)}`).join(', ')}
                        </p>
                        <p className="text-sm font-extrabold font-display" style={{ color: 'var(--accent)' }}>{money(Number(o.total))}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {isPayer
                          ? <span className="chip chip-info">Pagó en el local</span>
                          : staff.isAdmin && pendingClaims.has(`h:${o.id}`) && !o.paid
                            ? <ReviewControls compact debtId={`h:${o.id}`} who={name}
                                method={pendingClaims.get(`h:${o.id}`)!.method}
                                proofUrl={proofUrls.get(pendingClaims.get(`h:${o.id}`)!.proof_path ?? '') ?? null} />
                            : <ActionButton endpoint={ENDPOINT} body={{ action: 'setPaid', orderId: o.id, paid: !o.paid }} variant={o.paid ? 'success' : 'ghost'}>
                                {o.paid ? '✓ Pagado' : 'Marcar pagado'}
                              </ActionButton>}
                        {!payerOnly && (
                          <ActionButton endpoint={ENDPOINT} body={{ action: 'deleteOrder', orderId: o.id }} variant="danger" confirmText="Sí, borrar">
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

      {tab === 'pagador' && (
        <Card title="¿Quién pagó en el local?"
          hint="Su pedido queda como pagado y no se le cobra a sí mismo. Los demás le pagan a esta persona.">
          {/* Todas las cuentas: quien va a pagar al local puede elegirse antes de poner su pedido */}
          <ChochoPayerSelect current={payerUserId} people={candidates} />
          {payerName && (
            <p className="text-sm mt-3" style={{ color: 'var(--muted)' }}>
              Hoy le pagan a <span className="font-bold" style={{ color: 'var(--text)' }}>{payerName}</span>.
              Falta que le paguen <span className="font-bold" style={{ color: 'var(--accent)' }}>{money(falta)}</span>.
            </p>
          )}
        </Card>
      )}

      {tab === 'cierre' && (
        <Card title="Cerrar pedidos"
          hint={isLocked ? 'Cerrados: nadie puede pedir, editar ni cancelar.' : 'Ciérralos cuando el pedido ya llegó al local.'}
          action={<ActionButton endpoint={ENDPOINT} body={{ action: 'setLock', locked: !isLocked }} variant={isLocked ? 'success' : 'ghost'}>
            {isLocked ? '🔓 Abrir pedidos' : '🔒 Cerrar pedidos'}
          </ActionButton>}>
          <p className="text-sm font-semibold" style={{ color: isLocked ? 'var(--danger)' : 'var(--success)' }}>
            {isLocked ? '🔒 Los pedidos están cerrados' : '🔓 Los pedidos están abiertos'}
          </p>
        </Card>
      )}

      {tab === 'datos' && (
        <>
          <Card title="Cuenta bancaria" hint="La ven todos en «Mi pedido» mientras no hayan pagado.">
            <AccountForm initial={parseAccount(s[CHOCHO_KEYS.info])?.legacy ? null : parseAccount(s[CHOCHO_KEYS.info])}
              endpoint={ENDPOINT} extra={{ action: 'savePayment' }} />
          </Card>
          <Card title="Código QR" hint="Opcional. Se muestra junto a la cuenta.">
            <QrForm initialQr={s[CHOCHO_KEYS.qr] ?? ''} endpoint={ENDPOINT} extra={{ action: 'savePayment' }} />
          </Card>
        </>
      )}

      {tab === 'menu' && staff.isAdmin && (
        <Card title="Menú de Cevichocho" hint="Cambia nombres y precios. Los pedidos ya hechos conservan su total. Quitar «En el menú» oculta el plato sin borrarlo.">
          <ChochoMenuEditor items={menu} />
        </Card>
      )}
    </div>
  )
}
