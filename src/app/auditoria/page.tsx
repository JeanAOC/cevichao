import { redirect } from 'next/navigation'
import { getStaff } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { AUDIT_ACTIONS, AUDIT_MODULE_NAME, type AuditAction, type AuditModule, type AuditRow } from '@/lib/audit'
import { money } from '@/lib/menu'
import { dayLabel } from '@/lib/date'

export const revalidate = 0

const LIMIT = 300
const ZONE = 'America/Guayaquil'

function when(iso: string) {
  const d = new Date(iso)
  const day = d.toLocaleDateString('es-EC', { timeZone: ZONE, day: 'numeric', month: 'short', year: 'numeric' }).replace('.', '')
  const time = d.toLocaleTimeString('es-EC', { timeZone: ZONE, hour: '2-digit', minute: '2-digit' })
  return { day, time }
}

export default async function AuditoriaPage({ searchParams }: { searchParams: Promise<{ quien?: string; accion?: string; modulo?: string }> }) {
  const staff = await getStaff()
  if (!staff) redirect('/login')
  if (!staff.canAudit) redirect('/inicio')

  const { quien, accion, modulo } = await searchParams
  const admin = createAdminClient()

  let q = admin.from('audit_log').select('*').order('created_at', { ascending: false }).limit(LIMIT)
  if (quien) q = q.eq('actor_name', quien)
  if (accion && accion in AUDIT_ACTIONS) q = q.eq('action', accion)
  if (modulo && modulo in AUDIT_MODULE_NAME) q = q.eq('module', modulo)
  const [{ data, error }, { data: names }] = await Promise.all([
    q,
    // Para el filtro «Quién»: todas las personas que alguna vez hicieron algo
    admin.from('audit_log').select('actor_name').order('created_at', { ascending: false }).limit(2000),
  ])
  const rows = (data ?? []) as AuditRow[]
  const actors = [...new Set((names ?? []).map(r => r.actor_name as string))].sort((a, b) => a.localeCompare(b, 'es'))
  const missing = error && (error.code === '42P01' || error.code === 'PGRST205')

  // Resumen de lo que se ve: cuántas veces marcó pagado / aprobó cada persona
  const byActor = new Map<string, { paid: number; approved: number; total: number }>()
  for (const r of rows) {
    const s = byActor.get(r.actor_name) ?? { paid: 0, approved: 0, total: 0 }
    s.total++
    if (r.action === 'mark_paid' || r.action === 'mark_all_paid') s.paid++
    if (r.action === 'approve_claim') s.approved++
    byActor.set(r.actor_name, s)
  }

  const field = 'px-3 min-h-11 rounded-xl text-sm'

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl sm:text-4xl font-extrabold">🔍 Auditoría</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--muted)' }}>
          Quién marca pagado, aprueba comprobantes, borra pedidos o cambia el pagador. Solo lo ves tú y quien tenga este permiso; el registro no se puede editar ni borrar.
        </p>
      </div>

      {missing && (
        <div className="rounded-2xl border p-5" style={{ background: 'color-mix(in srgb, var(--accent) 10%, var(--card))', borderColor: 'var(--accent)' }}>
          <p className="font-black">Falta activar la auditoría</p>
          <p className="text-sm">Ejecuta <code className="font-bold">migrations/2026-12-17-auditoria.sql</code> en Supabase y recarga.</p>
        </div>
      )}

      {/* Filtros (formulario normal: recarga con ?quien=&accion=&modulo=) */}
      <form method="get" className="rounded-2xl border p-4 grid gap-3 sm:grid-cols-4 items-end shadow-card" style={{ background: 'var(--card)', borderColor: 'var(--border)' }}>
        <label className="text-xs font-bold" style={{ color: 'var(--muted)' }}>Quién lo hizo
          <select name="quien" defaultValue={quien ?? ''} className={`${field} w-full mt-1`}>
            <option value="">Todos</option>
            {actors.map(a => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold" style={{ color: 'var(--muted)' }}>Qué hizo
          <select name="accion" defaultValue={accion ?? ''} className={`${field} w-full mt-1`}>
            <option value="">Todo</option>
            {(Object.keys(AUDIT_ACTIONS) as AuditAction[]).map(a => <option key={a} value={a}>{AUDIT_ACTIONS[a].label}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold" style={{ color: 'var(--muted)' }}>Módulo
          <select name="modulo" defaultValue={modulo ?? ''} className={`${field} w-full mt-1`}>
            <option value="">Todos</option>
            {(Object.keys(AUDIT_MODULE_NAME) as AuditModule[]).map(m => <option key={m} value={m}>{AUDIT_MODULE_NAME[m]}</option>)}
          </select>
        </label>
        <button type="submit" className="min-h-11 rounded-xl font-bold text-sm" style={{ background: 'var(--primary)', color: 'var(--primary-fg)' }}>Filtrar</button>
      </form>

      {byActor.size > 0 && (
        <div className="flex flex-wrap gap-2">
          {[...byActor].sort((a, b) => b[1].total - a[1].total).map(([name, s]) => (
            <span key={name} className="chip chip-neutral">
              {name}: {s.total} acción{s.total !== 1 ? 'es' : ''}{s.paid > 0 ? ` · ${s.paid} pagado${s.paid !== 1 ? 's' : ''}` : ''}{s.approved > 0 ? ` · ${s.approved} aprobado${s.approved !== 1 ? 's' : ''}` : ''}
            </span>
          ))}
        </div>
      )}

      <section className="rounded-2xl border shadow-card" style={{ background: 'var(--card)', borderColor: 'var(--border)' }}>
        {rows.length === 0 ? (
          <p className="text-center py-10" style={{ color: 'var(--muted)' }}>
            {missing ? '' : 'Todavía no hay movimientos con ese filtro. Se registran desde que se activó la auditoría.'}
          </p>
        ) : (
          <ul>
            {rows.map(r => {
              const a = AUDIT_ACTIONS[r.action] ?? { label: r.action, icon: '•', tone: 'neutral' as const }
              const t = when(r.created_at)
              const self = r.target_name && r.target_name === r.actor_name
              const m = r.meta
              return (
                <li key={r.id} className="p-4 border-t first:border-t-0" style={{ borderColor: 'var(--border)' }}>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className={`chip chip-${a.tone}`}>{a.icon} {a.label}</span>
                    {r.module && <span className="chip chip-neutral">{AUDIT_MODULE_NAME[r.module]}</span>}
                    <span className="text-xs ml-auto" style={{ color: 'var(--muted)' }}>{t.day} · {t.time}</span>
                  </div>
                  <p className="mt-1.5 text-sm">
                    <b>{r.actor_name}</b>
                    {r.target_name && !self && <> → <b>{r.target_name}</b></>}
                    {self && <span style={{ color: 'var(--muted)' }}> (a sí mismo)</span>}
                  </p>
                  {m && (m.order || m.date || m.payer || m.event || m.people) ? (
                    <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
                      {m.order && <><dt style={{ color: 'var(--muted)' }}>Pedido</dt><dd>{m.order}</dd></>}
                      {m.event && <><dt style={{ color: 'var(--muted)' }}>Evento</dt><dd>{m.event}</dd></>}
                      {m.date && <><dt style={{ color: 'var(--muted)' }}>Día</dt><dd>{dayLabel(m.date)}</dd></>}
                      {r.amount !== null && <><dt style={{ color: 'var(--muted)' }}>Monto</dt><dd><b style={{ color: 'var(--accent)' }}>{money(Number(r.amount))}</b></dd></>}
                      {m.payer && <><dt style={{ color: 'var(--muted)' }}>Se le paga a</dt><dd>{m.payer}</dd></>}
                      {(r.action === 'mark_paid' || r.action === 'approve_claim' || r.action === 'claim_submit') && (
                        <><dt style={{ color: 'var(--muted)' }}>Aviso de pago</dt>
                          <dd>{m.claim === 'transfer' ? '🏦 Tenía comprobante (foto)' : m.claim === 'cash' ? '💵 Había avisado que pagó en efectivo' : 'Sin aviso de pago de la persona'}</dd></>
                      )}
                      {m.before && m.after && <><dt style={{ color: 'var(--muted)' }}>Estado</dt><dd>{m.before} → <b>{m.after}</b></dd></>}
                      {m.extra && <><dt style={{ color: 'var(--muted)' }}>Nota</dt><dd>{m.extra}</dd></>}
                      {m.people && m.people.length > 0 && (
                        <><dt style={{ color: 'var(--muted)' }}>Marcó a ({m.people.length})</dt>
                          <dd>
                            <ul className="space-y-0.5">
                              {m.people.map((p, i) => (
                                <li key={i}>
                                  {p.name}
                                  {typeof p.amount === 'number' && <> · <b style={{ color: 'var(--accent)' }}>{money(p.amount)}</b></>}
                                </li>
                              ))}
                            </ul>
                          </dd></>
                      )}
                    </dl>
                  ) : (r.detail || r.amount !== null) && (
                    <p className="text-sm" style={{ color: 'var(--muted)' }}>
                      {r.detail}
                      {r.amount !== null && !r.detail.includes('$') && <> · <b style={{ color: 'var(--accent)' }}>{money(Number(r.amount))}</b></>}
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>
      {rows.length >= LIMIT && (
        <p className="text-xs text-center" style={{ color: 'var(--muted)' }}>Se muestran los últimos {LIMIT} movimientos; usa los filtros para acotar.</p>
      )}
    </div>
  )
}
