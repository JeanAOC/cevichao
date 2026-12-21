'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { parseAmount, round2 } from '@/lib/cumple'
import { money } from '@/lib/menu'
import { MAX_PRICE, MAX_QTY, menuOrder, PALMERAS_MENU, PALMERAS_NAME, type PalmerasItem, type Selection } from '@/lib/palmeras'

interface Props {
  selection: Selection
  onChange: (next: Selection) => void
  onClose: () => void
}

/** Minúsculas y sin tildes, para que «camaron» encuentre «camarón». */
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

const stepBtn = 'w-11 h-11 rounded-xl text-xl font-bold border-2 disabled:opacity-30 shrink-0'

/** Precio que la persona puede corregir. Mientras escribe guarda el texto; si queda mal, al salir vuelve al último bueno. */
function PriceField({ value, carta, onCommit }: { value: number; carta: number; onCommit: (n: number) => void }) {
  const [text, setText] = useState(value.toFixed(2))
  const edited = round2(value) !== round2(carta)

  function change(v: string) {
    setText(v)
    const n = v.trim() === '' ? null : parseAmount(v)
    if (n !== null && n <= MAX_PRICE) onCommit(n)
  }

  return (
    <div className="flex items-center gap-2">
      <div className="relative">
        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-sm" style={{ color: 'var(--muted)' }}>$</span>
        <input value={text} onChange={e => change(e.target.value)} onBlur={() => setText(value.toFixed(2))}
          inputMode="decimal" aria-label="Precio de este plato"
          className="w-24 pl-6 pr-2 min-h-9 rounded-lg text-base font-semibold"
          style={{ color: edited ? 'var(--accent)' : 'var(--text)' }} />
      </div>
      {edited && (
        <button type="button" onClick={() => { setText(carta.toFixed(2)); onCommit(carta) }}
          className="text-xs underline min-h-9 px-1" style={{ color: 'var(--muted)' }}>
          carta {money(carta)}
        </button>
      )}
    </div>
  )
}

/**
 * Carta de Las Palmeras en una ventana (modal): una sección a la vez, con cantidad y precio editable por plato.
 * Los cambios se aplican al momento; «Listo» solo cierra.
 */
export default function MenuPicker({ selection, onChange, onClose }: Props) {
  const [tab, setTab] = useState(0)
  const [query, setQuery] = useState('')
  const section = PALMERAS_MENU[tab]
  const q = norm(query)
  const searching = q !== ''
  // Con búsqueda: platos de TODAS las secciones que coincidan (también por el detalle); sin búsqueda: la sección elegida
  const shown = searching
    ? PALMERAS_MENU.flatMap(s => s.items).filter(i => norm(`${i.label} ${i.detail ?? ''}`).includes(q))
    : section.items

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  }, [onClose])

  function setLine(item: PalmerasItem, patch: Partial<{ qty: number; price: number }>) {
    const cur = selection[item.key] ?? { qty: 0, price: item.price }
    const line = { ...cur, ...patch }
    const next = { ...selection }
    if (line.qty <= 0 && round2(line.price) === item.price) delete next[item.key]
    else next[item.key] = line
    onChange(next)
  }

  const qtyIn = (s: (typeof PALMERAS_MENU)[number]) => s.items.reduce((n, i) => n + (selection[i.key]?.qty ?? 0), 0)
  const order = menuOrder(selection)
  const total = round2(order.amount + order.extras)
  const totalQty = PALMERAS_MENU.reduce((n, s) => n + qtyIn(s), 0)

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center sm:p-4"
      style={{ background: 'rgb(0 0 0 / 0.5)' }} onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="menu-modal-title" onClick={e => e.stopPropagation()}
        className="w-full sm:max-w-lg h-[94dvh] sm:h-[85dvh] flex flex-col rounded-t-2xl sm:rounded-2xl border shadow-card overflow-hidden"
        style={{ background: 'var(--card)', borderColor: 'var(--border)' }}>

        <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-2">
          <h2 id="menu-modal-title" className="font-display text-xl font-extrabold">Menú de {PALMERAS_NAME}</h2>
          <button type="button" onClick={onClose} aria-label="Cerrar"
            className="w-11 h-11 rounded-full text-lg shrink-0" style={{ color: 'var(--muted)' }}>✕</button>
        </div>

        {/* Buscador: busca en toda la carta (sin importar mayúsculas ni tildes) */}
        <div className="px-4 pb-2 relative">
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar plato…"
            aria-label="Buscar plato" autoComplete="off" enterKeyHint="search"
            className="w-full px-4 min-h-11 rounded-xl text-base" />
        </div>

        {/* Secciones: una a la vez (con búsqueda se ocultan y salen los resultados de toda la carta) */}
        {!searching && <div role="tablist" className="flex gap-2 overflow-x-auto px-4 pb-3 border-b" style={{ borderColor: 'var(--border)' }}>
          {PALMERAS_MENU.map((s, i) => {
            const n = qtyIn(s)
            const active = i === tab
            return (
              <button key={s.title} type="button" role="tab" aria-selected={active} onClick={() => setTab(i)}
                className="shrink-0 min-h-11 px-4 rounded-full text-sm font-bold border-2 whitespace-nowrap"
                style={active
                  ? { borderColor: 'var(--primary)', background: 'var(--primary)', color: 'var(--primary-fg)' }
                  : { borderColor: 'var(--field-bd)', background: 'var(--card)', color: 'var(--text)' }}>
                {s.title}{n > 0 ? ` · ${n}` : ''}
              </button>
            )
          })}
        </div>}

        <div className={`flex-1 overflow-y-auto px-4 py-2 ${searching ? 'border-t' : ''}`} style={{ borderColor: 'var(--border)' }}>
          {!searching && section.note && <p className="text-xs py-1" style={{ color: 'var(--muted)' }}>{section.note}</p>}
          {searching && shown.length === 0 && (
            <p className="text-center py-10 text-sm" style={{ color: 'var(--muted)' }}>No hay ningún plato que se llame «{query.trim()}».</p>
          )}
          <ul>
            {shown.map(item => {
              const line = selection[item.key]
              const qty = line?.qty ?? 0
              const price = line?.price ?? item.price
              return (
                <li key={item.key} className="py-3 border-t first:border-t-0 space-y-2" style={{ borderColor: 'var(--border)' }}>
                  <div className="flex items-center gap-3">
                    <div className="flex-1 min-w-0">
                      <p className={`leading-tight ${qty > 0 ? 'font-bold' : ''}`}>{item.label}</p>
                      {item.detail && <p className="text-xs leading-snug" style={{ color: 'var(--muted)' }}>{item.detail}</p>}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button type="button" onClick={() => setLine(item, { qty: qty - 1 })} disabled={qty === 0}
                        aria-label={`Quitar uno: ${item.label}`} className={stepBtn}
                        style={{ borderColor: 'var(--field-bd)', background: 'var(--card)', color: 'var(--text)' }}>−</button>
                      <span className="w-7 text-center font-extrabold tabular-nums" aria-live="polite">{qty}</span>
                      <button type="button" onClick={() => setLine(item, { qty: qty + 1 })} disabled={qty >= MAX_QTY}
                        aria-label={`Agregar uno: ${item.label}`} className={stepBtn}
                        style={qty > 0
                          ? { borderColor: 'var(--primary)', background: 'var(--primary)', color: 'var(--primary-fg)' }
                          : { borderColor: 'var(--primary)', background: 'var(--card)', color: 'var(--primary)' }}>+</button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <PriceField value={price} carta={item.price}
                      onCommit={n => setLine(item, { price: n })} />
                    {qty > 0 && <span className="text-sm font-bold" style={{ color: 'var(--accent)' }}>{money(round2(price * qty))}</span>}
                  </div>
                </li>
              )
            })}
          </ul>
        </div>

        <div className="border-t px-4 py-3 space-y-2" style={{ borderColor: 'var(--border)', background: 'var(--card)' }}>
          <button type="button" onClick={onClose}
            className="w-full min-h-12 rounded-xl font-bold flex items-center justify-between px-4"
            style={{ background: 'var(--primary)', color: 'var(--primary-fg)' }}>
            <span>Listo{totalQty > 0 ? ` · ${totalQty} plato${totalQty !== 1 ? 's' : ''}` : ''}</span>
            <span>{money(total)}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
