import { startOfToday } from './scheduler'

const DAY = 24 * 60 * 60 * 1000
const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

/** «Lunes, 7 de diciembre» */
export function longDate(now = Date.now()): string {
  const s = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).format(now)
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** Intervalo corto para los botones: «1 min», «8 min», «3 h», «1 día», «4 días», «2 meses». */
export function shortInterval(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60000))
  if (min < 60) return `${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `${h} h`
  const d = Math.round(ms / DAY)
  if (d < 31) return d === 1 ? '1 día' : `${d} días`
  const mo = Math.round(d / 30)
  if (mo < 12) return mo === 1 ? '1 mes' : `${mo} meses`
  const y = Math.round((d / 365) * 10) / 10
  return y === 1 ? '1 año' : `${String(y).replace('.', ',')} años`
}

function dayDiff(due: number, now: number): number {
  return Math.round((startOfDayOf(due) - startOfToday(now)) / DAY)
}

function startOfDayOf(t: number): number {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** Etiqueta de la lista de tarjetas: «Hoy», «Mañana», «En 3 días». */
export function dueLabel(due: number, now = Date.now()): string {
  const d = dayDiff(due, now)
  if (d <= 0) return 'Hoy'
  if (d === 1) return 'Mañana'
  if (d < 31) return `En ${d} días`
  const mo = Math.round(d / 30)
  if (mo < 12) return mo === 1 ? 'En 1 mes' : `En ${mo} meses`
  return 'En más de un año'
}

/** «mañana», «el jueves», «en 12 días» */
export function nextReviewPhrase(due: number, now = Date.now()): string {
  const d = dayDiff(due, now)
  if (d <= 0) return 'hoy'
  if (d === 1) return 'mañana'
  if (d < 7) return `el ${WEEKDAYS[new Date(due).getDay()]}`
  return `en ${d} días`
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

/** Minutos aproximados para repasar n tarjetas (unos 12 s cada una). */
export function estimateMinutes(n: number): number {
  return Math.max(1, Math.round((n * 12) / 60))
}

export function relativeDays(t: number, now = Date.now()): string {
  const d = -dayDiff(t, now)
  if (d <= 0) return 'hoy'
  if (d === 1) return 'ayer'
  return `hace ${d} días`
}

/** Normaliza un anverso para detectar duplicados. */
export function normalizeFront(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}
