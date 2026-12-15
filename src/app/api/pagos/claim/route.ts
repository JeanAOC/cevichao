import { randomUUID } from 'crypto'
import { getStaff } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { loadDebts } from '@/lib/debts'
import { deleteClaims, PROOF_BUCKET } from '@/lib/claims'
import { debtInfo, logDebtAudit } from '@/lib/audit'
import { NextResponse } from 'next/server'

const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status })
const MISSING = 'Falta crear la tabla de comprobantes: ejecuta el SQL «comprobantes» en Supabase.'
const IMAGE = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/
const MAX_B64 = 320_000 // ~240 KB: la app ya reduce la foto, esto es solo un tope

/**
 * «Ya pagué» (cualquiera, sobre sus propias deudas) o cancelar ese aviso.
 *  { action: 'submit', debtId, method: 'transfer' | 'cash', proof?: dataURL }  (transferencia = foto obligatoria)
 *  { action: 'cancel', debtId }
 */
export async function POST(req: Request) {
  const staff = await getStaff()
  if (!staff) return err('Unauthorized', 401)
  const body = await req.json().catch(() => null)
  if (!body || typeof body.debtId !== 'string') return err('Deuda inválida')
  const debtId: string = body.debtId

  const admin = createAdminClient()
  const { data: existing, error: readError } = await admin.from('payment_claims').select('user_id').eq('debt_id', debtId).maybeSingle()
  if (readError) return err(readError.code === '42P01' || readError.code === 'PGRST205' ? MISSING : readError.message, 500)

  if (body.action === 'cancel') {
    if (!existing || existing.user_id !== staff.userId) return err('No hay nada que cancelar', 404)
    await deleteClaims([debtId])
    await logDebtAudit(staff, 'claim_cancel', await debtInfo(debtId))
    return NextResponse.json({ ok: true })
  }

  if (body.action !== 'submit') return err('Acción inválida')
  if (body.method !== 'transfer' && body.method !== 'cash') return err('Elige cómo pagaste')
  if (existing && existing.user_id !== staff.userId) return err('Esa deuda ya tiene un aviso de otra persona', 409)

  // Solo sobre mis propias deudas (todavía sin pagar)
  const debt = (await loadDebts()).find(d => d.id === debtId && d.userId === staff.userId)
  if (!debt) return err('No encontramos esa deuda (quizá ya está pagada)', 404)

  let proofPath: string | null = null
  if (body.method === 'transfer') {
    const m = typeof body.proof === 'string' && body.proof.length <= MAX_B64 ? IMAGE.exec(body.proof) : null
    if (!m) return err('Sube la foto del comprobante (imagen pequeña)')
    proofPath = `${staff.userId}/${randomUUID()}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`
    const { error: upError } = await admin.storage.from(PROOF_BUCKET)
      .upload(proofPath, Buffer.from(m[2], 'base64'), { contentType: `image/${m[1]}` })
    if (upError) return err(/bucket/i.test(upError.message) ? MISSING : upError.message, 500)
  }

  // Si había un aviso anterior (por ejemplo, rechazado), se borra su foto antes de guardar el nuevo
  if (existing) await deleteClaims([debtId])
  const { error } = await admin.from('payment_claims').insert({
    user_id: staff.userId, debt_id: debtId, module: debt.module, method: body.method, proof_path: proofPath, status: 'pending', note: '',
  })
  if (error) {
    if (proofPath) await admin.storage.from(PROOF_BUCKET).remove([proofPath])
    return err(error.code === '42P01' || error.code === 'PGRST205' ? MISSING : error.message, 500)
  }
  await logDebtAudit(staff, 'claim_submit', await debtInfo(debtId), body.method === 'cash' ? 'efectivo' : 'transferencia con foto')
  return NextResponse.json({ ok: true })
}
