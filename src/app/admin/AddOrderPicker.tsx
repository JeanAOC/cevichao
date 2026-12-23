'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

/** Añadir el pedido de hoy de otra persona: una cuenta que aún no pidió, o un invitado sin cuenta. */
export default function AddOrderPicker({ people }: { people: { id: string; name: string }[] }) {
  const router = useRouter()
  const [userId, setUserId] = useState('')
  const [guest, setGuest] = useState('')

  function goGuest(e: React.FormEvent) {
    e.preventDefault()
    const name = guest.replace(/\s+/g, ' ').trim()
    if (name) router.push(`/admin/nuevo?invitado=${encodeURIComponent(name)}`)
  }

  return (
    <div className="rounded-2xl border p-4 shadow-card space-y-4" style={{ background: 'var(--card)', borderColor: 'var(--border)' }}>
      <div className="space-y-2">
        <p className="font-extrabold font-display text-lg leading-tight">➕ Añadir el pedido de alguien</p>
        <p className="text-sm" style={{ color: 'var(--muted)' }}>
          Personas con cuenta que todavía no piden hoy ({people.length}).
        </p>
        {people.length === 0 ? (
          <p className="text-sm font-bold" style={{ color: 'var(--muted)' }}>Todos ya tienen su pedido de hoy.</p>
        ) : (
          <div className="flex flex-col sm:flex-row gap-2">
            <select value={userId} onChange={e => setUserId(e.target.value)} aria-label="Persona"
              className="flex-1 min-w-0 rounded-xl border px-3 min-h-11">
              <option value="">Elige a la persona…</option>
              {people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <button type="button" disabled={!userId} onClick={() => router.push(`/admin/nuevo?user=${userId}`)}
              className="px-5 min-h-11 rounded-xl font-bold disabled:opacity-50"
              style={{ background: 'var(--primary)', color: 'var(--primary-fg)' }}>
              Hacer su pedido
            </button>
          </div>
        )}
      </div>

      <form onSubmit={goGuest} className="space-y-2 border-t pt-3" style={{ borderColor: 'var(--border)' }}>
        <p className="font-bold">¿No tiene cuenta? Añádelo como invitado</p>
        <div className="flex flex-col sm:flex-row gap-2">
          <input value={guest} onChange={e => setGuest(e.target.value)} maxLength={40} placeholder="Nombre del invitado"
            aria-label="Nombre del invitado" className="flex-1 min-w-0 rounded-xl border px-3 min-h-11" />
          <button type="submit" disabled={!guest.trim()}
            className="px-5 min-h-11 rounded-xl font-bold border disabled:opacity-50"
            style={{ borderColor: 'var(--primary)', color: 'var(--primary)' }}>
            Hacer su pedido
          </button>
        </div>
      </form>
    </div>
  )
}
