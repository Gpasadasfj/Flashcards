import { createEmptyCard, fsrs, generatorParameters, Rating, State, type Grade } from 'ts-fsrs'
import { db, fromFsrs, newId, toFsrs, type Card, type ReviewLog } from './db'

const scheduler = fsrs(generatorParameters({ enable_fuzz: true }))

export const GRADES: { grade: Grade; label: string; tone: 'again' | 'hard' | 'good' | 'easy' }[] = [
  { grade: Rating.Again, label: 'Otra vez', tone: 'again' },
  { grade: Rating.Hard, label: 'Difícil', tone: 'hard' },
  { grade: Rating.Good, label: 'Bien', tone: 'good' },
  { grade: Rating.Easy, label: 'Fácil', tone: 'easy' },
]

/** Las tarjetas en aprendizaje que vencen en este margen se consideran ya pendientes. */
export const LEARN_AHEAD_MS = 20 * 60 * 1000

export function makeCard(deckId: string, front: string, back: string, now = Date.now()): Card {
  return {
    id: newId(),
    deckId,
    front,
    back,
    createdAt: now,
    ...fromFsrs(createEmptyCard(new Date(now))),
  }
}

/** Fecha del próximo repaso para cada valoración, sin guardar nada. */
export function previewDue(card: Card, now = Date.now()): Record<Grade, number> {
  const out = {} as Record<Grade, number>
  for (const { grade } of GRADES) {
    out[grade] = scheduler.next(toFsrs(card), new Date(now), grade).card.due.getTime()
  }
  return out
}

/** Aplica una valoración: actualiza la tarjeta y guarda el registro del repaso. */
export async function reviewCard(card: Card, grade: Grade, now = Date.now()): Promise<Card> {
  const result = scheduler.next(toFsrs(card), new Date(now), grade)
  const updated: Card = { ...card, ...fromFsrs(result.card) }
  const log: ReviewLog = {
    cardId: card.id,
    deckId: card.deckId,
    rating: grade,
    state: card.state,
    review: now,
    scheduled_days: result.log.scheduled_days,
  }
  await db.transaction('rw', db.cards, db.logs, async () => {
    await db.cards.put(updated)
    await db.logs.add(log)
  })
  return updated
}

export function isNew(card: Card): boolean {
  return card.state === State.New
}

export function isDue(card: Card, now = Date.now()): boolean {
  if (card.state === State.New) return false
  const learning = card.state === State.Learning || card.state === State.Relearning
  // En aprendizaje cuentan los minutos; en repaso, cualquier hora de hoy.
  return learning ? card.due <= now + LEARN_AHEAD_MS : card.due <= endOfToday(now)
}

export function startOfToday(now = Date.now()): number {
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export function endOfToday(now = Date.now()): number {
  return startOfToday(now) + 24 * 60 * 60 * 1000 - 1
}
