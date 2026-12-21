import { createAdminClient } from '@/lib/supabase/admin'
import { getStaff } from '@/lib/auth'
import { DECLINED, EXCLUDED, isExcluded, parseAmount } from '@/lib/cumple'
import { sanitizeAccount } from '@/lib/payment'
import { deleteClaims } from '@/lib/claims'
import { debtInfo, logAudit, logDebtAudit } from '@/lib/audit'
import { ensureEveryoneInEvent, loadEventMenu, loadSodas, saveEventMenu, saveSodas, sodaKey } from '@/lib/cumple-server'
import { orderFromBody, PALMERAS_ID } from '@/lib/palmeras'
import { getSavedAccount, mergeSavedAccount, nextPayerAccount, type SavedAccount } from '@/lib/saved-account'
import { NextResponse } from 'next/server'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATE = /^\d{4}-\d{2}-\d{2}$/
const QR_FORMAT = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/
const MAX_QR = 400_000

const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status })
const MISSING = 'Falta crear las tablas de cumpleaños: ejecuta el SQL «cumpleanos» en Supabase.'
const dbError = (e: { code?: string; message: string }) =>
  e.code === '42P01' || e.code === 'PGRST205' ? err(MISSING, 500) : err(e.message, 500)

const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '')
const validDate = (v: unknown): v is string => typeof v === 'string' && DATE.test(v) && !Number.isNaN(Date.parse(v))

/**
 * Acciones del organizador sobre eventos de cumpleaños (solo organizadores y admins):
 *  createEvent, updateEvent, deleteEvent, setMenu, saveOrder, deleteOrder, setBirthday,
 *  setPayer, setPaid, markAllPaid, savePayment, linkAccount
 */
export async function POST(req: Request) {
  const staff = await getStaff()
  if (!staff) return err('Unauthorized', 401)
  const auth = { staff }

  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object') return err('Datos inválidos')

  const admin = createAdminClient()
  const ok = NextResponse.json({ ok: true })

  // Organizadores y admins hacen todo. Quien pagó la cuenta del evento solo puede marcar quién le pagó (setPaid / markAllPaid).
  if (!staff.canOrganize) {
    let eventId: string | null = null
    if (body.action === 'markAllPaid' && isUuid(body.eventId)) eventId = body.eventId
    if (body.action === 'setPaid' && isUuid(body.orderId)) {
      const { data: o } = await admin.from('event_orders').select('event_id').eq('id', body.orderId).maybeSingle()
      eventId = o?.event_id ?? null
    }
    let allowed = false
    if (eventId) {
      const { data: ev } = await admin.from('events').select('payer_order_id').eq('id', eventId).maybeSingle()
      if (ev?.payer_order_id) {
        const { data: po } = await admin.from('event_orders').select('user_id').eq('id', ev.payer_order_id).maybeSingle()
        allowed = !!po?.user_id && po.user_id === staff.userId
      }
    }
    if (!allowed) return err('Forbidden', 403)
  }

  switch (body.action) {
    case 'createEvent': {
      const name = text(body.name, 60)
      const iva = body.ivaRate === undefined ? 15 : parseAmount(body.ivaRate)
      if (!name) return err('Escribe el nombre del evento (por ejemplo «Cumple Andy»)')
      if (!validDate(body.eventDate)) return err('Elige la fecha')
      if (iva === null || iva > 100) return err('El IVA debe ser un porcentaje entre 0 y 100')
      const { data, error } = await admin.from('events')
        .insert({ name, event_date: body.eventDate, iva_rate: iva, created_by: auth.staff.userId })
        .select('id').single()
      if (error) return dbError(error)
      // Todos los del equipo quedan en el evento desde el inicio: aunque no pidan nada, pagan la parte del cumpleañero.
      await ensureEveryoneInEvent(data.id)
      return NextResponse.json({ ok: true, id: data.id })
    }

    // Une un invitado (sin cuenta) con la cuenta real de esa persona, para que no quede duplicada
    case 'linkAccount': {
      if (!isUuid(body.orderId) || !isUuid(body.userId)) return err('Datos inválidos')
      const { data: guest } = await admin.from('event_orders').select('id, event_id, user_id').eq('id', body.orderId).maybeSingle()
      if (!guest) return err('Esa persona no está en el evento', 404)
      if (guest.user_id) return err('Esa persona ya tiene cuenta vinculada')
      const { data: profile } = await admin.from('profiles').select('display_name').eq('id', body.userId).maybeSingle()
      if (!profile) return err('Esa cuenta no existe')

      // Si la cuenta ya tiene una fila automática vacía, se descarta; si ya tiene su propio pedido, no se mezcla
      const { data: existing } = await admin.from('event_orders')
        .select('id, attending, description, amount, extras_amount, paid, is_birthday')
        .eq('event_id', guest.event_id).eq('user_id', body.userId).maybeSingle()
      if (existing) {
        const empty = !existing.attending && !existing.description && !Number(existing.amount) && !Number(existing.extras_amount) && !existing.paid && !existing.is_birthday
        if (!empty) return err(`${profile.display_name} ya puso su propio pedido: quita el invitado repetido en lugar de unirlos`)
        const { error: delError } = await admin.from('event_orders').delete().eq('id', existing.id)
        if (delError) return dbError(delError)
      }
      const { error } = await admin.from('event_orders').update({ user_id: body.userId, name: profile.display_name }).eq('id', guest.id)
      if (error) return dbError(error)
      return ok
    }

    case 'updateEvent': {
      if (!isUuid(body.eventId)) return err('Evento inválido')
      const patch: Record<string, unknown> = {}
      if ('name' in body) {
        const name = text(body.name, 60)
        if (!name) return err('Escribe el nombre del evento')
        patch.name = name
      }
      if ('eventDate' in body) {
        if (!validDate(body.eventDate)) return err('Fecha inválida')
        patch.event_date = body.eventDate
      }
      if ('ivaRate' in body) {
        const iva = parseAmount(body.ivaRate)
        if (iva === null || iva > 100) return err('El IVA debe ser un porcentaje entre 0 y 100')
        patch.iva_rate = iva
      }
      if ('status' in body) {
        if (body.status !== 'open' && body.status !== 'closed') return err('Estado inválido')
        patch.status = body.status
      }
      if (Object.keys(patch).length === 0) return err('No hay nada que guardar')
      const { error } = await admin.from('events').update(patch).eq('id', body.eventId)
      if (error) return dbError(error)
      return ok
    }

    case 'deleteEvent': {
      if (!isUuid(body.eventId)) return err('Evento inválido')
      const { error } = await admin.from('events').delete().eq('id', body.eventId)
      if (error) return dbError(error)
      await admin.from('settings').delete().eq('key', sodaKey(body.eventId)) // sus gaseosas compartidas
      await saveEventMenu(body.eventId, null) // y su menú del restaurante
      return ok
    }

    // Pedir con el menú de un restaurante (hoy solo Las Palmeras). Sus precios ya incluyen IVA: al activarlo el IVA del evento pasa a 0.
    case 'setMenu': {
      if (!isUuid(body.eventId)) return err('Evento inválido')
      if (body.menu !== PALMERAS_ID && body.menu !== null) return err('Menú inválido')
      const saveError = await saveEventMenu(body.eventId, body.menu)
      if (saveError) return err(saveError, 500)
      if (body.menu) {
        const { error } = await admin.from('events').update({ iva_rate: 0 }).eq('id', body.eventId)
        if (error) return dbError(error)
      }
      return ok
    }

    // Gaseosa compartida: se paga entre quienes la toman (la lista la decide el organizador)
    case 'saveSoda': {
      if (!isUuid(body.eventId)) return err('Evento inválido')
      const s = body.soda && typeof body.soda === 'object' ? body.soda : {}
      const label = text(s.label, 40)
      const price = parseAmount(s.price)
      if (!label) return err('Escribe qué gaseosa es (por ejemplo «Coca-Cola 3 L»)')
      if (price === null || price <= 0) return err('Pon el precio de la gaseosa (por ejemplo 3.00)')
      const { data: orders, error } = await admin.from('event_orders').select('id').eq('event_id', body.eventId)
      if (error) return dbError(error)
      const valid = new Set((orders ?? []).map(o => o.id))
      const wanted: unknown[] = Array.isArray(s.drinkers) ? s.drinkers : []
      const drinkers: string[] = [...new Set(wanted.filter(isUuid))].filter(d => valid.has(d))
      const id = isUuid(s.id) ? s.id : crypto.randomUUID()
      const sodas = await loadSodas(body.eventId)
      const item = { id, label, price, drinkers }
      const next = sodas.some(x => x.id === id) ? sodas.map(x => (x.id === id ? item : x)) : [...sodas, item]
      if (next.length > 10) return err('Máximo 10 gaseosas por evento')
      const saveError = await saveSodas(body.eventId, next)
      if (saveError) return err(saveError, 500)
      return ok
    }

    case 'deleteSoda': {
      if (!isUuid(body.eventId) || !isUuid(body.sodaId)) return err('Datos inválidos')
      const sodas = await loadSodas(body.eventId)
      const saveError = await saveSodas(body.eventId, sodas.filter(x => x.id !== body.sodaId))
      if (saveError) return err(saveError, 500)
      return ok
    }

    // Crea el pedido de alguien (invitado sin cuenta o persona de la app) o edita uno existente
    case 'saveOrder': {
      if (!isUuid(body.eventId)) return err('Evento inválido')
      const attending = body.attending !== false
      if (!attending && body.excluded === true && !auth.staff.isAdmin) return err('Solo un admin puede dejar a alguien fuera del evento', 403)
      let amount = attending ? parseAmount(body.amount) : 0
      let extras = attending ? parseAmount(body.extrasAmount) : 0
      let description = attending ? text(body.description, 200) : body.excluded === true ? EXCLUDED : DECLINED
      // Evento con menú del restaurante: si viene con platos elegidos, el pedido y el precio salen del menú
      if (attending && body.selection !== undefined && await loadEventMenu(body.eventId)) {
        const order = orderFromBody(body.selection, body.note)
        if ('error' in order) return err(order.error)
        description = order.description
        amount = order.amount
        extras = order.extras
      }
      if (amount === null || extras === null) return err('Los montos deben ser números (por ejemplo 5.17)')
      const fields = { attending, description, amount, extras_amount: extras }

      const nowExcluded = !attending && body.excluded === true
      const logExclusion = async (action: 'set_excluded' | 'unset_excluded', who: { userId: string | null; name: string }) => {
        const { data: ev } = await admin.from('events').select('name, event_date').eq('id', body.eventId).maybeSingle()
        await logAudit({
          actor: auth.staff, action, module: 'cumple', targetUserId: who.userId, targetName: who.name,
          detail: `Cumpleaños · ${ev?.name ?? 'evento'}`,
          meta: { event: ev?.name ?? null, date: ev?.event_date ?? null },
        })
      }

      if (isUuid(body.orderId)) {
        const { data: prev } = await admin.from('event_orders').select('name, user_id, attending, description')
          .eq('id', body.orderId).eq('event_id', body.eventId).maybeSingle()
        const { error } = await admin.from('event_orders').update(fields).eq('id', body.orderId).eq('event_id', body.eventId)
        if (error) return dbError(error)
        if (prev) {
          const wasExcluded = isExcluded(prev)
          if (nowExcluded && !wasExcluded) await logExclusion('set_excluded', { userId: prev.user_id, name: prev.name })
          if (!nowExcluded && wasExcluded) await logExclusion('unset_excluded', { userId: prev.user_id, name: prev.name })
        }
        return ok
      }

      // Nuevo: o es una persona de la app (userId) o un invitado sin cuenta (name)
      let name = text(body.name, 60)
      let userId: string | null = null
      if (isUuid(body.userId)) {
        const { data: profile } = await admin.from('profiles').select('display_name').eq('id', body.userId).maybeSingle()
        if (!profile) return err('Esa persona no existe')
        userId = body.userId
        name = profile.display_name
      }
      if (!name) return err('Escribe el nombre de la persona')
      const { error } = await admin.from('event_orders').insert({ ...fields, event_id: body.eventId, user_id: userId, name })
      if (error) {
        return error.code === '23505' ? err('Esa persona ya está en el evento') : dbError(error)
      }
      if (nowExcluded) await logExclusion('set_excluded', { userId, name })
      return ok
    }

    case 'deleteOrder': {
      if (!isUuid(body.orderId)) return err('Pedido inválido')
      const info = await debtInfo(`e:${body.orderId}`) // antes de borrar, para saber de quién era
      const { error } = await admin.from('event_orders').delete().eq('id', body.orderId)
      if (error) return dbError(error)
      await deleteClaims([`e:${body.orderId}`])
      await logDebtAudit(auth.staff, 'delete_order', info)
      return ok
    }

    case 'setBirthday': {
      if (!isUuid(body.orderId)) return err('Pedido inválido')
      const { error } = await admin.from('event_orders').update({ is_birthday: body.isBirthday === true }).eq('id', body.orderId)
      if (error) return dbError(error)
      return ok
    }

    // Quién pagó la cuenta en el local. Su pedido cuenta como pagado.
    case 'setPayer': {
      if (!isUuid(body.eventId)) return err('Evento inválido')
      if (body.orderId !== null && !isUuid(body.orderId)) return err('Pedido inválido')
      const { data: ev } = await admin.from('events').select('payer_order_id, payment_info, payment_qr').eq('id', body.eventId).maybeSingle()
      const { error } = await admin.from('events').update({ payer_order_id: body.orderId }).eq('id', body.eventId)
      if (error) return dbError(error)
      {
        const payerInfo = body.orderId ? await debtInfo(`e:${body.orderId}`) : null
        const { data: evName } = await admin.from('events').select('name').eq('id', body.eventId).maybeSingle()
        await logAudit({
          actor: auth.staff, action: 'set_payer', module: 'cumple', targetUserId: payerInfo?.userId, targetName: payerInfo?.name,
          detail: body.orderId ? `Pagó la cuenta · ${evName?.name ?? 'evento'}` : `Quitó quién pagó · ${evName?.name ?? 'evento'}`,
        })
      }

      // La cuenta de cobro es de quien paga: si esa persona ya tiene una guardada, se pone sola
      if (body.orderId && ev) {
        const { data: orders } = await admin.from('event_orders').select('id, user_id').in('id', [body.orderId, ev.payer_order_id ?? body.orderId])
        const userOf = (id: string | null) => orders?.find(o => o.id === id)?.user_id ?? null
        const newUser = userOf(body.orderId)
        if (newUser) {
          const next = nextPayerAccount({ info: ev.payment_info ?? '', qr: ev.payment_qr ?? '' }, userOf(ev.payer_order_id), newUser, await getSavedAccount(newUser))
          if (next) await admin.from('events').update({ payment_info: next.info, payment_qr: next.qr }).eq('id', body.eventId)
        }
      }
      return ok
    }

    case 'setPaid': {
      if (!isUuid(body.orderId)) return err('Pedido inválido')
      const paid = body.paid === true
      const info = await debtInfo(`e:${body.orderId}`)
      const { error } = await admin.from('event_orders')
        .update({ paid, paid_at: paid ? new Date().toISOString() : null }).eq('id', body.orderId)
      if (error) return dbError(error)
      if (paid) await deleteClaims([`e:${body.orderId}`]) // ya pagado: el comprobante (si había) se borra
      await logDebtAudit(auth.staff, paid ? 'mark_paid' : 'unmark_paid', info)
      return ok
    }

    case 'markAllPaid': {
      if (!isUuid(body.eventId)) return err('Evento inválido')
      const { data: done, error } = await admin.from('event_orders')
        .update({ paid: true, paid_at: new Date().toISOString() })
        .eq('event_id', body.eventId).eq('is_birthday', false).eq('paid', false)
        .select('id, name')
      if (error) return dbError(error)
      await deleteClaims((done ?? []).map(o => `e:${o.id}`))
      if ((done ?? []).length > 0) {
        const { data: ev } = await admin.from('events').select('name, event_date').eq('id', body.eventId).maybeSingle()
        await logAudit({
          actor: auth.staff, action: 'mark_all_paid', module: 'cumple',
          detail: `${done!.length} persona${done!.length !== 1 ? 's' : ''} · ${ev?.name ?? 'evento'}`,
          meta: {
            event: ev?.name ?? null, date: ev?.event_date ?? null,
            people: done!.map(o => ({ name: o.name as string })),
          },
        })
      }
      return ok
    }

    // Datos de cobro del pagador: cuenta y/o QR (mismas reglas que en Pagos de Cevichao)
    case 'savePayment': {
      if (!isUuid(body.eventId)) return err('Evento inválido')
      const patch: Record<string, string> = {}
      if ('account' in body) {
        if (body.account === null) patch.payment_info = '' // borrar la cuenta
        else {
          const result = sanitizeAccount(body.account)
          if ('error' in result) return err(result.error)
          patch.payment_info = JSON.stringify(result.account)
        }
      }
      if ('qr' in body) {
        if (body.qr === null) patch.payment_qr = ''
        else if (typeof body.qr === 'string' && body.qr.length <= MAX_QR && QR_FORMAT.test(body.qr)) patch.payment_qr = body.qr
        else return err('El QR debe ser una imagen PNG, JPG o WEBP pequeña')
      }
      if (Object.keys(patch).length === 0) return err('No hay nada que guardar')
      const { error } = await admin.from('events').update(patch).eq('id', body.eventId)
      if (error) return dbError(error)

      // También se guarda en la cuenta de quien pagó (si tiene cuenta en la app), para que no la escriba otra vez
      const { data: ev } = await admin.from('events').select('payer_order_id').eq('id', body.eventId).maybeSingle()
      if (ev?.payer_order_id) {
        const { data: payerRow } = await admin.from('event_orders').select('user_id').eq('id', ev.payer_order_id).maybeSingle()
        if (payerRow?.user_id) {
          const saved: Partial<SavedAccount> = {}
          if ('payment_info' in patch) saved.info = patch.payment_info
          if ('payment_qr' in patch) saved.qr = patch.payment_qr
          await mergeSavedAccount(payerRow.user_id, saved)
        }
      }
      return ok
    }

    default:
      return err('Acción inválida')
  }
}
