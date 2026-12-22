'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

/** Supabase responde en inglés: se traducen los errores más comunes. */
function friendlyError(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('invalid login credentials')) return 'El correo o la contraseña no son correctos.'
  if (m.includes('rate limit') || m.includes('too many')) return 'Demasiados intentos. Espera un momento y vuelve a probar.'
  return 'No se pudo entrar. Revisa tu internet e inténtalo de nuevo.'
}

/**
 * Acceso para quienes piden pero no tienen cuenta de la empresa. Solo entra: aquí no se crean cuentas
 * (y Supabase las rechaza, ver migrations/2026-12-21-sso-microsoft.sql).
 */
export default function EmailSignIn() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    const { error } = await createClient().auth.signInWithPassword({ email: email.trim(), password })
    if (error) { setError(friendlyError(error.message)); setLoading(false); return }
    router.push('/inicio')
    router.refresh()
  }

  return (
    <div className="mt-4 pt-3 border-t" style={{ borderColor: 'var(--border)' }}>
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        aria-controls="email-sign-in"
        className="min-h-11 text-sm font-bold underline"
        style={{ color: 'var(--primary)' }}
      >
        ¿No eres de la empresa? Entra con tu correo
      </button>

      {open && (
        <form id="email-sign-in" onSubmit={handleSubmit} className="flex flex-col gap-3 mt-2 text-left">
          <div>
            <label htmlFor="email" className="block text-sm font-semibold mb-1">Correo</label>
            <input id="email" type="email" autoComplete="email" inputMode="email" required autoFocus
              value={email} onChange={e => setEmail(e.target.value)}
              className="w-full px-4 fit-h rounded-xl text-sm" />
          </div>
          <div>
            <label htmlFor="password" className="block text-sm font-semibold mb-1">Contraseña</label>
            <div className="relative">
              <input id="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required
                value={password} onChange={e => setPassword(e.target.value)}
                className="w-full px-4 pr-20 fit-h rounded-xl text-sm" />
              <button type="button" onClick={() => setShowPassword(v => !v)} aria-pressed={showPassword}
                className="absolute right-1 top-1/2 -translate-y-1/2 h-11 px-3 rounded-lg text-sm font-semibold"
                style={{ color: 'var(--muted)' }}>
                {showPassword ? 'Ocultar' : 'Ver'}
              </button>
            </div>
          </div>

          {error && (
            <p role="alert" className="text-sm font-medium" style={{ color: 'var(--danger)' }}>{error}</p>
          )}

          <button type="submit" disabled={loading}
            className="w-full fit-h rounded-xl font-bold text-base border-2 transition-opacity disabled:opacity-60"
            style={{ borderColor: 'var(--primary)', color: 'var(--primary)' }}>
            {loading ? 'Entrando…' : 'Entrar'}
          </button>
        </form>
      )}
    </div>
  )
}
