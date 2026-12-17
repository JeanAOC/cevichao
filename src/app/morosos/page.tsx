import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getStaff } from '@/lib/auth'
import { loadDebts, type Debt } from '@/lib/debts'
import { loadClaims, signedProofUrls } from '@/lib/claims'
import ClaimButton from './ClaimButton'
import ReviewInline from './ReviewInline'
import { getSavedAccount } from '@/lib/saved-account'
import { parseAccount } from '@/lib/payment'
import { dayLabel, shortDay, todayDate } from '@/lib/date'
import { money } from '@/lib/menu'

export const revalidate = 0

const MODULE_ICON: Record<Debt['module'], string> = { cevichao: '🐟', cevichocho: '🥣', cumple: '🎂' }
const sum = (ds: Debt[]) => ds.reduce((n, d) => n + d.amount, 0)

function Card({ title, hint, children }: { title: React.ReactNode; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border p-5 shadow-card" style={{ background: 'var(--card)', borderColor: 'var(--border)' }}>
      <h2 className="font-extrabold text-xl">{title}</h2>
      {hint && <p className="text-sm mt-0.5" style={{ color: 'var(--muted)' }}>{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  )
}

function DebtLine({ d, today, link, extra }: { d: Debt; today: string; link?: boolean; extra?: React.ReactNode }) {
  return (
    <li className="py-2.5 border-t first:border-t-0" style={{ borderColor: 'var(--border)' }}>
      <div className="flex items-start gap-3">
        <span className="text-xl leading-none mt-0.5" aria-hidden>{MODULE_ICON[d.module]}</span>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold leading-snug">{d.detail || 'Pedido'}</p>
          <p className="text-xs" style={{ color: 'var(--muted)' }}>
            {d.where} · {d.date === today ? 'hoy' : shortDay(d.date)}
            {link && <> · <Link href={d.href} className="font-bold underline" style={{ color: 'var(--primary)' }}>Cobrar →</Link></>}
          </p>
        </div>
        <span className="font-extrabold font-display shrink-0" style={{ color: 'var(--accent)' }}>{money(d.amount)}</span>
      </div>
      {extra && <div className="mt-2 pl-9">{extra}</div>}
    </li>
  )
}

export default async function MorososPage() {
  const staff = await getStaff()
  if (!staff) redirect('/login')

  const today = todayDate()
  const [debts, claimList] = await Promise.all([loadDebts(), loadClaims()])
  const claims = new Map(claimList.map(c => [c.debt_id, c]))
  // Las fotos las ven solo los admins (enlaces temporales)
  const proofUrls = staff.isAdmin
    ? await signedProofUrls(claimList.map(c => c.proof_path).filter((p): p is string => !!p))
    : new Map<string, string>()
  // Todos ven quién debe; solo cobradores/organizadores/admins tienen el enlace «Cobrar →» (las pantallas de cobro son suyas)
  const canAct = staff.canCollect || staff.canOrganize

  // ── Lo que yo debo, agrupado por a quién se le paga ──
  const mine = debts.filter(d => d.userId === staff.userId)
  const byPayee = new Map<string, Debt[]>()
  for (const d of mine) {
    const k = d.payToId ?? `?:${d.payToName ?? ''}`
    byPayee.set(k, [...(byPayee.get(k) ?? []), d])
  }
  const payeeIds = [...new Set(mine.map(d => d.payToId).filter((x): x is string => !!x))]
  const accounts = new Map(await Promise.all(payeeIds.map(async id => [id, parseAccount((await getSavedAccount(id)).info)] as const)))

  // ── Todos los que deben (cobradores, organizadores y admins) ──
  const people = new Map<string, { userId: string | null; name: string; items: Debt[] }>()
  for (const d of debts) {
    const k = d.userId ?? `g:${d.name}`
    const p = people.get(k) ?? { userId: d.userId, name: d.name, items: [] }
    p.items.push(d)
    people.set(k, p)
  }
  const board = [...people.values()].sort((a, b) => sum(b.items) - sum(a.items))
  const overdue = debts.filter(d => d.date < today)

  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm font-semibold" style={{ color: 'var(--muted)' }}>{dayLabel(today)}</p>
        <h1 className="text-3xl sm:text-4xl font-extrabold">💸 Morosos</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--muted)' }}>
          Lo que falta por pagar en Cevichao, Cevichocho y Cumpleaños, y a quién se le paga.
        </p>
      </div>

      {/* Mis deudas */}
      <Card title={<>Lo que yo debo {mine.length > 0 && <span style={{ color: 'var(--accent)' }}>· {money(sum(mine))}</span>}</>}
        hint={mine.length === 0 ? undefined : 'Págale a la persona que adelantó la cuenta y pídele que te marque como pagado.'}>
        {mine.length === 0 ? (
          <p className="py-4 text-center font-semibold" style={{ color: 'var(--success)' }}>No debes nada 🎉</p>
        ) : (
          <div className="space-y-5">
            {[...byPayee.values()].map(list => {
              const first = list[0]
              const acct = first.payToId ? accounts.get(first.payToId) : null
              return (
                <div key={first.payToId ?? first.payToName ?? 'sin'} className="rounded-xl border p-4" style={{ borderColor: 'var(--border)' }}>
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="font-bold">
                      {first.payToName ? <>Págale a <span style={{ color: 'var(--primary)' }}>{first.payToName}</span></> : 'No se sabe a quién pagar'}
                    </p>
                    <p className="font-black font-display text-lg" style={{ color: 'var(--accent)' }}>{money(sum(list))}</p>
                  </div>
                  {first.payToName && (
                    acct && (acct.legacy || acct.accountNumber) ? (
                      <p className="text-sm mt-1" style={{ color: 'var(--muted)' }}>
                        {acct.legacy ?? `${acct.bank} · ${acct.accountType} · N.º ${acct.accountNumber}${acct.holder ? ` · ${acct.holder}` : ''}${acct.idNumber ? ` · CI/RUC ${acct.idNumber}` : ''}`}
                      </p>
                    ) : (
                      <p className="text-sm mt-1" style={{ color: 'var(--muted)' }}>Esa persona todavía no tiene cuenta guardada: pídesela.</p>
                    )
                  )}
                  {!first.payToName && (
                    <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>No quedó registrado quién pagó ese día (el registro empieza desde que existe esta pantalla).</p>
                  )}
                  <ul className="mt-2">
                    {list.map(d => {
                      const c = claims.get(d.id)
                      return (
                        <DebtLine key={d.id} d={d} today={today}
                          extra={<ClaimButton debtId={d.id} claim={c && c.user_id === staff.userId ? { status: c.status, method: c.method, note: c.note } : undefined} />} />
                      )
                    })}
                  </ul>
                </div>
              )
            })}
          </div>
        )}
      </Card>

      {/* Todos los que deben */}
      {(
        <Card title={<>Quién debe {debts.length > 0 && <span style={{ color: 'var(--accent)' }}>· {money(sum(debts))}</span>}</>}
          hint={debts.length === 0 ? undefined : `${board.length} persona${board.length !== 1 ? 's' : ''} · ${overdue.length} deuda${overdue.length !== 1 ? 's' : ''} de días anteriores`}>
          {board.length === 0 ? (
            <p className="py-4 text-center font-semibold" style={{ color: 'var(--success)' }}>Nadie debe nada 🎉</p>
          ) : (
            <ul className="space-y-3">
              {board.map(p => {
                const late = p.items.some(d => d.date < today)
                const payees = [...new Set(p.items.map(d => d.payToName).filter(Boolean))]
                const me = p.userId === staff.userId
                return (
                  <li key={p.name + p.items[0].id} className="rounded-xl border p-4" style={{ borderColor: late ? 'var(--accent)' : 'var(--border)' }}>
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="font-bold">
                        {p.name} {me && <span className="chip chip-info ml-1">tú</span>} {late && <span className="chip chip-warn ml-1">atrasado</span>}
                      </p>
                      <p className="font-black font-display text-lg" style={{ color: 'var(--accent)' }}>{money(sum(p.items))}</p>
                    </div>
                    {payees.length > 0 && (
                      <p className="text-xs" style={{ color: 'var(--muted)' }}>Le debe a: {payees.join(', ')}</p>
                    )}
                    <ul className="mt-1">
                      {p.items.map(d => {
                        const c = claims.get(d.id)
                        const pending = c?.status === 'pending' ? c : null
                        return (
                          <DebtLine key={d.id} d={d} today={today} link={canAct}
                            extra={pending
                              ? (staff.isAdmin
                                ? <ReviewInline debtId={d.id} method={pending.method} who={d.name}
                                    proofUrl={pending.proof_path ? proofUrls.get(pending.proof_path) ?? null : null} />
                                : <span className="chip chip-info">⏳ {pending.method === 'cash' ? 'Pago en efectivo' : 'Comprobante'}: por revisar</span>)
                              : undefined} />
                        )
                      })}
                    </ul>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      )}
    </div>
  )
}
