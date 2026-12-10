/** Tarjeta tipo test tal como la devuelve Claude, antes de revisarla. */
export interface RawTestCard {
  question: string
  options: string[]
  correct: number
  explanation: string
}

export interface TestProposal {
  front: string
  /** Texto de la opción correcta (es lo que se guarda como reverso). */
  back: string
  options: string[]
  correct: number
  explanation: string
}

/**
 * Valida una pregunta de test y desordena sus respuestas (los modelos tienden a poner
 * la correcta siempre en la misma posición). Devuelve null si no es válida.
 */
export function normalizeTestCard(c: RawTestCard, random = Math.random): TestProposal | null {
  const question = c.question?.trim()
  const options = (c.options ?? []).map((o) => String(o).trim())
  if (!question || options.length !== 4 || options.some((o) => !o)) return null
  if (!Number.isInteger(c.correct) || c.correct < 0 || c.correct > 3) return null
  if (new Set(options.map((o) => o.toLowerCase())).size !== 4) return null
  const order = [0, 1, 2, 3]
  for (let i = 3; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  const shuffled = order.map((i) => options[i])
  const correct = order.indexOf(c.correct)
  return { front: question, back: shuffled[correct], options: shuffled, correct, explanation: c.explanation?.trim() ?? '' }
}
