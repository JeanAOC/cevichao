'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'

const MAX_SIDE = 1000 // px: un comprobante se lee bien así y pesa poco
const MAX_CHARS = 300_000 // tope del servidor (~220 KB)

/** Reduce la foto a un JPEG pequeño (data URL), bajando la calidad hasta que quepa. */
function compress(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(img.width * scale)
      canvas.height = Math.round(img.height * scale)
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#fff' // capturas con fondo transparente
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      for (const q of [0.7, 0.55, 0.4, 0.3]) {
        const out = canvas.toDataURL('image/jpeg', q)
        if (out.length <= MAX_CHARS) return resolve(out)
      }
      reject(new Error('La foto es demasiado pesada'))
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se pudo leer la imagen')) }
    img.src = url
  })
}

export interface ClaimInfo { status: 'pending' | 'rejected'; method: 'transfer' | 'cash'; note: string }

/** «Ya pagué»: foto del comprobante (transferencia) o aviso de efectivo. Queda por revisar hasta que un admin lo apruebe. */
export default function ClaimButton({ debtId, claim }: { debtId: string; claim?: ClaimInfo }) {
  const router = useRouter()
  const fileRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [method, setMethod] = useState<'transfer' | 'cash'>('transfer')
  const [proof, setProof] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function send(body: Record<string, unknown>) {
    setBusy(true)
    setError(null)
    const res = await fetch('/api/pagos/claim', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    setBusy(false)
    if (!res.ok) { setError((await res.json().catch(() => ({}))).error ?? 'No se pudo enviar'); return false }
    return true
  }

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try { setProof(await compress(file)); setError(null) } catch (err) { setError((err as Error).message) }
  }

  async function submit() {
    if (method === 'transfer' && !proof) { setError('Sube la foto del comprobante'); return }
    if (await send({ action: 'submit', debtId, method, proof: method === 'transfer' ? proof : undefined })) {
      setOpen(false); setProof(null); router.refresh()
    }
  }

  async function cancel() {
    if (await send({ action: 'cancel', debtId })) router.refresh()
  }

  if (claim?.status === 'pending' && !open) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="chip chip-info">⏳ {claim.method === 'cash' ? 'Dijiste que pagaste en efectivo' : 'Comprobante enviado'}: por revisar</span>
        <button type="button" onClick={cancel} disabled={busy} className="text-xs font-bold underline" style={{ color: 'var(--muted)' }}>Cancelar aviso</button>
        {error && <span className="text-xs" style={{ color: 'var(--danger)' }}>{error}</span>}
      </div>
    )
  }

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {claim?.status === 'rejected' && (
          <span className="chip chip-warn">❌ Rechazado{claim.note ? `: ${claim.note}` : ''}</span>
        )}
        <button type="button" onClick={() => setOpen(true)}
          className="text-sm px-4 min-h-11 rounded-lg font-bold border-2" style={{ borderColor: 'var(--primary)', color: 'var(--primary)' }}>
          {claim?.status === 'rejected' ? 'Avisar de nuevo' : 'Ya pagué'}
        </button>
      </div>
    )
  }

  return (
    <div className="rounded-xl border p-3 space-y-3 w-full" style={{ borderColor: 'var(--border)', background: 'var(--card)' }}>
      <div className="grid grid-cols-2 gap-2">
        {([['transfer', '🏦 Transferencia'], ['cash', '💵 Efectivo']] as const).map(([m, label]) => (
          <button key={m} type="button" onClick={() => { setMethod(m); setError(null) }}
            className="min-h-11 rounded-xl text-sm font-bold border-2"
            style={method === m ? { borderColor: 'var(--primary)', background: 'var(--primary)', color: 'var(--primary-fg)' } : { borderColor: 'var(--border)' }}>
            {label}
          </button>
        ))}
      </div>

      {method === 'transfer' ? (
        <div className="space-y-2">
          <input ref={fileRef} type="file" accept="image/*" onChange={pick} className="hidden" />
          {proof ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={proof} alt="Tu comprobante" className="max-h-56 rounded-lg border" style={{ borderColor: 'var(--border)' }} />
          ) : (
            <p className="text-sm" style={{ color: 'var(--muted)' }}>Sube la captura o la foto del comprobante. Se borra cuando un admin lo revisa.</p>
          )}
          <button type="button" onClick={() => fileRef.current?.click()} className="text-sm px-4 min-h-11 rounded-lg font-bold border"
            style={{ borderColor: 'var(--primary)', color: 'var(--primary)' }}>
            {proof ? 'Cambiar foto' : '📷 Subir comprobante'}
          </button>
        </div>
      ) : (
        <p className="text-sm" style={{ color: 'var(--muted)' }}>Avisa que pagaste en efectivo. Un admin lo confirma con quien recibió el dinero.</p>
      )}

      {error && <p className="text-sm font-semibold" style={{ color: 'var(--danger)' }}>{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={submit} disabled={busy}
          className="flex-1 min-h-11 rounded-xl text-sm font-bold disabled:opacity-50" style={{ background: 'var(--primary)', color: 'var(--primary-fg)' }}>
          {busy ? 'Enviando…' : 'Enviar'}
        </button>
        <button type="button" onClick={() => { setOpen(false); setError(null) }} disabled={busy}
          className="px-4 min-h-11 rounded-xl text-sm font-bold border" style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}>
          Cancelar
        </button>
      </div>
    </div>
  )
}
