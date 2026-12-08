import { Rating } from 'ts-fsrs'
import type { ReviewLog } from './db'

export interface CardScore {
  /** Porcentaje de aciertos, de 0 a 100. */
  pct: number
  hits: number
  total: number
}

/**
 * Puntuación de cada tarjeta: porcentaje de aciertos en sus últimos `window` repasos (0 = todos).
 * «Otra vez» es un fallo; «Difícil», «Bien» y «Fácil» son aciertos, como en el propio método.
 */
export function scoreCards(logs: ReviewLog[], window: number): Map<string, CardScore> {
  const byCard = new Map<string, ReviewLog[]>()
  for (const l of logs) byCard.set(l.cardId, [...(byCard.get(l.cardId) ?? []), l])
  const out = new Map<string, CardScore>()
  for (const [cardId, list] of byCard) {
    const recent = [...list].sort((a, b) => b.review - a.review).slice(0, window > 0 ? window : undefined)
    const hits = recent.filter((l) => l.rating !== Rating.Again).length
    out.set(cardId, { pct: Math.round((hits / recent.length) * 100), hits, total: recent.length })
  }
  return out
}

export function scoreTone(pct: number): 'good' | 'mid' | 'bad' {
  return pct >= 80 ? 'good' : pct >= 50 ? 'mid' : 'bad'
}

export interface DeckScore {
  /** Media de las puntuaciones de las tarjetas ya estudiadas, de 0 a 100. */
  pct: number
  /** Cuántas tarjetas tienen puntuación. */
  cards: number
}

/** Puntuación del mazo: la media de sus tarjetas, para que todas pesen igual aunque unas se repasen más que otras. */
export function deckScore(scores: Map<string, CardScore>, cardIds: Iterable<string>): DeckScore | null {
  let sum = 0
  let n = 0
  for (const id of cardIds) {
    const s = scores.get(id)
    if (!s) continue
    sum += s.pct
    n++
  }
  return n ? { pct: Math.round(sum / n), cards: n } : null
}
