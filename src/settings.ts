import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import type { StudyOrder } from './db'

export type Theme = 'auto' | 'light' | 'dark'

export const MODELS = [
  { id: 'claude-haiku-5-5', label: 'Haiku 5.5', hint: 'Rápido y muy barato' },
  { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5', hint: 'Equilibrado' },
  { id: 'claude-opus-5-5', label: 'Opus 5.5', hint: 'El más capaz, más caro' },
] as const

export type ModelId = (typeof MODELS)[number]['id']

export interface Settings {
  batchSize: number // 0 = todas
  newPerDay: number
  apiKey: string
  model: ModelId
  /** Modelo para «Generar con IA»; null = el mismo que en Ajustes. */
  genModel: ModelId | null
  theme: Theme
  lastBackupAt: number | null
  /** Orden antiguo, común a todos los mazos: solo se usa en mazos que aún no tienen el suyo. */
  order: StudyOrder
  /** Cuántos repasos recientes cuentan para la puntuación de cada tarjeta (0 = todos). */
  scoreWindow: number
}

export const DEFAULT_SETTINGS: Settings = {
  batchSize: 5,
  newPerDay: 20,
  apiKey: '',
  model: 'claude-haiku-5-5',
  genModel: null,
  theme: 'auto',
  lastBackupAt: null,
  order: 'spaced',
  scoreWindow: 10,
}

export async function getSettings(): Promise<Settings> {
  const rows = await db.settings.toArray()
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS }
  for (const r of rows) out[r.key] = r.value
  return out as unknown as Settings
}

export async function setSetting<K extends keyof Settings>(key: K, value: Settings[K]): Promise<void> {
  await db.settings.put({ key, value })
}

/** Ajustes en vivo; mientras cargan devuelve los valores por defecto. */
export function useSettings(): Settings {
  return useLiveQuery(getSettings, [], DEFAULT_SETTINGS)
}
