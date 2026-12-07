/* Teléfonos: Honduras (+504) por defecto, acepta internacionales. */

export const DEFAULT_CC = '504'

/**
 * Convierte lo que escribió la persona a solo dígitos con código de país.
 * - "9999-8888" → 50499998888
 * - "+52 55 1234 5678" o "0052..." → 525512345678
 * - "504 9999 8888" → 50499998888
 */
export function normalizePhone(input: string): string {
  const t = input.trim()
  const intl = t.startsWith('+') || t.startsWith('00')
  let d = t.replace(/\D/g, '')
  if (t.startsWith('00')) d = d.slice(2)
  if (intl) return d
  if (d.length === 8) return DEFAULT_CC + d
  return d
}

export function phoneProblem(digits: string): string | null {
  if (!digits) return 'Escribí el número de WhatsApp.'
  if (digits.length < 8) return 'El número es muy corto.'
  if (digits.length > 15) return 'El número es muy largo.'
  if (digits.startsWith(DEFAULT_CC) && digits.length !== 11)
    return 'Los números de Honduras tienen 8 dígitos después del +504.'
  return null
}

export function formatPhone(digits: string): string {
  if (digits.startsWith(DEFAULT_CC) && digits.length === 11)
    return `+504 ${digits.slice(3, 7)}-${digits.slice(7)}`
  return `+${digits}`
}

export function waLink(digits: string, message: string): string {
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
}

/* Lista natural en español: "A", "A y B", "A, B y C" */
export function listJoin(names: string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return names.slice(0, -1).join(', ') + ' y ' + names[names.length - 1]
}

export function buildMessage(template: string, itemNames: string[]): string {
  const list = listJoin(itemNames) || '[artículo]'
  return template.includes('{articulos}') ? template.replace('{articulos}', list) : template
}

/* Fechas: guardamos AAAA-MM-DD en hora local */

export function todayISO(): string {
  return toISO(new Date())
}
export function toISO(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  return toISO(new Date(y, m - 1, d + n))
}
export function daysFromToday(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number)
  const [ty, tm, td] = todayISO().split('-').map(Number)
  return Math.round((new Date(y, m - 1, d).getTime() - new Date(ty, tm - 1, td).getTime()) / 86400000)
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
export function shortDate(iso: string): string {
  const [, m, d] = iso.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]}`
}
export function relDay(iso: string): string {
  const n = daysFromToday(iso)
  if (n === 0) return 'Hoy'
  if (n === 1) return 'Mañana'
  if (n === -1) return 'Ayer'
  if (n < 0) return `Hace ${-n} días`
  if (n < 7) return `En ${n} días`
  return shortDate(iso)
}

export function lempiras(n: number | null): string {
  if (n === null) return 'Sin precio'
  return 'L ' + n.toLocaleString('es-HN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
}

/** Búsqueda sin tildes ni mayúsculas */
export function norm(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

export function unitsLabel(n: number): string {
  return n === 1 ? '1 disponible' : `${n} disponibles`
}
