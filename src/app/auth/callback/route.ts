import { createClient } from '@/lib/supabase/server'
import { NextResponse, type NextRequest } from 'next/server'

/** A dónde Microsoft (a través de Supabase) devuelve a la persona después de iniciar sesión. */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl
  const code = searchParams.get('code')
  let reason = searchParams.get('error_description') ?? searchParams.get('error') ?? ''

  if (code) {
    const supabase = await createClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) return NextResponse.redirect(`${origin}/inicio`)
    reason = error.message
  }

  // El motivo completo queda en el log del servidor; a la pantalla solo va el tipo y el código de Microsoft
  console.error('Inicio de sesión con Microsoft falló:', reason || 'sin código')

  const type = /AADSTS(65001|65004|90094)/.test(reason) ? 'permiso'
    : /AADSTS(50020|50105)/.test(reason) ? 'cuenta'
    : /user profile|email/i.test(reason) ? 'perfil'
    : 'general'

  const destination = new URL('/login', origin)
  destination.searchParams.set('error', type)
  const microsoftCode = reason.match(/AADSTS\d+/)?.[0]
  if (microsoftCode) destination.searchParams.set('codigo', microsoftCode)
  return NextResponse.redirect(destination)
}
