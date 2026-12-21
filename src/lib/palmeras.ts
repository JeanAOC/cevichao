import { round2 } from '@/lib/cumple'

/**
 * Menú de Las Palmeras (carta «Menú palmeras 05-2026»). Solo se usa en los eventos de cumpleaños donde el
 * organizador lo activa (`cumple_menu:<eventId>` en `settings`). Los precios de la carta YA incluyen el IVA (15 %),
 * por eso al activarlo el IVA del evento queda en 0. Cada persona puede corregir el precio de un plato (la carta puede
 * estar desactualizada): lo de la carta es solo el valor inicial.
 *
 * Es código y no base de datos a propósito: es una carta fija de un solo restaurante. Si cambian los precios, se editan aquí.
 */
export interface PalmerasItem {
  /** Estable: no cambiarla aunque cambie el nombre. */
  key: string
  /** Sin comas, «×» ni « — »: la descripción del pedido se arma con «2× nombre, 1× nombre». */
  label: string
  /** Solo para mostrar (qué trae el plato); no se guarda en el pedido. */
  detail?: string
  price: number
}

export interface PalmerasSection {
  title: string
  note?: string
  /** true = va en «Bebidas y extras»; false = va en «Valor» (la comida). */
  extras?: boolean
  items: PalmerasItem[]
}

export const PALMERAS_ID = 'palmeras'
export const PALMERAS_NAME = 'Las Palmeras'
export const MAX_QTY = 10

export const PALMERAS_MENU: PalmerasSection[] = [
  {
    title: 'Entradas',
    items: [
      { key: 'emp-queso', label: 'Empanada de verde con queso', price: 1.8 },
      { key: 'emp-camaron', label: 'Empanada de verde con camarón', price: 2.2 },
      { key: 'emp-mixta', label: 'Empanada de verde mixta', price: 2.2 },
      { key: 'conchas-asadas', label: 'Conchas asadas', price: 12.95 },
      { key: 'chicharron-pescado', label: 'Chicharrón de pescado', price: 11.5 },
      { key: 'bandeja-mixta', label: 'Bandeja mixta', detail: 'Mitad chicharrón de pescado, mitad camarones apanados', price: 11.5 },
    ],
  },
  {
    title: 'Sopas',
    items: [
      { key: 'sopa-bola', label: 'Sopa de bola de verde', price: 8.3 },
      { key: 'sopa-bola-esp', label: 'Sopa de bola de verde especial', price: 9.5 },
      { key: 'sopa-marinera', label: 'Sopa marinera', price: 13.95 },
      { key: 'viche-pescado', label: 'Viche de pescado', price: 8.95 },
      { key: 'viche-camaron', label: 'Viche de camarón', price: 8.95 },
      { key: 'viche-mixto', label: 'Viche mixto', price: 10.25 },
    ],
  },
  {
    title: 'Encebollados',
    note: 'Todos los encebollados incluyen una limonada.',
    items: [
      { key: 'enceb-pescado', label: 'Encebollado de pescado', price: 5.95 },
      { key: 'enceb-mixto', label: 'Mega encebollado mixto', price: 9.5 },
      { key: 'enceb-marinero', label: 'Mega encebollado marinero', price: 12.5 },
    ],
  },
  {
    title: 'Ceviches',
    items: [
      { key: 'cev-camaron', label: 'Ceviche de camarón', price: 9.95 },
      { key: 'cev-concha', label: 'Ceviche de concha', price: 11.95 },
      { key: 'cev-pescado', label: 'Ceviche de pescado', price: 9.95 },
      { key: 'cev-mixto', label: 'Ceviche mixto', price: 11.95 },
    ],
  },
  {
    title: 'Platos Junior',
    note: 'Incluyen limonada gratis.',
    items: [
      { key: 'jr-cev-camaron', label: 'Junior ceviche de camarón', price: 5.95 },
      { key: 'jr-cev-concha', label: 'Junior ceviche de concha', price: 5.95 },
      { key: 'jr-cev-pescado', label: 'Junior ceviche de pescado', price: 5.95 },
      { key: 'jr-filete', label: 'Junior filete de pescado', price: 5.95 },
      { key: 'jr-arroz-camaron', label: 'Junior arroz con camarón', price: 5.95 },
    ],
  },
  {
    title: 'Encocados',
    items: [
      { key: 'enc-pescado', label: 'Encocado de pescado', price: 11.75 },
      { key: 'enc-camaron', label: 'Encocado de camarón', price: 11.75 },
      { key: 'enc-mixto', label: 'Encocado mixto', price: 11.75 },
      { key: 'enc-trimixto', label: 'Encocado trimixto', price: 11.75 },
    ],
  },
  {
    title: 'Pescado y arroces',
    items: [
      { key: 'pescado-entero', label: 'Pescado entero jumbo', price: 12.95 },
      { key: 'filete-frito', label: 'Filete de pescado frito', price: 10.5 },
      { key: 'arroz-camaron', label: 'Arroz con camarón', price: 10.5 },
      { key: 'arroz-concha', label: 'Arroz con concha', price: 11.95 },
      { key: 'arroz-mixto', label: 'Arroz mixto', price: 11.95 },
      { key: 'arroz-mixto-esp', label: 'Arroz mixto especial', price: 11.95 },
      { key: 'arroz-marinero', label: 'Arroz marinero', price: 13.95 },
      { key: 'camarones-apanados', label: 'Camarones apanados', price: 10.5 },
      { key: 'camarones-ajillo', label: 'Camarones al ajillo', price: 10.5 },
    ],
  },
  {
    title: 'Comidas completas',
    items: [
      { key: 'cc1', label: 'Comida completa 1', detail: 'Filete de pescado, encocado de camarón, arroz blanco, menestra y patacones', price: 11.95 },
      { key: 'cc2', label: 'Comida completa 2', detail: 'Ceviche de camarón y de concha, filete de pescado, arroz blanco y patacones', price: 11.95 },
      { key: 'cc3', label: 'Comida completa 3', detail: 'Arroz con concha, filete de pescado, camarones apanados y patacones', price: 11.95 },
      { key: 'cc4', label: 'Comida completa 4', detail: 'Conchas asadas, filete de pescado, arroz con camarón y patacones', price: 11.95 },
    ],
  },
  {
    title: 'Porciones',
    extras: true,
    items: [
      { key: 'p-arroz', label: 'Porción de arroz', price: 1.8 },
      { key: 'p-patacones', label: 'Porción de patacones', price: 1.8 },
      { key: 'p-menestra', label: 'Porción de menestra', price: 1.8 },
      { key: 'p-cangrejo', label: 'Porción de cangrejo', price: 4.95 },
    ],
  },
  {
    title: 'Bebidas',
    extras: true,
    items: [
      { key: 'b-limonada', label: 'Limonada', price: 1.95 },
      { key: 'b-cerveza', label: 'Cerveza', price: 3.39 },
      { key: 'b-fuze', label: 'Fuze Tea', price: 2 },
      { key: 'b-agua', label: 'Agua', price: 1.95 },
      { key: 'b-colas', label: 'Colas', price: 1.95 },
      { key: 'b-coca', label: 'Coca Cola', price: 2 },
    ],
  },
]

/** Qué carta usa un evento: por ahora solo existe la de Las Palmeras. */
export type EventMenuId = typeof PALMERAS_ID

type Entry = { item: PalmerasItem; extras: boolean }
const INDEX = new Map<string, Entry>(
  PALMERAS_MENU.flatMap(s => s.items.map(item => [item.key, { item, extras: !!s.extras }] as const)),
)
const BY_LABEL = new Map<string, string>([...INDEX.values()].map(e => [e.item.label, e.item.key]))

/**
 * Lo que pidió cada quien: clave del plato → cantidad y precio unitario.
 * El precio arranca en el de la carta, pero cada persona lo puede corregir (la carta puede estar desactualizada y en el
 * local cobrar más). Las entradas con cantidad 0 se ignoran (sirven para recordar un precio corregido mientras se elige).
 */
export type Selection = Record<string, { qty: number; price: number }>

/** Precio de la carta de un plato (o undefined si no existe). */
export const cartaPrice = (key: string): number | undefined => INDEX.get(key)?.item.price

/** Nombre de un plato por su clave. */
export const labelOfPlate = (key: string): string => INDEX.get(key)?.item.label ?? key

export const MAX_PRICE = 999.99

/** Una nota corta del cliente («sin ají») va después de este separador en la descripción. */
const NOTE_SEP = ' — '
export const MAX_NOTE = 80
const money2 = (n: number) => n.toFixed(2)

/**
 * Valida lo que mandó el navegador: platos que existen, cantidades enteras de 1 a MAX_QTY y precios de 0 a MAX_PRICE.
 * Devuelve solo lo que tiene cantidad; null si algo no es válido.
 */
export function sanitizeSelection(raw: unknown): Selection | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const out: Selection = {}
  for (const [key, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!INDEX.has(key) || !v || typeof v !== 'object') return null
    const { qty, price } = v as { qty?: unknown; price?: unknown }
    const q = Number(qty)
    if (!Number.isInteger(q) || q < 0 || q > MAX_QTY) return null
    const p = price === undefined || price === null ? cartaPrice(key)! : Number(price)
    if (!Number.isFinite(p) || p < 0 || p > MAX_PRICE) return null
    if (q > 0) out[key] = { qty: q, price: round2(p) }
  }
  return out
}

/**
 * Del pedido (platos + nota) salen los tres datos que ya guarda cada pedido: descripción, valor y bebidas/extras.
 * Si el precio no es el de la carta, la descripción lo dice («2× Encebollado de pescado a $6.50»).
 */
export function menuOrder(sel: Selection, note = ''): { description: string; amount: number; extras: number } {
  let amount = 0
  let extras = 0
  const parts: string[] = []
  for (const section of PALMERAS_MENU) {
    for (const item of section.items) {
      const line = sel[item.key]
      if (!line || line.qty <= 0) continue
      const price = round2(line.price)
      parts.push(`${line.qty}× ${item.label}${price !== item.price ? ` a $${money2(price)}` : ''}`)
      if (section.extras) extras += price * line.qty
      else amount += price * line.qty
    }
  }
  const clean = note.trim().replace(/\s+/g, ' ').slice(0, MAX_NOTE)
  const description = parts.join(', ') + (clean && parts.length ? NOTE_SEP + clean : '')
  return { description, amount: round2(amount), extras: round2(extras) }
}

/** Para las rutas del servidor: del cuerpo de la petición saca el pedido ya calculado, o un mensaje de error. */
export function orderFromBody(rawSelection: unknown, rawNote: unknown): { description: string; amount: number; extras: number } | { error: string } {
  const selection = sanitizeSelection(rawSelection)
  if (!selection) return { error: 'El pedido tiene platos que no están en el menú' }
  if (Object.keys(selection).length === 0) return { error: 'Elige al menos un plato del menú' }
  return menuOrder(selection, typeof rawNote === 'string' ? rawNote : '')
}

/** Al revés: de la descripción guardada saca los platos (con su precio) y la nota, para poder editar el pedido. */
export function parseSelection(description: string): { selection: Selection; note: string } {
  const [main, ...rest] = description.split(NOTE_SEP)
  const selection: Selection = {}
  for (const part of main.split(', ')) {
    const m = /^(\d+)× (.+?)(?: a \$(\d+(?:\.\d{1,2})?))?$/.exec(part.trim())
    if (!m) continue
    const key = BY_LABEL.get(m[2])
    if (key) selection[key] = { qty: Math.min(MAX_QTY, Number(m[1])), price: m[3] !== undefined ? Number(m[3]) : cartaPrice(key)! }
  }
  return { selection, note: Object.keys(selection).length ? rest.join(NOTE_SEP) : '' }
}
