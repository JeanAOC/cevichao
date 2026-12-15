import { createAdminClient } from '@/lib/supabase/admin'

/** Comprobantes de pago («Ya pagué»): ver migrations/2026-12-16-comprobantes.sql */
export const PROOF_BUCKET = 'comprobantes'

export interface Claim {
  id: string
  user_id: string
  /** «c:<pedido>» Cevichao, «h:<pedido>» Cevichocho, «e:<pedido del evento>» Cumpleaños (igual que Debt.id) */
  debt_id: string
  module: 'cevichao' | 'cevichocho' | 'cumple'
  method: 'transfer' | 'cash'
  proof_path: string | null
  status: 'pending' | 'rejected'
  note: string
  created_at: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Todos los comprobantes (si la tabla todavía no existe, no hay ninguno). */
export async function loadClaims(): Promise<Claim[]> {
  const { data, error } = await createAdminClient().from('payment_claims').select('*').order('created_at', { ascending: true })
  return error ? [] : ((data ?? []) as Claim[])
}

/** Borra los comprobantes de esas deudas: la foto del almacenamiento y la fila. No falla si no hay nada. */
export async function deleteClaims(debtIds: string[]): Promise<void> {
  if (debtIds.length === 0) return
  const admin = createAdminClient()
  const { data, error } = await admin.from('payment_claims').select('id, proof_path').in('debt_id', debtIds)
  if (error || !data || data.length === 0) return
  const paths = data.map(r => r.proof_path).filter((p): p is string => !!p)
  if (paths.length > 0) await admin.storage.from(PROOF_BUCKET).remove(paths)
  await admin.from('payment_claims').delete().in('id', data.map(r => r.id))
}

/** Enlaces temporales (1 hora) para ver las fotos. Solo se piden para admins. */
export async function signedProofUrls(paths: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  if (paths.length === 0) return out
  const { data } = await createAdminClient().storage.from(PROOF_BUCKET).createSignedUrls(paths, 3600)
  for (const r of data ?? []) if (r.path && r.signedUrl) out.set(r.path, r.signedUrl)
  return out
}

/** Marca como pagada la deuda de ese id. Devuelve un mensaje de error o null. */
export async function markDebtPaid(debtId: string): Promise<string | null> {
  const [prefix, id] = [debtId.slice(0, 2), debtId.slice(2)]
  const table = prefix === 'c:' ? 'orders' : prefix === 'h:' ? 'chocho_orders' : prefix === 'e:' ? 'event_orders' : null
  if (!table || !UUID.test(id)) return 'Deuda inválida'
  const { error } = await createAdminClient().from(table).update({ paid: true, paid_at: new Date().toISOString() }).eq('id', id)
  return error ? error.message : null
}
