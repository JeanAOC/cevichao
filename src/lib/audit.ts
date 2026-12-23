import { createAdminClient } from '@/lib/supabase/admin'
import { shortDay } from '@/lib/date'
import { money } from '@/lib/menu'
import { loadMenu } from '@/lib/menu-server'
import { labelOf } from '@/lib/menu'
import { loadChochoMenu } from '@/lib/chocho-server'
import { chochoLabel, itemsOfOrder } from '@/lib/chocho'
import { orderText } from '@/lib/cumple'
import type { Staff } from '@/lib/auth'

/** Auditoría: quién hizo qué con los pagos. Ver migrations/2026-12-17-auditoria.sql */
export type AuditAction =
  | 'mark_paid' | 'unmark_paid' | 'mark_all_paid'
  | 'approve_claim' | 'reject_claim' | 'claim_submit' | 'claim_cancel'
  | 'delete_order' | 'set_payer'
  | 'set_excluded' | 'unset_excluded'

export const AUDIT_ACTIONS: Record<AuditAction, { label: string; icon: string; tone: 'ok' | 'warn' | 'info' | 'neutral' }> = {
  mark_paid: { label: 'Marcó pagado', icon: '✓', tone: 'ok' },
  unmark_paid: { label: 'Quitó el pagado', icon: '↩', tone: 'warn' },
  mark_all_paid: { label: 'Marcó todos pagados', icon: '✓✓', tone: 'ok' },
  approve_claim: { label: 'Aprobó un comprobante', icon: '🧾', tone: 'ok' },
  reject_claim: { label: 'Rechazó un comprobante', icon: '❌', tone: 'warn' },
  claim_submit: { label: 'Avisó que pagó', icon: '📤', tone: 'info' },
  claim_cancel: { label: 'Canceló su aviso', icon: '✕', tone: 'neutral' },
  delete_order: { label: 'Borró un pedido', icon: '🗑', tone: 'warn' },
  set_payer: { label: 'Cambió el pagador', icon: '🙋', tone: 'info' },
  set_excluded: { label: 'Puso «No participo»', icon: '🚫', tone: 'warn' },
  unset_excluded: { label: 'Volvió a incluir en el evento', icon: '↩', tone: 'info' },
}

export type AuditModule = 'cevichao' | 'cevichocho' | 'cumple'
export const AUDIT_MODULE_NAME: Record<AuditModule, string> = { cevichao: 'Cevichao', cevichocho: 'Cevichocho', cumple: 'Cumpleaños' }

export interface AuditRow {
  id: string
  created_at: string
  actor_id: string | null
  actor_name: string
  action: AuditAction
  module: AuditModule | null
  target_user_id: string | null
  target_name: string | null
  detail: string
  amount: number | null
  meta: AuditMeta | null
}

/** Lo que `logDebtAudit` guarda en `meta` */
export interface AuditMeta {
  order?: string
  /** Nombre del evento (Cumpleaños) */
  event?: string | null
  date?: string | null
  payer?: string | null
  claim?: 'transfer' | 'cash' | null
  extra?: string
  before?: string
  after?: string
  /** «Marcó todos pagados»: a quiénes alcanzó (y cuánto era de cada uno, si se sabe) */
  people?: { name: string; amount?: number | null }[]
}

export interface DebtInfo {
  userId: string | null
  name: string
  module: AuditModule
  /** «Cevichao · 15 dic · $2.25» */
  label: string
  amount: number | null
  /** Qué pidió («Pescado · Chifles») */
  order: string
  /** Nombre del evento (solo Cumpleaños) */
  event?: string | null
  /** Día del pedido (YYYY-MM-DD) o del evento */
  date: string | null
  /** Quién era el pagador ese día (a quien se le debía), si se sabe */
  payer: string | null
  /** Si la persona había avisado que pagó (y cómo) cuando se hizo la acción */
  claim: 'transfer' | 'cash' | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function nameOfUser(id: string | null | undefined): Promise<string | null> {
  if (!id) return null
  const { data } = await createAdminClient().from('profiles').select('display_name').eq('id', id).maybeSingle()
  return data?.display_name ?? null
}

/** Nombres de varias cuentas de una vez (para listar a quiénes alcanzó una acción masiva). */
export async function nameMapOf(ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  const list = [...new Set(ids.filter((i): i is string => !!i))]
  if (list.length === 0) return map
  try {
    const { data } = await createAdminClient().from('profiles').select('id, display_name').in('id', list)
    for (const p of data ?? []) map.set(p.id, p.display_name)
  } catch { /* se registra igual, sin nombres */ }
  return map
}

/** Pagador de un día: el guardado para ese día, o el actual si es de esa fecha. */
function payerOnDay(rows: { key: string; value: unknown }[] | null, currentKey: string, dayKey: string, date: string): string | null {
  const day = String(rows?.find(r => r.key === dayKey)?.value ?? '')
  if (day) return day
  const [d, id] = String(rows?.find(r => r.key === currentKey)?.value ?? '').split('|')
  return d === date && id ? id : null
}

/** De quién es una deuda (por su id «c:/h:/e:…»), para dejar claro en el registro a quién se le marcó pagado. */
export async function debtInfo(debtId: string): Promise<DebtInfo | null> {
  try {
    const prefix = debtId.slice(0, 2)
    const id = debtId.slice(2)
    if (!UUID.test(id)) return null
    const admin = createAdminClient()

    // ¿Había avisado que pagó? (se mira antes de que la acción borre el aviso)
    const { data: cl } = await admin.from('payment_claims').select('method, status').eq('debt_id', debtId).maybeSingle()
    const claim = cl && cl.status === 'pending' ? (cl.method as 'transfer' | 'cash') : null

    if (prefix === 'c:') {
      const { data: o } = await admin.from('orders').select('user_id, guest_name, total, order_date, protein, base').eq('id', id).maybeSingle()
      if (!o) return null
      const menu = await loadMenu()
      const amount = Number(o.total)
      const { data: ps } = await admin.from('settings').select('key, value').in('key', ['payer', `payer_day:${o.order_date}`])
      const payerId = payerOnDay(ps, 'payer', `payer_day:${o.order_date}`, o.order_date)
      return {
        userId: o.user_id, name: (await nameOfUser(o.user_id)) ?? o.guest_name ?? 'Usuario', module: 'cevichao', amount, claim,
        order: [labelOf(menu, 'protein', o.protein), o.base ? labelOf(menu, 'base', o.base) : ''].filter(Boolean).join(' · '),
        date: o.order_date, payer: await nameOfUser(payerId),
        label: `Cevichao · ${shortDay(o.order_date)} · ${money(amount)}`,
      }
    }

    if (prefix === 'h:') {
      const { data: o } = await admin.from('chocho_orders').select('user_id, total, order_date, items').eq('id', id).maybeSingle()
      if (!o) return null
      const { menu } = await loadChochoMenu()
      const amount = Number(o.total)
      const { data: ps } = await admin.from('settings').select('key, value').in('key', ['chocho_payer', `chocho_payer_day:${o.order_date}`])
      const payerId = payerOnDay(ps, 'chocho_payer', `chocho_payer_day:${o.order_date}`, o.order_date)
      return {
        userId: o.user_id, name: (await nameOfUser(o.user_id)) ?? 'Usuario', module: 'cevichocho', amount, claim,
        order: itemsOfOrder(menu, (o.items ?? {}) as Record<string, number>)
          .map(([k, n]) => `${n > 1 ? `${n}× ` : ''}${chochoLabel(menu, k)}`).join(', '),
        date: o.order_date, payer: await nameOfUser(payerId),
        label: `Cevichocho · ${shortDay(o.order_date)} · ${money(amount)}`,
      }
    }

    if (prefix === 'e:') {
      const { data: o } = await admin.from('event_orders').select('user_id, name, event_id, attending, description').eq('id', id).maybeSingle()
      if (!o) return null
      const { data: ev } = await admin.from('events').select('name, event_date, payer_order_id').eq('id', o.event_id).maybeSingle()
      const { data: po } = ev?.payer_order_id
        ? await admin.from('event_orders').select('name').eq('id', ev.payer_order_id).maybeSingle()
        : { data: null }
      return {
        userId: o.user_id, name: o.name, module: 'cumple', amount: null, claim,
        order: orderText(o), event: ev?.name ?? null, date: ev?.event_date ?? null, payer: po?.name ?? null,
        label: `Cumpleaños · ${ev?.name ?? 'evento'}${ev?.event_date ? ` · ${shortDay(ev.event_date)}` : ''}`,
      }
    }
  } catch { /* sin datos: se registra igual, con lo que se sepa */ }
  return null
}

interface Entry {
  actor: Pick<Staff, 'userId' | 'displayName'>
  action: AuditAction
  module?: AuditModule | null
  targetUserId?: string | null
  targetName?: string | null
  detail?: string
  amount?: number | null
  /** Datos extra para mostrar en la pantalla (qué pidió, pagador, aviso de pago, estado antes/después…) */
  meta?: Record<string, unknown>
}

/**
 * Guarda una línea en el registro. Nunca hace fallar la acción original: si la tabla todavía no existe
 * o algo falla, solo lo deja en la consola del servidor.
 */
export async function logAudit(e: Entry): Promise<void> {
  try {
    const { error } = await createAdminClient().from('audit_log').insert({
      actor_id: e.actor.userId, actor_name: e.actor.displayName, action: e.action, module: e.module ?? null,
      target_user_id: e.targetUserId ?? null, target_name: e.targetName ?? null, detail: e.detail ?? '', amount: e.amount ?? null,
      meta: e.meta ?? {},
    })
    if (error && error.code !== '42P01' && error.code !== 'PGRST205') console.error('audit_log:', error.message)
  } catch (err) {
    console.error('audit_log:', err)
  }
}

/** Atajo: registra una acción sobre una deuda concreta usando los datos de `debtInfo`. */
export function logDebtAudit(actor: Entry['actor'], action: AuditAction, info: DebtInfo | null, extra = ''): Promise<void> {
  // Estado de la deuda antes y después de la acción
  const state: Record<string, string> = {}
  if (action === 'mark_paid' || action === 'approve_claim') { state.before = 'Pendiente'; state.after = 'Pagado' }
  if (action === 'unmark_paid') { state.before = 'Pagado'; state.after = 'Pendiente' }
  return logAudit({
    actor, action, module: info?.module, targetUserId: info?.userId, targetName: info?.name,
    detail: [info?.label, extra].filter(Boolean).join(' · '), amount: info?.amount,
    meta: info ? { order: info.order, event: info.event ?? null, date: info.date, payer: info.payer, claim: info.claim, extra, ...state } : { extra, ...state },
  })
}
