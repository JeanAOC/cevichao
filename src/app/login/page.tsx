import AppLogo from '@/components/AppLogo'
import Fireworks from '@/components/Fireworks'
import { newYearNumber } from '@/lib/newyear'
import CevicheBackdrop from './CevicheBackdrop'
import EmailSignIn from './EmailSignIn'
import MicrosoftSignIn from './MicrosoftSignIn'

/** Errores con los que /auth/callback devuelve a la persona: qué pasó y qué hacer. */
const ERRORS: Record<string, string> = {
  permiso: 'Falta el permiso para leer tu nombre y correo. Vuelve a intentarlo y pulsa «Aceptar» en la pantalla de Microsoft. Si no te deja, pide a un administrador de Microsoft que apruebe la aplicación.',
  cuenta: 'Esa cuenta de Microsoft no tiene acceso. Entra con tu cuenta de la empresa o, si no eres de la empresa, con tu correo.',
  perfil: 'Microsoft no entregó tu correo. Avisa a un administrador para que revise los permisos de la aplicación y que tu cuenta tenga correo.',
  general: 'No se completó el inicio de sesión. Inténtalo de nuevo; si sigue igual, avisa a un administrador.',
}

export default async function LoginPage({ searchParams }: {
  searchParams: Promise<{ error?: string; codigo?: string }>
}) {
  const { error, codigo } = await searchParams
  const message = typeof error === 'string' ? (Object.hasOwn(ERRORS, error) ? ERRORS[error] : ERRORS.general) : ''
  // El código viene en la dirección: solo se muestra si de verdad parece un código de Microsoft
  const detail = message && typeof codigo === 'string' && /^AADSTS\d+$/.test(codigo) ? ` (${codigo})` : ''

  return (
    <div className="ny-night relative overflow-hidden min-h-dvh flex flex-col">
      {/* Solo en Año Nuevo: fuegos artificiales detrás del login */}
      <Fireworks />
      <CevicheBackdrop />
      {/* Toldo a todo el ancho: la entrada al «puesto» */}
      <div className="relative z-10 h-5 shrink-0" style={{ background: 'var(--accent)' }}>
        <div className="awning absolute left-0 right-0 top-full" aria-hidden />
      </div>

      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-6">
        {/* Celular de lado (muy bajo): logo a la izquierda y botón a la derecha */}
        <div className="w-full max-w-sm text-center [@media(max-height:500px)]:max-w-2xl [@media(max-height:500px)]:flex [@media(max-height:500px)]:items-center [@media(max-height:500px)]:gap-8">
          <div className="[@media(max-height:500px)]:flex-1 [@media(max-height:500px)]:mb-0!" style={{ marginBottom: 'clamp(1rem, 4dvh, 2rem)' }}>
            <AppLogo className="mx-auto" style={{ width: 'clamp(4.5rem, 22dvh, 11rem)', height: 'clamp(4.5rem, 22dvh, 11rem)' }} />
            <h1 className="font-extrabold leading-none mt-2" style={{ color: 'var(--primary)', fontSize: 'clamp(2.25rem, 9dvh, 4rem)' }}>Pedidos</h1>
            <p className="text-base mt-2" style={{ color: 'var(--muted)' }}>Cevichao y cumpleaños del equipo</p>
            <p className="ny-only text-sm font-bold font-display mt-1" style={{ color: 'var(--accent)' }}>🎉 ¡Feliz {newYearNumber()}!</p>
          </div>

          <div className="rounded-2xl border shadow-card p-5 [@media(max-height:500px)]:flex-1 [@media(max-height:500px)]:min-w-0" style={{ background: 'var(--card)', borderColor: 'var(--border)' }}>
            <MicrosoftSignIn initialError={message + detail} />
            <p className="text-sm mt-3" style={{ color: 'var(--muted)' }}>Usa tu cuenta de la empresa.</p>
            <EmailSignIn />
          </div>
        </div>
      </main>
    </div>
  )
}
