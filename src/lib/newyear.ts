import { todayDate } from '@/lib/date'

/**
 * Temporada de Año Nuevo: del 1 al 5 de enero, desde las 00:00 (hora de Ecuador). El 31 de diciembre sigue la Navidad;
 * a la medianoche entra este modo y reemplaza al navideño. Antes de esa fecha no se ve en producción;
 * para verlo antes, abre cualquier página con `?ny=1` (solo se prende en ese navegador; `?ny=0` lo apaga).
 */
export function inNewYearSeason(date = todayDate()): boolean {
  const md = date.slice(5) // MM-DD
  return md >= '01-01' && md <= '01-05'
}

/** El año que se celebra: en enero es el actual; en la vista previa (diciembre) es el que viene. */
export function newYearNumber(date = todayDate()): number {
  const year = Number(date.slice(0, 4))
  return date.slice(5) >= '12-01' ? year + 1 : year
}
