import Dexie, { type EntityTable } from 'dexie'
import { State, type Card as FsrsCard } from 'ts-fsrs'

export type DeckType = 'vocab' | 'qa' | 'code'

export const DECK_TYPES: { id: DeckType; label: string; hint: string }[] = [
  { id: 'vocab', label: 'Vocabulario', hint: 'Palabra o expresión → traducción' },
  { id: 'qa', label: 'Pregunta y respuesta', hint: 'Conceptos, definiciones, temario' },
  { id: 'code', label: 'Programación', hint: 'Preguntas con bloques de código' },
]

export const DECK_COLORS = ['#5856D6', '#FF9500', '#34C759', '#FF3B30', '#30B0C7', '#AF52DE', '#FF2D55', '#1C1C1E']

/** Cómo se ordenan las tarjetas al estudiar: por el método, por orden de creación o al azar. */
export type StudyOrder = 'spaced' | 'weakest' | 'sequential' | 'random'

export const STUDY_ORDERS: { id: StudyOrder; label: string; hint: string }[] = [
  { id: 'spaced', label: 'Repetición espaciada', hint: 'Primero lo más urgente; las nuevas, mezcladas' },
  { id: 'weakest', label: 'Peor puntuación primero', hint: 'Las que más fallas, primero; las nuevas, al final' },
  { id: 'sequential', label: 'En orden', hint: 'En el orden en que creaste las tarjetas' },
  { id: 'random', label: 'Aleatorio', hint: 'Mezcladas al azar en cada tanda' },
]

/** Qué cara sale como pregunta al estudiar. */
export type CardSide = 'front' | 'back' | 'random'

export const CARD_SIDES: { id: CardSide; label: string; hint: string }[] = [
  { id: 'front', label: 'Anverso → reverso', hint: 'Ves el anverso y respondes con el reverso' },
  { id: 'back', label: 'Reverso → anverso', hint: 'Ves el reverso y respondes con el anverso' },
  { id: 'random', label: 'Aleatorio', hint: 'Cada vez, una de las dos caras al azar' },
]

export interface Deck {
  id: string
  name: string
  type: DeckType
  color: string
  createdAt: number
  /** Sin valor = repetición espaciada. */
  order?: StudyOrder
  /** En pausa: no entra en el repaso diario de «Hoy» (se puede estudiar desde el mazo). */
  paused?: boolean
  /** Sin valor = anverso → reverso. Las tarjetas test salen siempre con la pregunta. */
  side?: CardSide
  /** Carpeta en la que está; sin valor = en la pantalla de inicio. */
  folderId?: string
}

/** Carpeta para agrupar mazos. Puede estar dentro de otra (subcarpeta). */
export interface Folder {
  id: string
  name: string
  /** Carpeta que la contiene; sin valor = en la pantalla de inicio. */
  parentId?: string
  createdAt: number
}

/** Una tarjeta con su estado de repaso FSRS. Las fechas se guardan como milisegundos. */
export interface Card {
  id: string
  deckId: string
  front: string
  back: string
  createdAt: number
  due: number
  stability: number
  difficulty: number
  elapsed_days: number
  scheduled_days: number
  learning_steps: number
  reps: number
  lapses: number
  state: State
  last_review?: number
  /** Sin valor = tarjeta normal (anverso y reverso). */
  kind?: CardKind
  /** Tarjeta tipo test: las 4 opciones. En `back` se guarda el texto de la correcta. */
  options?: string[]
  /** Índice de la opción correcta en `options`. */
  correct?: number
  /** Tarjeta tipo test: explicación opcional que se muestra al responder. */
  explanation?: string
}

export type CardKind = 'basic' | 'test'

export function isTest(card: Pick<Card, 'kind' | 'options'>): boolean {
  return card.kind === 'test' && Array.isArray(card.options) && card.options.length > 0
}

export interface ReviewLog {
  id?: number
  cardId: string
  deckId: string
  rating: number
  /** Estado de la tarjeta antes del repaso (New = primera vez que se estudia). */
  state: State
  review: number
  scheduled_days: number
}

export interface Setting {
  key: string
  value: unknown
}

/** Conversación con Claude sobre una tarjeta (una por tarjeta). */
export interface ChatRecord {
  cardId: string
  deckId: string
  /** Mensajes tal como se envían a la API (las respuestas, con sus bloques originales). */
  history: unknown[]
  updatedAt: number
}

export const db = new Dexie('flashcards') as Dexie & {
  decks: EntityTable<Deck, 'id'>
  cards: EntityTable<Card, 'id'>
  logs: EntityTable<ReviewLog, 'id'>
  settings: EntityTable<Setting, 'key'>
  chats: EntityTable<ChatRecord, 'cardId'>
  folders: EntityTable<Folder, 'id'>
}

db.version(1).stores({
  decks: 'id, createdAt',
  cards: 'id, deckId, due, state, createdAt',
  logs: '++id, cardId, deckId, review',
  settings: 'key',
})

db.version(2).stores({
  chats: 'cardId, deckId',
})

db.version(3).stores({
  folders: 'id, parentId',
})

export function newId(): string {
  return crypto.randomUUID()
}

export function toFsrs(card: Card): FsrsCard {
  return {
    due: new Date(card.due),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsed_days: card.elapsed_days,
    scheduled_days: card.scheduled_days,
    learning_steps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    last_review: card.last_review ? new Date(card.last_review) : undefined,
  }
}

export function fromFsrs(f: FsrsCard): Pick<Card, 'due' | 'stability' | 'difficulty' | 'elapsed_days' | 'scheduled_days' | 'learning_steps' | 'reps' | 'lapses' | 'state' | 'last_review'> {
  return {
    due: f.due.getTime(),
    stability: f.stability,
    difficulty: f.difficulty,
    elapsed_days: f.elapsed_days,
    scheduled_days: f.scheduled_days,
    learning_steps: f.learning_steps,
    reps: f.reps,
    lapses: f.lapses,
    state: f.state,
    last_review: f.last_review ? f.last_review.getTime() : undefined,
  }
}
