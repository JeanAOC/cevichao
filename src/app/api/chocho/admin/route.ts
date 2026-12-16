import { getStaff } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { pickDate, shortDay, todayDate } from '@/lib/date'
import { money } from '@/lib/menu'
import { deleteClaims } from '@/lib/claims'
import { debtInfo, logAudit, logDebtAudit, nameMapOf, nameOfUser } from '@/lib/audit'
import { CHOCHO_KEYS } from '@/lib/chocho'
import { sanitizeAccount } from '@/lib/payment'
import { getSavedAccount, mergeSavedAccount, nextPayerAccount, type SavedAccount } from '@/lib/saved-account'
import { NextResponse } from 'next/server'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const QR_FORMAT = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/
const MAX_QR = 400_000

const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status })
const MISSING = 'Falta crear las tablas de Cevichocho: ejecuta el SQL «cevichocho» en Supabase.'
const dbError = (e: { code?: string; message: string }) =>
  e.code === '42P01' || e.code === 'PGRST205' ? err(MISSING, 500) : err(e.message, 500)
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)

/** Precio válido (0 a 999.99) con hasta 2 decimales, o null. */
function parsePrice(v: unknown): number | null {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : Number(v)
  if (!Number.isFinite(n) || n < 0 || n > 999.99) return null
  return Math.round((n + Number.EPSILON) * 100) / 100
}

/**
 * Acciones de Cevichocho para cobradores y admins:
 *  cobrador/admin: setPaid, markAllPaid, setLock, setPayer, savePayment, deleteOrder
 *  solo admin:     saveItem, addItem
 */
export async function POST(req: Request) {
  const staff = await getStaff()
  if (!staff) return err('Unauthorized', 401)

  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object') return err('Datos inválidos')

  const admin = createAdminClient()
  const ok = NextResponse.json({ ok: true })
  const today = todayDate()

  // Cobradores y admins hacen todo; quien es el pagador de hoy solo puede poner su cuenta (savePayment)
  const { data: payer } = await admin.from('settings').select('value').eq('key', CHOCHO_KEYS.payer).maybeSingle()
  const [prevDate, prevId] = String(payer?.value ?? '').split('|')
  const payerToday = prevDate === today && prevId ? prevId : null
  // Además, el pagador de hoy puede marcar quién le pagó (setPaid / markAllPaid, solo pedidos de hoy)
  const isPayer = payerToday === staff.userId
  const payerActions = ['savePayment', 'setPaid', 'markAllPaid']
  if (!staff.canCollect && !(isPayer && payerActions.includes(body.action))) return err('Forbidden', 403)
  const asPayer = !staff.canCollect

  switch (body.action) {
    case 'setPaid': {
      if (!isUuid(body.orderId)) return err('Pedido inválido')
      if (asPayer) {
        const { data: o } = await admin.from('chocho_orders').select('order_date').eq('id', body.orderId).maybeSingle()
        if (!o || o.order_date !== today) return err('Forbidden', 403)
      }
      const paid = body.paid === true
      const info = await debtInfo(`h:${body.orderId}`)
      const { error } = await admin.from('chocho_orders')
        .update({ paid, paid_at: paid ? new Date().toISOString() : null }).eq('id', body.orderId)
      if (error) return dbError(error)
      if (paid) await deleteClaims([`h:${body.orderId}`]) // ya pagado: el comprobante (si había) se borra
      await logDebtAudit(staff, paid ? 'mark_paid' : 'unmark_paid', info)
      return ok
    }

    case 'markAllPaid': {
      const day = asPayer ? today : pickDate(body.date, today)
      const { data: done, error } = await admin.from('chocho_orders')
        .update({ paid: true, paid_at: new Date().toISOString() }).eq('order_date', day).eq('paid', false)
        .select('id, total, user_id')
      if (error) return dbError(error)
      await deleteClaims((done ?? []).map(o => `h:${o.id}`))
      if ((done ?? []).length > 0) {
        const total = (done ?? []).reduce((n, o) => n + Number(o.total), 0)
        const names = await nameMapOf(done!.map(o => o.user_id))
        await logAudit({
          actor: staff, action: 'mark_all_paid', module: 'cevichocho', amount: total,
          detail: `${done!.length} pedido${done!.length !== 1 ? 's' : ''} del ${shortDay(day)} · ${money(total)}`,
          meta: {
            date: day,
            people: done!.map(o => ({ name: names.get(o.user_id) ?? 'Usuario', amount: Number(o.total) })),
          },
        })
      }
      return ok
    }

    case 'deleteOrder': {
      if (!isUuid(body.orderId)) return err('Pedido inválido')
      const info = await debtInfo(`h:${body.orderId}`) // antes de borrar, para saber de quién era
      const { error } = await admin.from('chocho_orders').delete().eq('id', body.orderId)
      if (error) return dbError(error)
      await deleteClaims([`h:${body.orderId}`])
      await logDebtAudit(staff, 'delete_order', info)
      return ok
    }

    case 'setLock': {
      const { error } = await admin.from('settings').upsert({ key: CHOCHO_KEYS.locked, value: body.locked === true ? 'true' : 'false' })
      if (error) return err(error.message, 500)
      return ok
    }

    // Quién pagó en el local hoy: su pedido queda como pagado
    case 'setPayer': {
      if (body.userId !== null && !isUuid(body.userId)) return err('Persona inválida')
      const { error } = await admin.from('settings').upsert([
        { key: CHOCHO_KEYS.payer, value: body.userId ? `${today}|${body.userId}` : '' },
        // Historial: quién pagó cada día (lo usa Morosos para decir a quién se le debe)
        { key: `chocho_payer_day:${today}`, value: body.userId ?? '' },
      ])
      if (error) return err(error.message, 500)
      await logAudit({
        actor: staff, action: 'set_payer', module: 'cevichocho', targetUserId: body.userId, targetName: await nameOfUser(body.userId),
        detail: body.userId ? `Pagador del ${shortDay(today)}` : `Quitó el pagador del ${shortDay(today)}`,
      })
      if (body.userId) {
        const { error: payError } = await admin.from('chocho_orders')
          .update({ paid: true, paid_at: new Date().toISOString() }).eq('user_id', body.userId).eq('order_date', today)
        if (payError) return dbError(payError)

        // La cuenta de cobro es de quien paga: se pone la guardada de esta persona (o queda vacía si cambió de pagador y no tiene)
        const { data: cur } = await admin.from('settings').select('key, value').in('key', [CHOCHO_KEYS.info, CHOCHO_KEYS.qr])
        const c = Object.fromEntries((cur ?? []).map(r => [r.key, String(r.value ?? '')]))
        const next = nextPayerAccount({ info: c[CHOCHO_KEYS.info] ?? '', qr: c[CHOCHO_KEYS.qr] ?? '' }, prevId, body.userId, await getSavedAccount(body.userId))
        if (next) await admin.from('settings').upsert([{ key: CHOCHO_KEYS.info, value: next.info }, { key: CHOCHO_KEYS.qr, value: next.qr }])
      }
      return ok
    }

    case 'savePayment': {
      const rows: { key: string; value: string }[] = []
      if ('account' in body) {
        if (body.account === null) rows.push({ key: CHOCHO_KEYS.info, value: '' }) // borrar la cuenta
        else {
          const result = sanitizeAccount(body.account)
          if ('error' in result) return err(result.error)
          rows.push({ key: CHOCHO_KEYS.info, value: JSON.stringify(result.account) })
        }
      }
      if ('qr' in body) {
        if (body.qr === null) rows.push({ key: CHOCHO_KEYS.qr, value: '' })
        else if (typeof body.qr === 'string' && body.qr.length <= MAX_QR && QR_FORMAT.test(body.qr)) rows.push({ key: CHOCHO_KEYS.qr, value: body.qr })
        else return err('El QR debe ser una imagen PNG, JPG o WEBP pequeña')
      }
      if (rows.length === 0) return err('No hay nada que guardar')
      const { error } = await admin.from('settings').upsert(rows)
      if (error) return err(error.message, 500)
      // También se guarda en la cuenta de quien paga hoy, para que no la escriba de nuevo la próxima vez
      if (payerToday) {
        const patch: Partial<SavedAccount> = {}
        for (const r of rows) patch[r.key === CHOCHO_KEYS.info ? 'info' : 'qr'] = r.value
        await mergeSavedAccount(payerToday, patch)
      }
      return ok
    }

    // ── Menú: solo admins ──
    case 'saveItem': {
      if (!staff.isAdmin) return err('Forbidden', 403)
      if (!isUuid(body.id)) return err('Plato inválido')
      const patch: Record<string, unknown> = {}
      if ('label' in body) {
        const label = typeof body.label === 'string' ? body.label.trim().replace(/\s+/g, ' ').slice(0, 80) : ''
        if (!label) return err('Escribe el nombre del plato')
        patch.label = label
      }
      if ('price' in body) {
        const price = parsePrice(body.price)
        if (price === null) return err('El precio debe ser un número (por ejemplo 3.50)')
        patch.price = price
      }
      if ('active' in body) patch.active = body.active === true
      if (Object.keys(patch).length === 0) return err('No hay nada que guardar')
      const { error } = await admin.from('chocho_menu').update(patch).eq('id', body.id)
      if (error) return dbError(error)
      return ok
    }

    case 'addItem': {
      if (!staff.isAdmin) return err('Forbidden', 403)
      const label = typeof body.label === 'string' ? body.label.trim().replace(/\s+/g, ' ').slice(0, 80) : ''
      const price = parsePrice(body.price)
      if (!label) return err('Escribe el nombre del plato')
      if (price === null) return err('El precio debe ser un número (por ejemplo 3.50)')
      const key = label.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'plato'
      const { data: last } = await admin.from('chocho_menu').select('sort').order('sort', { ascending: false }).limit(1).maybeSingle()
      const { error } = await admin.from('chocho_menu')
        .insert({ key: `${key}_${Date.now().toString(36)}`, label, price, active: true, sort: (last?.sort ?? 0) + 1 })
      if (error) return dbError(error)
      return ok
    }

    default:
      return err('Acción inválida')
  }
}
