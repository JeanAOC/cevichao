'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

/**
 * Botón de inicio de sesión único (SSO) con la cuenta de la empresa en Microsoft Entra ID.
 * Microsoft valida a la persona y Supabase crea la sesión: la app no maneja contraseñas.
 */
export default function MicrosoftSignIn({ initialError }: { initialError: string }) {
  const [error, setError] = useState(initialError)
  const [loading, setLoading] = useState(false)

  // Al volver con la flecha «atrás» desde Microsoft, el navegador puede restaurar la página con el botón «cargando»
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) setLoading(false) }
    window.addEventListener('pageshow', onShow)
    return () => window.removeEventListener('pageshow', onShow)
  }, [])

  async function signIn() {
    setError('')
    setLoading(true)
    const { error } = await createClient().auth.signInWithOAuth({
      provider: 'azure',
      options: {
        scopes: 'email', // Entra no entrega el correo si no se pide
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    })
    // Si todo sale bien, el navegador se va a Microsoft y no llega aquí
    if (error) {
      setError('No se pudo abrir el inicio de sesión de Microsoft. Revisa tu internet e inténtalo de nuevo.')
      setLoading(false)
    }
  }

  return (
    <>
      {error && (
        <p role="alert" className="text-sm font-medium rounded-lg px-3 py-2 mb-4 text-left"
          style={{ background: 'color-mix(in srgb, var(--danger) 12%, var(--card))', color: 'var(--danger)', border: '1px solid color-mix(in srgb, var(--danger) 40%, transparent)' }}>
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={signIn}
        disabled={loading}
        className="w-full min-h-13 rounded-xl font-bold text-base flex items-center justify-center gap-3 transition-opacity disabled:opacity-60"
        style={{ background: 'var(--primary)', color: 'var(--primary-fg)' }}
      >
        <span className="flex items-center justify-center w-7 h-7 rounded-md bg-white" aria-hidden>
          <svg width="16" height="16" viewBox="0 0 21 21">
            <rect x="1" y="1" width="9" height="9" fill="#f25022" />
            <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
            <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
            <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
          </svg>
        </span>
        {loading ? 'Abriendo Microsoft…' : 'Continuar con Microsoft'}
      </button>
    </>
  )
}
