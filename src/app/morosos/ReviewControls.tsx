'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'

type View = 'review' | 'approve' | 'reject'

/**
 * Revisión de un aviso de pago (solo admins). En la lista solo hay un botón «Revisar comprobante»;
 * al pulsarlo se abre una ventana con la foto y las acciones: marcar pagado (borra la foto, con aviso) o rechazar.
 */
export default function ReviewControls({ debtId, method, proofUrl, who, compact = false }: {
  debtId: string; method: 'transfer' | 'cash'; proofUrl: string | null; who: string
  /** En listas (Pagos): solo el botón, sin la etiqueta */
  compact?: boolean
}) {
  const router = useRouter()
  const [view, setView] = useState<View | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Escape cierra la ventana
  useEffect(() => {
    if (!view) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) setView(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view, busy])

  async function run(action: 'approve' | 'reject') {
    setBusy(true)
    setError(null)
    const res = await fetch('/api/pagos/review', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ debtId, action, note }),
    })
    setBusy(false)
    if (!res.ok) { setError((await res.json().catch(() => ({}))).error ?? 'No se pudo completar'); return }
    setView(null)
    router.refresh()
  }

  const open = () => { setError(null); setNote(''); setView('review') }
  const btn = 'text-sm px-4 min-h-11 rounded-lg font-bold disabled:opacity-50'

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {!compact && <span className="chip chip-info">{method === 'cash' ? '💵 Pago en efectivo: por revisar' : '🏦 Comprobante: por revisar'}</span>}
        <button type="button" onClick={open} className={`${btn} border-2`} style={{ borderColor: 'var(--primary)', color: 'var(--primary)' }}>
          Revisar comprobante
        </button>
      </div>

      {view && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 overflow-y-auto" style={{ background: 'rgb(0 0 0 / 0.55)' }}
          onClick={() => !busy && setView(null)}>
          <div role="dialog" aria-modal="true" aria-label="Revisar comprobante" onClick={e => e.stopPropagation()}
            className={`w-full ${view === 'review' && proofUrl ? 'max-w-3xl' : 'max-w-md'} rounded-2xl border p-5 space-y-3 shadow-card my-auto`} style={{ background: 'var(--card)', borderColor: 'var(--border)' }}>

            {view === 'review' && (
              <>
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-extrabold text-lg">
                    {method === 'cash' ? `💵 Pago en efectivo de ${who}` : `🏦 Comprobante de ${who}`}
                  </h3>
                  <button type="button" onClick={() => setView(null)} aria-label="Cerrar" className="w-9 h-9 rounded-lg text-lg shrink-0" style={{ color: 'var(--muted)' }}>✕</button>
                </div>
                {proofUrl ? (
                  <a href={proofUrl} target="_blank" rel="noreferrer" className="block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={proofUrl} alt={`Comprobante de ${who}`} className="w-full max-h-[75vh] object-contain rounded-lg border bg-white" style={{ borderColor: 'var(--border)' }} />
                    <span className="block text-xs underline mt-1" style={{ color: 'var(--primary)' }}>Abrir grande en otra pestaña</span>
                  </a>
                ) : (
                  <p className="text-sm" style={{ color: 'var(--muted)' }}>No hay foto: confirma con quien recibió el dinero antes de marcarlo como pagado.</p>
                )}
                {error && <p className="text-sm" style={{ color: 'var(--danger)' }}>{error}</p>}
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => (proofUrl ? setView('approve') : run('approve'))}
                    className={btn} style={{ background: 'var(--success)', color: 'var(--success-fg)' }}>
                    {busy ? '…' : '✓ Marcar pagado'}
                  </button>
                  <button type="button" disabled={busy} onClick={() => setView('reject')}
                    className={`${btn} border-2`} style={{ borderColor: 'var(--danger)', color: 'var(--danger)' }}>
                    Rechazar
                  </button>
                </div>
              </>
            )}

            {view === 'approve' && (
              <>
                <h3 className="font-extrabold text-lg">⚠️ Se borrará el comprobante</h3>
                <p className="text-sm">Este pedido tiene un comprobante. Al marcarlo como pagado la foto se <b>borra</b> y no se podrá volver a ver. ¿Ya lo revisaste?</p>
                {error && <p className="text-sm" style={{ color: 'var(--danger)' }}>{error}</p>}
                <div className="flex gap-2">
                  <button type="button" onClick={() => run('approve')} disabled={busy}
                    className={`flex-1 ${btn}`} style={{ background: 'var(--success)', color: 'var(--success-fg)' }}>
                    {busy ? '…' : 'Sí, marcar pagado'}
                  </button>
                  <button type="button" onClick={() => setView('review')} disabled={busy}
                    className={`${btn} border`} style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}>Volver</button>
                </div>
              </>
            )}

            {view === 'reject' && (
              <>
                <h3 className="font-extrabold text-lg">Rechazar el aviso de {who}</h3>
                <p className="text-sm">La deuda sigue pendiente{proofUrl ? ' y la foto se borra' : ''}. Puedes decirle por qué:</p>
                <input value={note} onChange={e => setNote(e.target.value)} maxLength={120} placeholder="Ej. El monto no coincide"
                  aria-label="Motivo" className="w-full px-3 min-h-11 rounded-xl text-sm" />
                {error && <p className="text-sm" style={{ color: 'var(--danger)' }}>{error}</p>}
                <div className="flex gap-2">
                  <button type="button" onClick={() => run('reject')} disabled={busy}
                    className={`flex-1 ${btn}`} style={{ background: 'var(--danger)', color: 'var(--danger-fg)' }}>
                    {busy ? '…' : 'Sí, rechazar'}
                  </button>
                  <button type="button" onClick={() => setView('review')} disabled={busy}
                    className={`${btn} border`} style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}>Volver</button>
                </div>
              </>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}
