import { getStaff } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { deleteClaims, markDebtPaid, PROOF_BUCKET } from '@/lib/claims'
import { debtInfo, logDebtAudit } from '@/lib/audit'
import { NextResponse } from 'next/server'

const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status })

/**
 * Revisión de un comprobante (solo admins). En los dos casos la FOTO SE BORRA.
 *  { debtId, action: 'approve' }                  → la deuda queda pagada y el aviso desaparece
 *  { debtId, action: 'reject', note?: string }    → la deuda sigue pendiente; la persona ve el motivo y puede avisar de nuevo
 */
export async function POST(req: Request) {
  const staff = await getStaff()
  if (!staff) return err('Unauthorized', 401)
  if (!staff.isAdmin) return err('Forbidden', 403)

  const body = await req.json().catch(() => null)
  if (!body || typeof body.debtId !== 'string') return err('Deuda inválida')
  const admin = createAdminClient()

  const { data: claim } = await admin.from('payment_claims').select('id, proof_path').eq('debt_id', body.debtId).maybeSingle()
  if (!claim) return err('Ese aviso ya no existe (quizá otro admin lo revisó)', 404)

  const info = await debtInfo(body.debtId)

  if (body.action === 'approve') {
    const error = await markDebtPaid(body.debtId)
    if (error) return err(error, 500)
    await deleteClaims([body.debtId])
    await logDebtAudit(staff, 'approve_claim', info, claim.proof_path ? 'con comprobante' : 'efectivo')
    return NextResponse.json({ ok: true })
  }

  if (body.action === 'reject') {
    const note = typeof body.note === 'string' ? body.note.trim().replace(/\s+/g, ' ').slice(0, 120) : ''
    if (claim.proof_path) await admin.storage.from(PROOF_BUCKET).remove([claim.proof_path])
    const { error } = await admin.from('payment_claims').update({ status: 'rejected', proof_path: null, note }).eq('id', claim.id)
    if (error) return err(error.message, 500)
    await logDebtAudit(staff, 'reject_claim', info, note ? `motivo: ${note}` : '')
    return NextResponse.json({ ok: true })
  }

  return err('Acción inválida')
}
