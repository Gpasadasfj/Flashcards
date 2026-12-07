import { beforeEach, describe, expect, it } from 'vitest'
import { Rating, State } from 'ts-fsrs'
import { db } from './db'
import { buildQueue, countDeck, interleave, newStartedToday, streakFromDays } from './queue'
import { isDue, makeCard, previewDue, reviewCard, startOfToday } from './scheduler'
import { dueLabel, shortInterval } from './format'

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
