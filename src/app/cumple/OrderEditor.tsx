'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { EXCLUDED, parseAmount, round2 } from '@/lib/cumple'
import { money } from '@/lib/menu'
import { labelOfPlate, MAX_NOTE, menuOrder, PALMERAS_NAME, parseSelection, type Selection } from '@/lib/palmeras'
import MenuPicker from './MenuPicker'

interface Props {
  /** 'me': la persona edita su propio pedido. 'manage': el organizador edita o agrega el de alguien. */
  mode: 'me' | 'manage'
  eventId: string
  ivaRate: number
  /** manage: editar un pedido que ya existe */
  orderId?: string
  /** manage: agregar a una persona de la app */
  userId?: string
  /** manage: agregar a un invitado sin cuenta */
  name?: string
  initial?: { attending: boolean; description: string; amount: number; extras_amount: number }
  submitLabel?: string
  onDone?: () => void
  /** Solo admins, desde Organizar: permite la opción «No participo». */
  canExclude?: boolean
  /** El evento pide con el menú del restaurante (Las Palmeras): se eligen platos en vez de escribir y poner montos. */
  menu?: boolean
}

const inputCls = 'w-full px-4 py-3 min-h-12 rounded-xl text-base'
const inputStyle = { color: 'var(--text)' }

function MoneyInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="text-sm font-semibold block mb-1.5">{label}</span>
      <div className="relative">
        <span className="absolute left-4 top-1/2 -translate-y-1/2" style={{ color: 'var(--muted)' }}>$</span>
        <input value={value} onChange={e => onChange(e.target.value)} inputMode="decimal" placeholder="0.00"
          className={`${inputCls} pl-8`} style={inputStyle} />
      </div>
    </label>
  )
}

export default function OrderEditor({ mode, eventId, ivaRate, orderId, userId, name, initial, submitLabel, onDone, canExclude = false, menu = false }: Props) {
  const router = useRouter()
  const [choice, setChoice] = useState<'order' | 'decline' | 'exclude'>(
    !initial || initial.attending ? 'order' : initial.description === EXCLUDED ? 'exclude' : 'decline')
  const attending = choice === 'order'
  const [description, setDescription] = useState(initial?.attending === false ? '' : initial?.description ?? '')
  const [amount, setAmount] = useState(initial && initial.amount > 0 ? initial.amount.toFixed(2) : '')
  const [extras, setExtras] = useState(initial && initial.extras_amount > 0 ? initial.extras_amount.toFixed(2) : '')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  // Evento con menú del restaurante: se eligen platos y el precio sale de la carta
  const [start] = useState(() => (menu && initial?.attending ? parseSelection(initial.description) : { selection: {} as Selection, note: '' }))
  const [selection, setSelection] = useState<Selection>(start.selection)
  const [note, setNote] = useState(start.note)
  const [pickerOpen, setPickerOpen] = useState(false)
  const picked = menu ? menuOrder(selection, note) : null
  const pickedCount = Object.values(selection).filter(l => l.qty > 0).length

  const a = picked ? picked.amount : parseAmount(amount)
  const e = picked ? picked.extras : parseAmount(extras)
  const valid = a !== null && e !== null && (!menu || !attending || pickedCount > 0)
  const base = a !== null && e !== null ? round2(a + e) : 0
  const iva = round2(base * (ivaRate / 100))

  async function save(ev: React.FormEvent) {
    ev.preventDefault()
    setSaving(true)
    setMessage(null)
    const common = {
      eventId, attending, excluded: canExclude && choice === 'exclude',
      ...(menu ? { selection, note } : { description, amount, extrasAmount: extras }),
    }
    const res = mode === 'me'
      ? await fetch('/api/cumple/me', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'save', ...common }),
        })
      : await fetch('/api/cumple/manage', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'saveOrder', orderId, userId, name, ...common }),
        })
    setSaving(false)
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      setMessage({ ok: false, text: data.error ?? 'No se pudo guardar' })
      return
    }
    setMessage({ ok: true, text: 'Guardado ✓' })
    router.refresh()
    onDone?.()
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <div className={`grid gap-2 ${canExclude ? 'grid-cols-3' : 'grid-cols-2'}`}>
        {([
          ['order', 'Voy a pedir'],
          ['decline', 'Esta vez no'],
          ...(canExclude ? [['exclude', 'No participo'] as const] : []),
        ] as (readonly ['order' | 'decline' | 'exclude', string])[]).map(([val, label]) => (
          <button key={label} type="button" onClick={() => setChoice(val)} aria-pressed={choice === val}
            className="min-h-12 px-1 rounded-xl font-bold text-sm border-2 transition-colors"
            style={choice === val
              ? { borderColor: 'var(--primary)', background: 'color-mix(in srgb, var(--primary) 12%, var(--card))', color: 'var(--primary)' }
              : { borderColor: 'var(--field-bd)', background: 'var(--card)', color: 'var(--text)' }}>
            {label}
          </button>
        ))}
      </div>

      {attending ? (
        <>
          {menu ? (
            <>
              <div className="space-y-2">
                <span className="text-sm font-semibold block">¿Qué vas a pedir? · Menú de {PALMERAS_NAME}</span>
                {pickedCount > 0 && (
                  <ul className="rounded-xl border px-4 py-2 text-sm divide-y" style={{ background: 'var(--card)', borderColor: 'var(--border)' }}>
                    {Object.entries(selection).filter(([, l]) => l.qty > 0).map(([key, l]) => (
                      <li key={key} className="flex justify-between gap-3 py-1.5" style={{ borderColor: 'var(--border)' }}>
                        <span>{l.qty}× {labelOfPlate(key)}</span>
                        <span className="shrink-0">{money(round2(l.qty * l.price))}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <button type="button" onClick={() => setPickerOpen(true)}
                  className="w-full min-h-12 rounded-xl font-bold border-2"
                  style={{ borderColor: 'var(--primary)', color: 'var(--primary)', background: 'var(--card)' }}>
                  {pickedCount > 0 ? '🍽️ Cambiar platos' : '🍽️ Elegir del menú'}
                </button>
              </div>
              {pickerOpen && <MenuPicker selection={selection} onChange={setSelection} onClose={() => setPickerOpen(false)} />}
              <label className="block">
                <span className="text-sm font-semibold block mb-1.5">Nota (opcional)</span>
                <input value={note} onChange={ev => setNote(ev.target.value)} maxLength={MAX_NOTE}
                  placeholder="Ej. sin cebolla, poco ají" className={inputCls} style={inputStyle} />
              </label>
            </>
          ) : (
            <>
              <label className="block">
                <span className="text-sm font-semibold block mb-1.5">¿Qué vas a pedir?</span>
                <textarea value={description} onChange={ev => setDescription(ev.target.value)} rows={2} maxLength={200} required
                  placeholder="Ej. Encebollado de pescado + 1 porción de arroz"
                  className={`${inputCls} resize-none`} style={inputStyle} />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <MoneyInput label="Valor" value={amount} onChange={setAmount} />
                <MoneyInput label="Bebidas y extras" value={extras} onChange={setExtras} />
              </div>
            </>
          )}

          {/* Cuenta como ticket */}
          <div className="rounded-xl border-2 border-dashed px-4 py-3 text-sm space-y-1" style={{ background: 'var(--card)', borderColor: 'var(--field-bd)' }}>
            {menu && picked && (
              <p className="pb-1" style={{ color: 'var(--muted)' }}>{picked.description || 'Todavía no elegiste nada'}</p>
            )}
            {menu ? (
              <>
                <div className="flex justify-between"><span style={{ color: 'var(--muted)' }}>Comida</span><span>{money(a ?? 0)}</span></div>
                <div className="flex justify-between"><span style={{ color: 'var(--muted)' }}>Bebidas y extras</span><span>{money(e ?? 0)}</span></div>
              </>
            ) : (
              <div className="flex justify-between"><span style={{ color: 'var(--muted)' }}>Valor + extras</span><span>{money(base)}</span></div>
            )}
            {(!menu || ivaRate > 0) && (
              <div className="flex justify-between"><span style={{ color: 'var(--muted)' }}>IVA {ivaRate}%</span><span>{money(iva)}</span></div>
            )}
            <div className="flex justify-between items-baseline font-extrabold border-t border-dashed pt-2 mt-1" style={{ borderColor: 'var(--field-bd)' }}>
              <span>Tu pedido</span><span className="font-display text-xl" style={{ color: 'var(--accent)' }}>{money(round2(base + iva))}</span>
            </div>
          </div>
        </>
      ) : (
        <p className="text-sm rounded-xl px-4 py-3 border" style={{ background: 'var(--card)', borderColor: 'var(--border)', color: 'var(--muted)' }}>
          {choice === 'exclude'
            ? 'No participas en este evento: no apareces en el resumen ni pagas nada (ni siquiera la parte del cumpleañero).'
            : 'No pides esta vez, pero igual pagas tu parte del cumpleañero.'}
        </p>
      )}

      {message && <p className="text-sm font-semibold" style={{ color: message.ok ? 'var(--success)' : 'var(--danger)' }}>{message.text}</p>}

      <button type="submit" disabled={saving || !valid}
        className="w-full min-h-12 rounded-xl font-bold disabled:opacity-50"
        style={{ background: 'var(--primary)', color: 'var(--primary-fg)' }}>
        {saving ? 'Guardando…' : (submitLabel ?? 'Guardar pedido')}
      </button>
    </form>
  )
}
