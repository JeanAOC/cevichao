// Fecha de hoy (YYYY-MM-DD) en zona horaria de Ecuador
export function todayDate(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil' }).format(new Date())
}

/** ¿Es una fecha real con forma YYYY-MM-DD? */
export function isValidDate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(s + 'T12:00:00Z')
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

/** La fecha pedida en ?fecha= si es válida y no es futura; si no, hoy. */
export function pickDate(raw: unknown, today = todayDate()): string {
  return isValidDate(raw) && raw <= today ? raw : today
}

/** «Martes, 24 de noviembre» (solo la primera letra en mayúscula). */
export function dayLabel(date: string): string {
  const raw = new Date(date + 'T12:00:00').toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long' })
  return raw.charAt(0).toUpperCase() + raw.slice(1)
}

/** «24 nov» para chips cortos. */
export function shortDay(date: string): string {
  return new Date(date + 'T12:00:00').toLocaleDateString('es-EC', { day: 'numeric', month: 'short' }).replace('.', '')
}

/** Suma (o resta) días a una fecha YYYY-MM-DD. */
export function addDays(date: string, n: number): string {
  const d = new Date(date + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
