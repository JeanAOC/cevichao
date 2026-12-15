'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

export default function MarkAllButton({ pending, date, withProof = 0 }: { pending: number; date?: string; withProof?: number }) {
  const [confirm, setConfirm] = useState(false)
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  async function markAll() {
    setLoading(true)
    await fetch('/api/pagos/mark-all', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date }),
    })
    setLoading(false)
    setConfirm(false)
    router.refresh()
  }

  if (confirm) {
    return (
      <div className="flex flex-col items-end gap-1.5">
        <div className="flex items-center gap-2">
          <button onClick={markAll} disabled={loading}
            className="text-sm px-4 min-h-11 rounded-lg font-bold disabled:opacity-50"
            style={{ background: 'var(--success)', color: 'var(--success-fg)' }}>
            {loading ? '…' : `Sí, ${pending} pagaron`}
          </button>
          <button onClick={() => setConfirm(false)} disabled={loading}
            className="text-sm px-4 min-h-11 rounded-lg font-bold border"
            style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}>
            No
          </button>
        </div>
        {withProof > 0 && (
          <p className="text-xs font-semibold max-w-60 text-right" style={{ color: 'var(--danger)' }}>
            ⚠️ {withProof} tiene{withProof !== 1 ? 'n' : ''} comprobante: se {withProof !== 1 ? 'borran' : 'borra'} sin revisar
          </p>
        )}
      </div>
    )
  }

  return (
    <button onClick={() => setConfirm(true)}
      className="text-sm px-4 min-h-11 rounded-lg font-bold"
      style={{ background: 'color-mix(in srgb, var(--success) 15%, var(--card))', color: 'var(--success)', border: '1.5px solid color-mix(in srgb, var(--success) 35%, transparent)' }}>
      ✓ Marcar todos pagados
    </button>
  )
}
