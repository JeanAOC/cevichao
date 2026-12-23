import { createAdminClient } from '@/lib/supabase/admin'
import { todayDate } from '@/lib/date'
import { loadMenu } from '@/lib/menu-server'
import { labelOf } from '@/lib/menu'
import { loadChochoMenu } from '@/lib/chocho-server'
import { chochoLabel, itemsOfOrder } from '@/lib/chocho'
import { loadSodas } from '@/lib/cumple-server'
import { computeSummary, orderText, sodaShares, type EventOrderRow, type EventRow } from '@/lib/cumple'

/** Una deuda: alguien pidió algo y todavía no pagó. Reúne los tres módulos. */
export interface Debt {
  /** Identificador estable para la lista en pantalla */
  id: string
  module: 'cevichao' | 'cevichocho' | 'cumple'
  /** null = invitado sin cuenta (cumpleaños) */
  userId: string | null
  name: string
  /** Día del pedido (YYYY-MM-DD) */
  date: string
  amount: number
  /** Qué pidió */
  detail: string
  /** Dónde: «Cevichao», «Cevichocho» o el nombre del evento */
  where: string
  /** A quién se le paga (quien pagó la cuenta ese día); null si no se sabe */
  payToId: string | null
  payToName: string | null
  /** Pantalla donde se cobra */
  href: string
}

/**
 * Todo lo que falta por pagar en los tres módulos (hasta hoy).
 *  - Cevichao / Cevichocho: pedidos sin marcar como pagados. El pagador de cada día sale de `payer_day:<fecha>`
 *    (se guarda desde que existe Morosos) o, para hoy, del pagador actual; de días anteriores sin registro no se sabe.
 *  - Cumpleaños: lo que le falta a cada persona según las cuentas del evento; se paga a quien adelantó la cuenta.
 * Quien pagó en el local no se debe a sí mismo.
 */
export async function loadDebts(): Promise<Debt[]> {
  const admin = createAdminClient()
  const today = todayDate()

  const [{ data: profiles }, { data: cur }, { data: dayRows }, { data: chochoDayRows }] = await Promise.all([
    admin.from('profiles').select('id, display_name'),
    admin.from('settings').select('key, value').in('key', ['payer', 'chocho_payer']),
    admin.from('settings').select('key, value').like('key', 'payer_day:%'),
    admin.from('settings').select('key, value').like('key', 'chocho_payer_day:%'),
  ])
  const nameOf = new Map((profiles ?? []).map(p => [p.id as string, String(p.display_name ?? 'Usuario')]))

  // Pagador por día
  const payerByDay = (rows: { key: string; value: unknown }[] | null, prefix: string, currentKey: string) => {
    const m = new Map<string, string>()
    for (const r of rows ?? []) if (r.value) m.set(String(r.key).slice(prefix.length), String(r.value))
    const c = String((cur ?? []).find(r => r.key === currentKey)?.value ?? '')
    const [d, id] = c.split('|')
    if (d && id && !m.has(d)) m.set(d, id)
    return m
  }
  const cevPayer = payerByDay(dayRows, 'payer_day:', 'payer')
  const choPayer = payerByDay(chochoDayRows, 'chocho_payer_day:', 'chocho_payer')

  const debts: Debt[] = []

  // ── Cevichao ──
  const [menu, { data: orders }] = await Promise.all([
    loadMenu(),
    admin.from('orders').select('id, user_id, guest_name, order_date, protein, base, total, paid')
      .eq('paid', false).neq('protein', 'no_por_hoy').lte('order_date', today)
      .order('order_date', { ascending: true }).limit(1000),
  ])
  for (const o of orders ?? []) {
    const payTo = cevPayer.get(o.order_date) ?? null
    if (o.user_id && payTo === o.user_id) continue // pagó en el local
    debts.push({
      id: `c:${o.id}`, module: 'cevichao', userId: o.user_id,
      name: (o.user_id ? nameOf.get(o.user_id) : null) ?? o.guest_name ?? 'Usuario',
      date: o.order_date, amount: Number(o.total),
      detail: [labelOf(menu, 'protein', o.protein), o.base ? labelOf(menu, 'base', o.base) : ''].filter(Boolean).join(' · '),
      where: 'Cevichao', payToId: payTo, payToName: payTo ? nameOf.get(payTo) ?? null : null,
      href: o.order_date === today ? '/pagos' : `/pagos?fecha=${o.order_date}`,
    })
  }

  // ── Cevichocho (si las tablas todavía no existen, simplemente no hay deudas de este módulo) ──
  try {
    const [{ menu: cmenu }, { data: corders, error }] = await Promise.all([
      loadChochoMenu(),
      admin.from('chocho_orders').select('id, user_id, order_date, items, total, paid')
        .eq('paid', false).lte('order_date', today).order('order_date', { ascending: true }).limit(1000),
    ])
    if (!error) {
      for (const o of corders ?? []) {
        const payTo = choPayer.get(o.order_date) ?? null
        if (payTo === o.user_id) continue
        debts.push({
          id: `h:${o.id}`, module: 'cevichocho', userId: o.user_id, name: nameOf.get(o.user_id) ?? 'Usuario',
          date: o.order_date, amount: Number(o.total),
          detail: itemsOfOrder(cmenu, (o.items ?? {}) as Record<string, number>)
            .map(([k, n]) => `${n > 1 ? `${n}× ` : ''}${chochoLabel(cmenu, k)}`).join(', '),
          where: 'Cevichocho', payToId: payTo, payToName: payTo ? nameOf.get(payTo) ?? null : null,
          href: o.order_date === today ? '/cevichocho/pagos' : `/cevichocho/pagos?fecha=${o.order_date}`,
        })
      }
    }
  } catch { /* sin Cevichocho */ }

  // ── Cumpleaños: eventos ya llegados o ya cerrados (los últimos 30). Un evento cerrado ya tiene la cuenta definida
  // aunque su fecha sea futura (se cierra antes de la comida), así que ya se puede avisar el pago. ──
  try {
    const { data: events } = await admin.from('events').select('*').or(`event_date.lte.${today},status.eq.closed`)
      .order('event_date', { ascending: false }).limit(30)
    for (const ev of (events ?? []) as EventRow[]) {
      const { data: rowsData } = await admin.from('event_orders').select('*').eq('event_id', ev.id).order('created_at', { ascending: true })
      const rows = (rowsData ?? []) as EventOrderRow[]
      if (rows.length === 0) continue
      const summary = computeSummary(rows, Number(ev.iva_rate), ev.payer_order_id, sodaShares(await loadSodas(ev.id), rows))
      const payer = summary.lines.find(l => l.isPayer)
      for (const l of summary.lines) {
        if (l.is_birthday || l.balance <= 0) continue
        debts.push({
          id: `e:${l.id}`, module: 'cumple', userId: l.user_id, name: l.name,
          date: ev.event_date, amount: l.balance,
          detail: l.soda > 0 && !l.attending ? 'Gaseosa compartida' : orderText(l),
          where: ev.name, payToId: payer?.user_id ?? null, payToName: payer?.name ?? null,
          href: `/cumple/${ev.id}?tab=pagos`,
        })
      }
    }
  } catch { /* sin Cumpleaños */ }

  return debts
}
