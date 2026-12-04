/** Para comparar nombres: sin mayúsculas, sin tildes y con los espacios normalizados («Raúl  Vaca» = «raul vaca»). */
export function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export const sameName = (a: string, b: string) => normalizeName(a) === normalizeName(b)
