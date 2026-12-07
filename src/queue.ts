import { State } from 'ts-fsrs'
import { db, type Card } from './db'
import { isDue, isNew, startOfToday } from './scheduler'

const DAY = 24 * 60 * 60 * 1000

/** Cuántas tarjetas nuevas se han empezado hoy (en todos los mazos). */
export async function newStartedToday(now = Date.now()): Promise<number> {
  const logs = await db.logs.where('review').aboveOrEqual(startOfToday(now)).toArray()
  return new Set(logs.filter((l) => l.state === State.New).map((l) => l.cardId)).size
}

export interface DeckCounts {
  due: number
  newCount: number
  /** Nuevas que entran hoy, respetando el límite diario. */
  newToday: number
  total: number
  learned: number
  nextDue: number | null
}

export function countDeck(cards: Card[], newAvailable: number, now = Date.now()): DeckCounts {
  let due = 0
  let newCount = 0
  let learned = 0
  let nextDue: number | null = null
  for (const c of cards) {
    if (isNew(c)) {
      newCount++
      continue
    }
    if (isDue(c, now)) due++
    else if (nextDue === null || c.due < nextDue) nextDue = c.due
    if (c.state === State.Review) learned++
  }
  return { due, newCount, newToday: Math.min(newCount, Math.max(0, newAvailable)), total: cards.length, learned, nextDue }
}

/** Reparte las nuevas entre los repasos para que no salgan todas juntas. */
export function interleave(reviews: Card[], fresh: Card[]): Card[] {
  if (!fresh.length) return reviews
  if (!reviews.length) return fresh
  const out: Card[] = []
  const step = (reviews.length + fresh.length) / fresh.length
  let r = 0
  let n = 0
  for (let i = 0; i < reviews.length + fresh.length; i++) {
    const wantNew = n < fresh.length && (r >= reviews.length || i + 1 >= Math.round(step * (n + 1)))
    if (wantNew) out.push(fresh[n++])
    else out.push(reviews[r++])
  }
  return out
}

/**
 * Cola de estudio: primero lo que vence, mezclado con las nuevas permitidas hoy.
 * `exclude` evita repetir en la misma tanda una tarjeta ya vista.
 */
export function buildQueue(cards: Card[], newAvailable: number, exclude: Set<string> = new Set(), now = Date.now()): Card[] {
  const reviews = cards.filter((c) => !exclude.has(c.id) && isDue(c, now)).sort((a, b) => a.due - b.due)
  const fresh = cards
    .filter((c) => !exclude.has(c.id) && isNew(c))
    .sort((a, b) => a.createdAt - b.createdAt)
    .slice(0, Math.max(0, newAvailable))
  return interleave(reviews, fresh)
}

/** Días seguidos estudiando, contando hoy o, si hoy aún no, hasta ayer. */
export function streakFromDays(days: Set<number>, now = Date.now()): number {
  let day = startOfToday(now)
  // Restar medio día y redondear evita errores con los cambios de hora.
  if (!days.has(day)) day = startOfDay(day - DAY / 2)
  let streak = 0
  while (days.has(day)) {
    streak++
    day = startOfDay(day - DAY / 2)
  }
  return streak
}

export async function getStreak(now = Date.now()): Promise<number> {
  const days = new Set<number>()
  await db.logs.orderBy('review').each((l) => {
    days.add(startOfDay(l.review))
  })
  return streakFromDays(days, now)
}

function startOfDay(t: number): number {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}
