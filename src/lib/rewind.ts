import { createAdminClient } from '@/lib/supabase/admin'
import { dayLabel, todayDate } from '@/lib/date'
import { labelOf, money } from '@/lib/menu'
import { loadMenu } from '@/lib/menu-server'
import { loadChochoMenu } from '@/lib/chocho-server'
import { chochoLabel } from '@/lib/chocho'
import { EXCLUDED, computeSummary, sodaShares, type EventOrderRow } from '@/lib/cumple'
import { loadSodas } from '@/lib/cumple-server'

/**
 * «Tu año en Pedidos» (estilo Wrapped): historias con los números de la persona y del equipo.
 * Lee Cevichao, Cevichocho y Cumpleaños del año; sin migración. Los rankings son solo de cosas buenas.
 */

export interface Slide {
  id: string
  kicker?: string
  emoji?: string
  /** Dato grande */
  big?: string
  text?: string
  list?: { label: string; value?: string }[]
  tone: 'gold' | 'pink' | 'teal' | 'blue' | 'violet'
  /** Historia de cierre: fuegos artificiales y botón para volver (no avanza sola; ahí se queda hasta que se toque) */
  final?: boolean
  /** Id de un video de YouTube que se reproduce solo dentro de la historia (es la última) */
  video?: string
  /** Archivo de video propio (en `public/`), preferido sobre YouTube; si no existe, se usa YouTube */
  videoSrc?: string
}

/** «El baile del troleo»: el mismo video del enlace «¿Olvidaste tu contraseña?» del login. */
export const TROLL_VIDEO = 'BtLSaxRnIhc'
/** Si pones tu propio archivo en `public/baile.mp4`, se usa ese en lugar del de YouTube (no hace falta tocar nada más). */
export const TROLL_VIDEO_FILE = '/baile.mp4'

/** El año que se resume: durante enero es el que acaba de terminar; el resto del año, el actual. */
export function rewindYear(date = todayDate()): number {
  const year = Number(date.slice(0, 4))
  return date.slice(5) <= '01-31' ? year - 1 : year
}

/** ¿Se muestra la entrada al resumen en /inicio? Del 1 de diciembre al 31 de enero (después ya sería «el resumen» de un año casi vacío). */
export function rewindOpen(date = todayDate()): boolean {
  const md = date.slice(5)
  return md >= '12-01' || md <= '01-31'
}

const TZ = 'America/Guayaquil'
const WEEKDAYS = ['domingos', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados']

interface CeviOrder { user_id: string; order_date: string; protein: string; base: string | null; total: number; paid: boolean; paid_at: string | null; created_at: string; sauce_aji: string | null }
interface ChochoRow { user_id: string; order_date: string; items: Record<string, number> | null; total: number; paid: boolean; paid_at: string | null; created_at: string }
interface EventRow { id: string; name: string; event_date: string; iva_rate: number; payer_order_id: string | null }
type EventOrder = EventOrderRow

/** Trae todas las filas de una consulta (Supabase entrega máximo 1000 por vez). Si la tabla no existe, devuelve lo que haya. */
async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await build(from, from + 999)
    if (error || !Array.isArray(data)) break
    out.push(...(data as T[]))
    if (data.length < 1000) break
  }
  return out
}

const inc = (m: Map<string, number>, k: string, n = 1) => m.set(k, (m.get(k) ?? 0) + n)
const top = (m: Map<string, number>): [string, number] | null => {
  let best: [string, number] | null = null
  for (const e of m) if (!best || e[1] > best[1]) best = e
  return best
}
const ranked = (m: Map<string, number>, n: number): [string, number][] => [...m].sort((a, b) => b[1] - a[1]).slice(0, n)

const localDate = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(iso)) // YYYY-MM-DD
const weekday = (date: string) => WEEKDAYS[new Date(date + 'T12:00:00').getDay()]
const times = (n: number) => `${n} ${n === 1 ? 'vez' : 'veces'}`

/** Racha más larga de «días con pedidos del equipo» seguidos en los que pidió la persona (los fines de semana no cortan la racha). */
function longestStreak(teamDays: string[], mine: Set<string>): number {
  let best = 0, run = 0
  for (const d of teamDays) { run = mine.has(d) ? run + 1 : 0; best = Math.max(best, run) }
  return best
}

export async function buildRewind(userId: string, displayName: string, year: number): Promise<Slide[]> {
  const db = createAdminClient()
  const from = `${year}-01-01`, to = `${year}-12-31`

  const [menu, chocho, cevi, chochoRows, profiles, events] = await Promise.all([
    loadMenu(),
    loadChochoMenu(),
    fetchAll<CeviOrder>((a, b) => db.from('orders')
      .select('user_id, order_date, protein, base, total, paid, paid_at, created_at, sauce_aji')
      .not('user_id', 'is', null) // los invitados sin cuenta no cuentan en el Rewind
      .gte('order_date', from).lte('order_date', to).order('created_at').order('id').range(a, b)),
    fetchAll<ChochoRow>((a, b) => db.from('chocho_orders')
      .select('user_id, order_date, items, total, paid, paid_at, created_at')
      .gte('order_date', from).lte('order_date', to).order('created_at').order('id').range(a, b)),
    fetchAll<{ id: string; display_name: string }>((a, b) => db.from('profiles').select('id, display_name').order('id').range(a, b)),
    fetchAll<EventRow>((a, b) => db.from('events').select('id, name, event_date, iva_rate, payer_order_id')
      .gte('event_date', from).lte('event_date', to).order('event_date').range(a, b)),
  ])
  const eventOrders = events.length === 0 ? [] : await fetchAll<EventOrder>((a, b) => db.from('event_orders')
    .select('id, event_id, user_id, name, attending, description, amount, extras_amount, is_birthday, paid')
    .in('event_id', events.map(e => e.id)).order('id').range(a, b))

  const name = new Map(profiles.map(p => [p.id, p.display_name]))
  const short = (s: string) => s.split(' ').slice(0, 2).join(' ')
  const nameOf = (id: string) => short(name.get(id) ?? 'Alguien')
  /** Clave de un ranking: id de la cuenta, o «g:Nombre» si es un invitado sin cuenta (solo en cumpleaños) */
  const labelOf2 = (key: string) => (key.startsWith('g:') ? short(key.slice(2)) : nameOf(key))
  const first = (displayName || 'tú').split(' ')[0]

  // Cumpleaños: lo que pidió y lo que pagó cada persona, con el mismo cálculo que usa la app (IVA, gaseosas, parte del cumpleañero)
  const sodas = await Promise.all(events.map(e => loadSodas(e.id)))
  const cumpleTimes = new Map<string, number>() // cumpleaños en los que pidió
  const cumplePaid = new Map<string, number>()  // lo que pagó en total
  events.forEach((e, idx) => {
    const rows = eventOrders.filter(r => r.event_id === e.id)
    const sum = computeSummary(rows, Number(e.iva_rate), e.payer_order_id, sodaShares(sodas[idx], rows))
    for (const l of sum.lines) {
      const key = l.user_id ?? `g:${l.name}`
      if (l.attending) inc(cumpleTimes, key)
      if (l.total > 0) inc(cumplePaid, key, l.total)
    }
  })

  // Pedidos reales (sin «hoy no pido»)
  const ceviReal = cevi.filter(o => o.protein !== 'no_por_hoy')
  const all: { user_id: string; order_date: string; total: number; paid: boolean; paid_at: string | null; created_at: string }[] = [...ceviReal, ...chochoRows]
  const teamDays = [...new Set(all.map(o => o.order_date))].sort()

  const slides: Slide[] = []
  const add = (s: Slide) => slides.push(s)

  // ───────── Personal ─────────
  add({ id: 'intro', tone: 'gold', emoji: '🎉', kicker: `Hola, ${first}`, big: `Tu ${year}`, text: 'en Pedidos. Toca para ver cómo te fue.' })

  const myCevi = ceviReal.filter(o => o.user_id === userId)
  const myChocho = chochoRows.filter(r => r.user_id === userId)
  const mine = all.filter(o => o.user_id === userId)

  const myCumpleTimes = cumpleTimes.get(userId) ?? 0 // cumpleaños en los que pidió
  const myCumplePaid = cumplePaid.get(userId) ?? 0   // lo que pagó en cumpleaños

  if (mine.length === 0 && myCumpleTimes === 0) {
    add({ id: 'sin-datos', tone: 'blue', emoji: '🤔', big: 'Este año no pediste', text: 'Todavía no hay pedidos tuyos en Cevichao, Cevichocho ni cumpleaños. ¡El año que viene se arma la racha!' })
  } else {
    // Pedidos de todo: Cevichao + Cevichocho + cumpleaños en los que pidió
    const firstDay = mine.map(o => o.order_date).sort()[0]
    const totalPedidos = mine.length + myCumpleTimes
    const parts = [
      { label: 'Cevichao', n: myCevi.length }, { label: 'Cevichocho', n: myChocho.length }, { label: 'Cumpleaños', n: myCumpleTimes },
    ].filter(p => p.n > 0)
    add({
      id: 'pedidos', tone: 'teal', emoji: '🐟', kicker: 'Este año pediste', big: `${totalPedidos} ${totalPedidos === 1 ? 'vez' : 'veces'}`,
      text: firstDay ? `Tu primer pedido fue el ${dayLabel(firstDay).toLowerCase()}.` : 'En los cumpleaños del equipo.',
      list: parts.length > 1 ? parts.map(p => ({ label: p.label, value: String(p.n) })) : undefined,
    })

    const proteins = new Map<string, number>(), bases = new Map<string, number>()
    for (const o of myCevi) { inc(proteins, o.protein); if (o.base) inc(bases, o.base) }
    const favP = top(proteins), favB = top(bases)
    if (favP) {
      add({
        id: 'favorito', tone: 'gold', emoji: '💛', kicker: 'Tu ceviche favorito', big: labelOf(menu, 'protein', favP[0]), text: `Lo pediste ${times(favP[1])}.`,
        list: favB ? [{ label: 'Tu base de siempre', value: labelOf(menu, 'base', favB[0]) }] : undefined,
      })
    }

    const dishes = new Map<string, number>()
    let platos = 0
    for (const r of myChocho) for (const [k, n] of Object.entries(r.items ?? {})) { inc(dishes, k, Number(n)); platos += Number(n) }
    const favD = top(dishes)
    if (favD) {
      add({
        id: 'cevichocho', tone: 'violet', emoji: '🥣', kicker: 'En Cevichocho', big: chochoLabel(chocho.menu, favD[0]).replace(/^Cevichocho (con|de) /i, ''),
        text: `fue tu favorito: ${platos} ${platos === 1 ? 'plato' : 'platos'} en el año.`,
      })
    }

    const aji = myCevi.filter(o => o.sauce_aji === 'mucho').length
    if (aji >= 2) add({ id: 'aji', tone: 'pink', emoji: '🌶️', kicker: 'Valiente', big: `Mucho ají ${times(aji)}`, text: '¿Y el picante? Ni lo sientes.' })

    const gastoCevi = myCevi.reduce((n, o) => n + Number(o.total), 0)
    const gastoChocho = myChocho.reduce((n, o) => n + Number(o.total), 0)
    const gastos = [
      { label: 'Cevichao', v: gastoCevi }, { label: 'Cevichocho', v: gastoChocho }, { label: 'Cumpleaños', v: myCumplePaid },
    ].filter(g => g.v > 0)
    const gastoTotal = gastoCevi + gastoChocho + myCumplePaid
    if (gastoTotal > 0) {
      add({
        id: 'gasto', tone: 'pink', emoji: '💸', kicker: 'En total pusiste', big: money(gastoTotal),
        text: gastos.length > 1 ? 'entre ceviches, cevichochos y cumpleaños.' : `en ${gastos[0].label}.`,
        list: gastos.length > 1 ? gastos.map(g => ({ label: g.label, value: money(g.v) })) : undefined,
      })
    }

    const days = new Map<string, number>()
    for (const o of mine) inc(days, weekday(o.order_date))
    const favDay = top(days)
    if (favDay) add({ id: 'dia', tone: 'blue', emoji: '📅', kicker: 'Tu día favorito para pedir', big: `Los ${favDay[0]}`, text: `Pediste ${times(favDay[1])} ese día.` })

    const streak = longestStreak(teamDays, new Set(mine.map(o => o.order_date)))
    if (streak >= 2) add({ id: 'racha', tone: 'gold', emoji: '🔥', kicker: 'Tu mejor racha', big: `${streak} días seguidos`, text: 'pidiendo sin faltar.' })

    const paidAt = mine.filter(o => o.paid && o.paid_at)
    if (paidAt.length >= 5) {
      const same = paidAt.filter(o => localDate(o.paid_at!) === o.order_date).length
      const pct = Math.round((same / paidAt.length) * 100)
      add({ id: 'puntual', tone: 'teal', emoji: '⚡', kicker: 'Pagador puntual', big: `${pct} %`, text: `de tus pedidos los pagaste el mismo día.` })
    }
  }

  // Cumpleaños de la persona
  const evById = new Map(events.map(e => [e.id, e]))
  const myEo = eventOrders.filter(r => r.user_id === userId && r.description !== EXCLUDED)
  const joined = myEo.filter(r => r.attending).length
  const birthdays = myEo.filter(r => r.is_birthday).length
  const paidBill = events.filter(e => e.payer_order_id && myEo.some(r => r.id === e.payer_order_id)).length
  if (joined > 0 || birthdays > 0 || paidBill > 0) {
    const list: { label: string; value?: string }[] = []
    if (joined > 0) list.push({ label: 'Cumpleaños en los que pediste', value: String(joined) })
    if (birthdays > 0) list.push({ label: 'Veces que fuiste el cumpleañero', value: `${birthdays} 🎂` })
    if (paidBill > 0) list.push({ label: 'Veces que pagaste la cuenta', value: String(paidBill) })
    const myPaid = cumplePaid.get(userId) ?? 0
    if (myPaid > 0) list.push({ label: 'Lo que pagaste en cumpleaños', value: money(myPaid) })
    add({ id: 'cumples', tone: 'pink', emoji: '🎂', kicker: 'Tus cumpleaños', big: String(joined || birthdays || paidBill), text: joined > 0 ? 'celebraciones con el equipo' : 'momentos de cumpleaños', list })
  }

  // ───────── Equipo ─────────
  add({ id: 'equipo', tone: 'violet', emoji: '👥', kicker: 'Ahora, todos juntos', big: 'El equipo', text: `Esto fue ${year} para todos.` })

  const teamTotal = all.reduce((n, o) => n + Number(o.total), 0)
  const people = new Set(all.map(o => o.user_id))
  if (all.length > 0) {
    add({
      id: 'total', tone: 'gold', emoji: '🍽️', kicker: 'Entre todos pidieron', big: `${all.length} pedidos`, text: `Sumaron ${money(teamTotal)} entre ${people.size} personas.`,
      list: [{ label: 'Cevichao', value: String(ceviReal.length) }, { label: 'Cevichocho', value: String(chochoRows.length) }],
    })

    const teamProteins = new Map<string, number>()
    for (const o of ceviReal) inc(teamProteins, o.protein)
    const teamDishes = new Map<string, number>()
    for (const r of chochoRows) for (const [k, n] of Object.entries(r.items ?? {})) inc(teamDishes, k, Number(n))
    const tp = top(teamProteins), td = top(teamDishes)
    if (tp || td) {
      add({
        id: 'populares', tone: 'teal', emoji: '🏆', kicker: 'Lo más pedido', big: tp ? labelOf(menu, 'protein', tp[0]) : chochoLabel(chocho.menu, td![0]),
        text: tp ? `${tp[1]} pedidos de ceviche con eso.` : undefined,
        list: tp && td ? [{ label: 'En Cevichocho', value: chochoLabel(chocho.menu, td[0]).replace(/^Cevichocho (con|de) /i, '') }] : undefined,
      })
    }

    const perDay = new Map<string, number>()
    for (const o of all) inc(perDay, o.order_date)
    const busiest = top(perDay)
    if (busiest) add({ id: 'dia-top', tone: 'blue', emoji: '📈', kicker: 'El día más movido', big: dayLabel(busiest[0]), text: `${busiest[1]} pedidos en un solo día.` })

    const perUser = new Map<string, number>()
    for (const o of all) inc(perUser, o.user_id)
    const podium = ranked(perUser, 3)
    if (podium.length > 0) {
      add({
        id: 'podio', tone: 'gold', emoji: '🥇', kicker: 'Los que más pidieron en Cevichao y Cevichocho', big: nameOf(podium[0][0]), text: `${podium[0][1]} pedidos.`,
        list: podium.slice(1).map(([id, n], i) => ({ label: `${i === 0 ? '🥈' : '🥉'} ${nameOf(id)}`, value: String(n) })),
      })
    }

  }

  // Pagador estrella: días como pagador (desde que se guarda ese registro) + cuentas de cumpleaños pagadas
  const [{ data: p1 }, { data: p2 }] = await Promise.all([
    db.from('settings').select('key, value').like('key', 'payer_day:%'),
    db.from('settings').select('key, value').like('key', 'chocho_payer_day:%'),
  ])
  const payers = new Map<string, number>()
  for (const r of [...(p1 ?? []), ...(p2 ?? [])]) {
    const d = String(r.key).split(':')[1]
    if (d >= from && d <= to && r.value) inc(payers, String(r.value))
  }
  const eoById = new Map(eventOrders.map(r => [r.id, r]))
  for (const e of events) { const uid = e.payer_order_id ? eoById.get(e.payer_order_id)?.user_id : null; if (uid) inc(payers, uid) }
  const star = top(payers)
  if (star && star[1] >= 2) add({ id: 'pagador', tone: 'gold', emoji: '⭐', kicker: 'El pagador estrella', big: nameOf(star[0]), text: `Puso la cara y pagó la cuenta ${times(star[1])}.` })

  if (events.length > 0) {
    const last = evById.get(events[events.length - 1].id)
    const cumplesTotal = [...cumplePaid.values()].reduce((n, v) => n + v, 0) // todo lo que se pagó en los cumpleaños del año
    add({
      id: 'cumples-equipo', tone: 'violet', emoji: '🎈', kicker: 'Cumpleaños del equipo', big: `${events.length} ${events.length === 1 ? 'celebración' : 'celebraciones'}`,
      text: `Entre todos pusieron ${money(cumplesTotal)} sumando todos los cumpleaños.`,
      list: last ? [{ label: 'La última fue', value: last.name }] : undefined,
    })

    // En cumpleaños se pide distinto (una descripción y un monto): se cuenta por cumpleaños en los que pidió y por lo que pagó
    const byTimes = ranked(cumpleTimes, 3)
    if (byTimes.length > 0) {
      add({
        id: 'cumple-veces', tone: 'pink', emoji: '🎂', kicker: 'En cumpleaños, el que más pidió', big: labelOf2(byTimes[0][0]),
        text: `Pidió en ${byTimes[0][1]} de ${events.length} cumpleaños.`,
        list: byTimes.slice(1).map(([k, n], i) => ({ label: `${i === 0 ? '🥈' : '🥉'} ${labelOf2(k)}`, value: String(n) })),
      })
    }
    const byPaid = ranked(cumplePaid, 3)
    if (byPaid.length > 0) {
      add({
        id: 'cumple-gasto', tone: 'gold', emoji: '💰', kicker: 'El que más puso en cumpleaños', big: labelOf2(byPaid[0][0]),
        text: `Pagó ${money(byPaid[0][1])} sumando todos los cumpleaños del año (con IVA y la parte del cumpleañero).`,
        list: byPaid.slice(1).map(([k, n], i) => ({ label: `${i === 0 ? '🥈' : '🥉'} ${labelOf2(k)}`, value: money(n) })),
      })
    }
  }

  // Quién pidió más en general: Cevichao + Cevichocho + cumpleaños en los que pidió
  const general = new Map<string, number>()
  for (const o of all) inc(general, o.user_id)
  for (const [k, n] of cumpleTimes) if (!k.startsWith('g:')) inc(general, k, n)
  const overall = ranked(general, 3)
  if (overall.length > 0 && overall[0][1] > 0) {
    add({
      id: 'general', tone: 'violet', emoji: '👑', kicker: 'El que más pidió en general', big: nameOf(overall[0][0]),
      text: `${overall[0][1]} pedidos entre Cevichao, Cevichocho y cumpleaños.`,
      list: overall.slice(1).map(([id, n], i) => ({ label: `${i === 0 ? '🥈' : '🥉'} ${nameOf(id)}`, value: String(n) })),
    })
  }

  add({ id: 'final', tone: 'gold', emoji: '🎆', kicker: 'Gracias por pedir con el equipo', big: `¡Feliz ${year + 1}!`, text: 'Que el próximo año sea todavía mejor.', final: true })
  // Sorpresa: al tocar «siguiente» desde el cierre llega el baile del troleo
  add({ id: 'baile', tone: 'pink', emoji: '🕺', kicker: 'Una última sorpresa', big: '¡A bailar!', video: TROLL_VIDEO, videoSrc: TROLL_VIDEO_FILE })
  return slides
}
