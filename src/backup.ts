import { db, DECK_COLORS, newId, type Card, type ChatRecord, type Deck, type Folder, type ReviewLog } from './db'
import { makeCard } from './scheduler'
import { setSetting } from './settings'

interface Backup {
  app: 'flashcards'
  version: 1
  exportedAt: number
  decks: Deck[]
  cards: Card[]
  logs: ReviewLog[]
  /** Desde la versión con chat; las copias anteriores no lo traen. */
  chats?: ChatRecord[]
  /** Desde la versión con carpetas. */
  folders?: Folder[]
}

/** Exporta todo (menos la clave de la API) y lo comparte o descarga como archivo. */
export async function exportBackup(): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const data: Backup = {
    app: 'flashcards',
    version: 1,
    exportedAt: Date.now(),
    decks: await db.decks.toArray(),
    cards: await db.cards.toArray(),
    logs: await db.logs.toArray(),
    chats: await db.chats.toArray(),
    folders: await db.folders.toArray(),
  }
  const date = new Date().toISOString().slice(0, 10)
  const file = new File([JSON.stringify(data)], `flashcards-${date}.json`, { type: 'application/json' })
  const result = await shareOrDownload(file)
  if (result !== 'cancelled') await setSetting('lastBackupAt', Date.now())
  return result
}

async function shareOrDownload(file: File): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: file.name })
      return 'shared'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return 'downloaded'
}

/** Importa una copia (.json) o una lista de tarjetas (.csv/.tsv/.txt). Devuelve un mensaje para el usuario. */
export async function importFile(file: File): Promise<string> {
  const text = await file.text()
  if (/\.json$/i.test(file.name) || text.trimStart().startsWith('{')) return importBackup(text)
  const rows = parseDelimited(text)
  if (!rows.length) throw new Error('El archivo no tiene tarjetas. Usa una línea por tarjeta: pregunta y respuesta separadas por coma, punto y coma o tabulador.')
  const name = file.name.replace(/\.[^.]+$/, '') || 'Importado'
  const count = await db.decks.count()
  const deck: Deck = { id: newId(), name, type: 'qa', color: DECK_COLORS[count % DECK_COLORS.length], createdAt: Date.now() }
  const now = Date.now()
  const cards = rows.map(([front, back], i) => makeCard(deck.id, front, back, now + i))
  await db.transaction('rw', db.decks, db.cards, async () => {
    await db.decks.add(deck)
    await db.cards.bulkAdd(cards)
  })
  return `Mazo «${name}» creado con ${cards.length} ${cards.length === 1 ? 'tarjeta' : 'tarjetas'}`
}

async function importBackup(text: string): Promise<string> {
  let data: Backup
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('El archivo no es una copia válida')
  }
  if (data.app !== 'flashcards' || !Array.isArray(data.decks) || !Array.isArray(data.cards)) throw new Error('El archivo no es una copia de esta app')
  await db.transaction('rw', [db.decks, db.cards, db.logs, db.chats, db.folders], async () => {
    if (Array.isArray(data.chats)) await db.chats.bulkPut(data.chats)
    if (Array.isArray(data.folders)) await db.folders.bulkPut(data.folders)
    await db.decks.bulkPut(data.decks)
    await db.cards.bulkPut(data.cards)
    if (Array.isArray(data.logs) && data.logs.length) {
      // Evita duplicar el historial si la copia ya se había importado.
      const existing = new Set((await db.logs.toArray()).map((l) => `${l.cardId}|${l.review}`))
      const fresh = data.logs.filter((l) => !existing.has(`${l.cardId}|${l.review}`)).map(({ id: _id, ...l }) => l)
      await db.logs.bulkAdd(fresh)
    }
  })
  return `Copia importada: ${data.decks.length} ${data.decks.length === 1 ? 'mazo' : 'mazos'} y ${data.cards.length} tarjetas`
}

/** Lee líneas «pregunta;respuesta» con coma, punto y coma o tabulador, y comillas al estilo CSV. */
export function parseDelimited(text: string): [string, string][] {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim())
  if (!lines.length) return []
  const sample = lines.slice(0, 10).join('\n')
  const sep = sample.includes('\t') ? '\t' : sample.split(';').length > sample.split(',').length ? ';' : ','
  const out: [string, string][] = []
  for (const line of lines) {
    const cells = splitLine(line, sep)
    if (cells.length < 2) continue
    const [front, ...rest] = cells
    const back = rest.join(sep === '\t' ? ' ' : `${sep} `).trim()
    if (front.trim() && back) out.push([front.trim(), back])
  }
  return out
}

function splitLine(line: string, sep: string): string[] {
  const cells: string[] = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"'
        i++
      } else if (ch === '"') quoted = false
      else cur += ch
    } else if (ch === '"' && cur.trim() === '') {
      quoted = true
      cur = ''
    } else if (ch === sep) {
      cells.push(cur)
      cur = ''
    } else cur += ch
  }
  cells.push(cur)
  return cells
}

export async function deleteAllData(): Promise<void> {
  await db.transaction('rw', [db.decks, db.cards, db.logs, db.settings, db.chats, db.folders], async () => {
    await Promise.all([db.decks.clear(), db.cards.clear(), db.logs.clear(), db.settings.clear(), db.chats.clear(), db.folders.clear()])
  })
}
