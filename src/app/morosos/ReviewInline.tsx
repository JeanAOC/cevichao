'use client'

import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'

/** Revisión de un aviso de pago (solo admins) a la vista en Morosos: foto, marcar pagado (borra la foto, con aviso) o rechazar. */
export default function ReviewInline({ debtId, method, proofUrl, who }: {
  debtId: string; method: 'transfer' | 'cash'; proofUrl: string | null; who: string
}) {
  const router = useRouter()
  const [modal, setModal] = useState<'approve' | 'reject' | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(action: 'approve' | 'reject') {
    setBusy(true)
    setError(null)
    const res = await fetch('/api/pagos/review', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ debtId, action, note }),
    })
    setBusy(false)
    if (!res.ok) { setError((await res.json().catch(() => ({}))).error ?? 'No se pudo completar'); return }
    setModal(null)
    router.refresh()
  }

  return (
    <div className="rounded-xl border p-3 space-y-2" style={{ borderColor: 'var(--primary)', background: 'color-mix(in srgb, var(--primary) 6%, var(--card))' }}>
      <p className="text-sm font-bold">
        {method === 'cash' ? `💵 Pago en efectivo de ${who}: por revisar` : `🏦 Comprobante de ${who}: por revisar`}
      </p>
      {proofUrl && (
        <a href={proofUrl} target="_blank" rel="noreferrer" className="inline-block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={proofUrl} alt={`Comprobante de ${who}`} className="max-h-48 rounded-lg border" style={{ borderColor: 'var(--border)' }} />
          <span className="block text-xs underline mt-1" style={{ color: 'var(--primary)' }}>Abrir grande</span>
        </a>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => (proofUrl ? setModal('approve') : run('approve'))} disabled={busy}
          className="text-sm px-4 min-h-11 rounded-lg font-bold disabled:opacity-50" style={{ background: 'var(--success)', color: 'var(--success-fg)' }}>
          ✓ Marcar pagado
        </button>
        <button type="button" onClick={() => setModal('reject')} disabled={busy}
          className="text-sm px-4 min-h-11 rounded-lg font-bold border-2 disabled:opacity-50" style={{ borderColor: 'var(--danger)', color: 'var(--danger)' }}>
          Rechazar
        </button>
      </div>
      {error && !modal && <p className="text-xs" style={{ color: 'var(--danger)' }}>{error}</p>}

      {modal && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" style={{ background: 'rgb(0 0 0 / 0.55)' }}
          onClick={() => !busy && setModal(null)}>
          <div role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border p-5 space-y-3 shadow-card" style={{ background: 'var(--card)', borderColor: 'var(--border)' }}>
            {modal === 'approve' ? (
              <>
                <h3 className="font-extrabold text-lg">⚠️ Se borrará el comprobante</h3>
                <p className="text-sm">Este pedido tiene un comprobante. Al marcarlo como pagado la foto se <b>borra</b> y no se podrá volver a ver. ¿Seguro?</p>
              </>
            ) : (
              <>
                <h3 className="font-extrabold text-lg">Rechazar el aviso de {who}</h3>
                <p className="text-sm">La deuda sigue pendiente{proofUrl ? ' y la foto se borra' : ''}. Puedes decirle por qué:</p>
                <input value={note} onChange={e => setNote(e.target.value)} maxLength={120} placeholder="Ej. El monto no coincide"
                  aria-label="Motivo" className="w-full px-3 min-h-11 rounded-xl text-sm" />
              </>
            )}
            {error && <p className="text-sm" style={{ color: 'var(--danger)' }}>{error}</p>}
            <div className="flex gap-2">
              <button type="button" onClick={() => run(modal)} disabled={busy}
                className="flex-1 min-h-11 rounded-xl text-sm font-bold disabled:opacity-50"
                style={modal === 'approve' ? { background: 'var(--success)', color: 'var(--success-fg)' } : { background: 'var(--danger)', color: 'var(--danger-fg)' }}>
                {busy ? '…' : modal === 'approve' ? 'Sí, marcar pagado' : 'Sí, rechazar'}
              </button>
              <button type="button" onClick={() => setModal(null)} disabled={busy}
                className="px-4 min-h-11 rounded-xl text-sm font-bold border" style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}>
                Volver
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  )
}
