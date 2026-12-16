import { createAdminClient } from '@/lib/supabase/admin'
import { todayDate } from '@/lib/date'
import { CHOCHO_KEYS } from '@/lib/chocho'

/**
 * El pagador de HOY (la persona a quien le pagan los demás) puede marcar quién ya le pagó, y nada más.
 * Solo vale para el día de hoy: el pagador se guarda como `YYYY-MM-DD|userId` y mañana ya no cuenta.
 */
export type PayerModule = 'cevichao' | 'cevichocho'

const KEY: Record<PayerModule, string> = { cevichao: 'payer', cevichocho: CHOCHO_KEYS.payer }

/** Id del pagador de hoy en ese módulo, o null si todavía no se eligió. */
export async function payerTodayId(mod: PayerModule): Promise<string | null> {
  const { data } = await createAdminClient().from('settings').select('value').eq('key', KEY[mod]).maybeSingle()
  const [date, id] = String(data?.value ?? '').split('|')
  return date === todayDate() && id ? id : null
}

/** ¿Este usuario es hoy el pagador de ese módulo? */
export async function isPayerToday(mod: PayerModule, userId: string): Promise<boolean> {
  return (await payerTodayId(mod)) === userId
}
