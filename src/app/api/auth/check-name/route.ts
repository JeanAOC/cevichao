import { createAdminClient } from '@/lib/supabase/admin'
import { sameName } from '@/lib/names'
import { NextResponse } from 'next/server'

/**
 * Antes de registrarse: dice si ya existe alguien con ese nombre y apellido (sin importar mayúsculas, tildes
 * ni espacios de más). Es pública porque se usa en la pantalla de registro, antes de tener sesión.
 * Solo responde sí/no: no devuelve datos de nadie.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null)
  const name = typeof body?.name === 'string' ? body.name : ''
  if (!name.trim()) return NextResponse.json({ error: 'Ingresa tu nombre' }, { status: 400 })

  const { data, error } = await createAdminClient().from('profiles').select('display_name')
  if (error) return NextResponse.json({ error: 'No se pudo verificar el nombre. Intenta de nuevo.' }, { status: 500 })

  const taken = (data ?? []).some(p => sameName(p.display_name ?? '', name))
  return NextResponse.json({ available: !taken })
}
