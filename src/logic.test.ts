import { beforeEach, describe, expect, it } from 'vitest'
import { Rating, State } from 'ts-fsrs'
import { db } from './db'
import { buildQueue, countDeck, interleave, newStartedToday, streakFromDays } from './queue'
import { isDue, makeCard, previewDue, reviewCard, startOfToday } from './scheduler'
import { dueLabel, shortInterval } from './format'
import { importFile } from './backup'

const NOW = new Date('2026-12-07T10:00:00').getTime()
const DAY = 86_400_000

beforeEach(async () => {
  await db.delete()
  await db.open()
})

describe('scheduler', () => {
  it('una tarjeta nueva no está pendiente hasta estudiarla', () => {
    const c = makeCard('d', 'a', 'b', NOW)
    expect(c.state).toBe(State.New)
    expect(isDue(c, NOW)).toBe(false)
  })

  it('los intervalos crecen de «Otra vez» a «Fácil»', () => {
    const c = makeCard('d', 'a', 'b', NOW)
    const p = previewDue(c, NOW)
    expect(p[Rating.Again]).toBeLessThanOrEqual(p[Rating.Hard])
    expect(p[Rating.Hard]).toBeLessThanOrEqual(p[Rating.Good])
    expect(p[Rating.Good]).toBeLessThan(p[Rating.Easy])
  })

  it('valorar guarda la tarjeta y el registro', async () => {
    const c = makeCard('d', 'a', 'b', NOW)
    await db.cards.add(c)
    const updated = await reviewCard(c, Rating.Good, NOW)
    expect(updated.reps).toBe(1)
    expect((await db.cards.get(c.id))?.reps).toBe(1)
    const logs = await db.logs.toArray()
    expect(logs).toHaveLength(1)
    expect(logs[0].state).toBe(State.New)
    expect(await newStartedToday(NOW)).toBe(1)
  })

  it('«Otra vez» deja la tarjeta pendiente en pocos minutos', async () => {
    const c = makeCard('d', 'a', 'b', NOW)
    await db.cards.add(c)
    const updated = await reviewCard(c, Rating.Again, NOW)
    expect(isDue(updated, NOW)).toBe(true)
  })
})

describe('cola de estudio', () => {
  it('respeta el límite de nuevas y no repite las ya vistas', () => {
    const fresh = Array.from({ length: 10 }, (_, i) => makeCard('d', `n${i}`, 'x', NOW + i))
    const due = { ...makeCard('d', 'r', 'x', NOW), state: State.Review, due: NOW - DAY }
    const q = buildQueue([...fresh, due], 3, new Set([fresh[0].id]), NOW)
    expect(q).toHaveLength(4)
    expect(q.map((c) => c.front)).not.toContain('n0')
    expect(q.filter((c) => c.state === State.New).map((c) => c.front)).toEqual(['n1', 'n2', 'n3'])
  })

  it('mezcla las nuevas entre los repasos', () => {
    const mk = (f: string) => makeCard('d', f, 'x', NOW)
    const out = interleave([mk('r1'), mk('r2'), mk('r3'), mk('r4')], [mk('n1'), mk('n2')])
    expect(out.map((c) => c.front)).toEqual(['r1', 'r2', 'n1', 'r3', 'r4', 'n2'])
  })

  it('cuenta pendientes, nuevas y aprendidas', () => {
    const cards = [
      makeCard('d', 'n', 'x', NOW),
      { ...makeCard('d', 'r', 'x', NOW), state: State.Review, due: NOW - DAY },
      { ...makeCard('d', 'l', 'x', NOW), state: State.Review, due: NOW + 3 * DAY },
    ]
    const c = countDeck(cards, 20, NOW)
    expect(c).toMatchObject({ due: 1, newCount: 1, newToday: 1, total: 3, learned: 2 })
    expect(c.nextDue).toBe(NOW + 3 * DAY)
  })
})

describe('racha y textos', () => {
  it('cuenta días seguidos aunque hoy aún no se haya estudiado', () => {
    const today = startOfToday(NOW)
    expect(streakFromDays(new Set([today, today - DAY, today - 2 * DAY]), NOW)).toBe(3)
    expect(streakFromDays(new Set([today - DAY, today - 2 * DAY]), NOW)).toBe(2)
    expect(streakFromDays(new Set([today - 2 * DAY]), NOW)).toBe(0)
  })

  it('formatea intervalos y fechas', () => {
    expect(shortInterval(60_000)).toBe('1 min')
    expect(shortInterval(DAY)).toBe('1 día')
    expect(shortInterval(4 * DAY)).toBe('4 días')
    expect(dueLabel(NOW + DAY, NOW)).toBe('Mañana')
    expect(dueLabel(NOW - DAY, NOW)).toBe('Hoy')
  })
})

describe('orden y repaso extra', () => {
  it('ordena en orden de creación o al azar sin perder tarjetas', async () => {
    const { buildQueue } = await import('./queue')
    const { makeCard } = await import('./scheduler')
    const now = Date.now()
    const cards = [0, 1, 2, 3, 4].map((i) => ({ ...makeCard('d', `f${i}`, 'b', now - 1000 * (5 - i)) }))
    const seq = buildQueue(cards, 10, undefined, now, 'sequential').map((c) => c.front)
    expect(seq).toEqual(['f0', 'f1', 'f2', 'f3', 'f4'])
    const rnd = buildQueue(cards, 10, undefined, now, 'random').map((c) => c.front)
    expect([...rnd].sort()).toEqual(seq)
  })

  it('en aleatorio las nuevas del día salen al azar, no siempre las más antiguas', async () => {
    const { buildQueue } = await import('./queue')
    const { makeCard } = await import('./scheduler')
    const now = Date.now()
    const cards = Array.from({ length: 40 }, (_, i) => makeCard('d', `f${i}`, 'b', now - 1000 * (40 - i)))
    const firstFive = (order: 'spaced' | 'random') => buildQueue(cards, 5, undefined, now, order).map((c) => c.front).sort().join()
    expect(firstFive('spaced')).toBe(['f0', 'f1', 'f2', 'f3', 'f4'].join())
    const draws = new Set(Array.from({ length: 10 }, () => firstFive('random')))
    expect(draws.size).toBeGreaterThan(1)
  })

  it('el repaso extra incluye tarjetas que aún no tocaban y deja al final las vistas hoy', async () => {
    const { buildExtraQueue } = await import('./queue')
    const { makeCard } = await import('./scheduler')
    const { State } = await import('ts-fsrs')
    const now = Date.now()
    const base = makeCard('d', 'x', 'y', now)
    const future = { ...base, id: 'future', state: State.Review, due: now + 5 * 86_400_000, last_review: now - 10 * 86_400_000 }
    const seen = { ...base, id: 'seen', state: State.Review, due: now + 3 * 86_400_000, last_review: now }
    const fresh = { ...base, id: 'new' }
    const q = buildExtraQueue([seen, future, fresh], now).map((c) => c.id)
    expect(q).toHaveLength(3)
    expect(q[q.length - 1]).toBe('seen')
  })
})

describe('puntuación', () => {
  it('calcula el porcentaje de aciertos en los últimos repasos', async () => {
    const { scoreCards } = await import('./score')
    const { Rating, State } = await import('ts-fsrs')
    const log = (rating: number, review: number) => ({ cardId: 'c', deckId: 'd', rating, state: State.Review, review, scheduled_days: 1 })
    // Del más antiguo al más reciente: fallo, fallo, bien, bien, fácil.
    const logs = [log(Rating.Again, 1), log(Rating.Again, 2), log(Rating.Good, 3), log(Rating.Good, 4), log(Rating.Easy, 5)]
    expect(scoreCards(logs, 0).get('c')).toEqual({ pct: 60, hits: 3, total: 5 })
    expect(scoreCards(logs, 3).get('c')).toEqual({ pct: 100, hits: 3, total: 3 })
    expect(scoreCards(logs, 4).get('c')?.pct).toBe(75)
  })
})

describe('orden por mazo y puntuación del mazo', () => {
  it('respeta el orden de cada mazo y alterna entre mazos', async () => {
    const { buildQueue } = await import('./queue')
    const now = Date.now()
    const a = [0, 1, 2].map((i) => ({ ...makeCard('A', `a${i}`, 'b', now - 1000 * (9 - i)) }))
    const b = [0, 1, 2].map((i) => ({ ...makeCard('B', `b${i}`, 'b', now - 1000 * (5 - i)) }))
    const q = buildQueue([...b, ...a], 10, undefined, now, (id) => (id === 'A' ? 'sequential' : 'random')).map((c) => c.front)
    expect(q.filter((f) => f.startsWith('a'))).toEqual(['a0', 'a1', 'a2'])
    expect(q.filter((f) => f.startsWith('b')).sort()).toEqual(['b0', 'b1', 'b2'])
    expect(q).toHaveLength(6)
  })

  it('la puntuación del mazo es la media de sus tarjetas', async () => {
    const { deckScore } = await import('./score')
    const scores = new Map([
      ['x', { pct: 100, hits: 10, total: 10 }],
      ['y', { pct: 50, hits: 1, total: 2 }],
    ])
    expect(deckScore(scores, ['x', 'y', 'z'])).toEqual({ pct: 75, cards: 2 })
    expect(deckScore(scores, ['z'])).toBeNull()
  })
})

describe('peor puntuación primero', () => {
  it('saca antes las que más se fallan y deja las nuevas al final', async () => {
    const { buildExtraQueue } = await import('./queue')
    const now = Date.now()
    const base = makeCard('d', 'x', 'y', now)
    const rev = (id: string) => ({ ...base, id, state: State.Review, due: now + 5 * 86_400_000, last_review: now - 9 * 86_400_000 })
    const cards = [rev('bien'), rev('mal'), rev('regular'), { ...base, id: 'nueva' }]
    const scores = new Map([['bien', 100], ['mal', 20], ['regular', 60]])
    expect(buildExtraQueue(cards, now, 'weakest', scores).map((c) => c.id)).toEqual(['mal', 'regular', 'bien', 'nueva'])
  })
})

describe('preguntas de test generadas', () => {
  it('desordena las respuestas y mantiene cuál es la correcta', async () => {
    const { normalizeTestCard } = await import('./testcards')
    for (let k = 0; k < 20; k++) {
      const r = normalizeTestCard({ question: ' ¿Capital de Francia? ', options: ['París', 'Lyon', 'Niza', 'Lille'], correct: 0, explanation: ' Es la capital. ' })!
      expect(r.front).toBe('¿Capital de Francia?')
      expect(r.options[r.correct]).toBe('París')
      expect(r.back).toBe('París')
      expect([...r.options].sort()).toEqual(['Lille', 'Lyon', 'Niza', 'París'])
      expect(r.explanation).toBe('Es la capital.')
    }
  })

  it('descarta preguntas mal formadas', async () => {
    const { normalizeTestCard } = await import('./testcards')
    const ok = { question: 'P', options: ['a', 'b', 'c', 'd'], correct: 1, explanation: '' }
    expect(normalizeTestCard({ ...ok, options: ['a', 'b', 'c'] })).toBeNull()
    expect(normalizeTestCard({ ...ok, options: ['a', 'b', 'c', ''] })).toBeNull()
    expect(normalizeTestCard({ ...ok, options: ['a', 'b', 'c', 'A'] })).toBeNull()
    expect(normalizeTestCard({ ...ok, correct: 4 })).toBeNull()
    expect(normalizeTestCard({ ...ok, question: ' ' })).toBeNull()
    expect(normalizeTestCard(ok)).not.toBeNull()
  })
})

describe('carpetas', () => {
  const f = (id: string, parentId?: string) => ({ id, name: id, parentId, createdAt: 0 })
  const d = (id: string, folderId?: string) => ({ id, name: id, type: 'qa' as const, color: '#000', createdAt: 0, folderId })
  const folders = [f('A'), f('B', 'A'), f('C', 'B'), f('D')]

  it('cuenta los mazos de las subcarpetas y calcula la ruta', async () => {
    const { decksIn, pathOf } = await import('./folders')
    const decks = [d('x', 'A'), d('y', 'C'), d('z', 'D'), d('w')]
    expect(decksIn(folders, decks, 'A').map((x) => x.id)).toEqual(['x', 'y'])
    expect(pathOf(folders, 'C').map((x) => x.id)).toEqual(['A', 'B', 'C'])
  })

  it('no deja meter una carpeta dentro de sí misma ni de sus subcarpetas', async () => {
    const { canMove } = await import('./folders')
    const decks = [d('x', 'A')]
    expect(canMove({ kind: 'folder', id: 'A' }, 'C', folders, decks)).toBe(false)
    expect(canMove({ kind: 'folder', id: 'A' }, 'A', folders, decks)).toBe(false)
    expect(canMove({ kind: 'folder', id: 'C' }, 'D', folders, decks)).toBe(true)
    expect(canMove({ kind: 'deck', id: 'x' }, 'A', folders, decks)).toBe(false)
    expect(canMove({ kind: 'deck', id: 'x' }, undefined, folders, decks)).toBe(true)
  })
})

describe('importar copia con carpetas', () => {
  it('reutiliza las carpetas que ya existen con el mismo nombre y ruta', async () => {
    await db.folders.bulkAdd([
      { id: 'prog', name: 'Programación', createdAt: 1 },
      { id: 'ez', name: 'EZTraining', parentId: 'prog', createdAt: 2 },
    ])
    const card = makeCard('d1', 'p', 'r', NOW)
    const backup = {
      app: 'flashcards',
      version: 1,
      exportedAt: NOW,
      decks: [{ id: 'd1', name: 'Componentes', type: 'code', color: '#000', createdAt: NOW, folderId: 'f2' }],
      cards: [card],
      logs: [],
      folders: [
        { id: 'f2', name: 'eztraining', parentId: 'f1', createdAt: NOW },
        { id: 'f1', name: 'Programacion', createdAt: NOW },
      ],
    }
    await importFile(new File([JSON.stringify(backup)], 'copia.json'))
    expect(await db.folders.count()).toBe(2)
    expect((await db.decks.get('d1'))?.folderId).toBe('ez')
  })

  it('crea las que no existen y respeta las de una copia propia', async () => {
    await db.folders.add({ id: 'prog', name: 'Programación', createdAt: 1 })
    const backup = {
      app: 'flashcards',
      version: 1,
      exportedAt: NOW,
      decks: [{ id: 'd1', name: 'X', type: 'qa', color: '#000', createdAt: NOW, folderId: 'nueva' }],
      cards: [],
      logs: [],
      folders: [
        { id: 'prog', name: 'Programación', createdAt: 1 },
        { id: 'nueva', name: 'React', parentId: 'prog', createdAt: NOW },
      ],
    }
    await importFile(new File([JSON.stringify(backup)], 'copia.json'))
    expect(await db.folders.count()).toBe(2)
    expect((await db.folders.get('nueva'))?.parentId).toBe('prog')
    expect((await db.decks.get('d1'))?.folderId).toBe('nueva')
  })
})
