import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { db, type Card } from '../db'
import { countDeck, getStreak, newStartedToday } from '../queue'
import { useSettings } from '../settings'
import { estimateMinutes, longDate, nextReviewPhrase, plural } from '../format'
import { importFile } from '../backup'
import { deckScore, scoreCards, scoreTone } from '../score'
import { Check, ChevronRight, DeckIcon, Download, Flame, Gear, PlusCircle } from '../components/Icons'
import { useToast } from '../components/ui'

export default function Home() {
  const navigate = useNavigate()
  const toast = useToast()
  const settings = useSettings()
  const fileRef = useRef<HTMLInputElement>(null)
  const decks = useLiveQuery(() => db.decks.orderBy('createdAt').toArray(), [])
  const cards = useLiveQuery(() => db.cards.toArray(), [])
  const startedToday = useLiveQuery(() => newStartedToday(), [cards]) ?? 0
  const streak = useLiveQuery(() => getStreak(), [cards]) ?? 0
  const logs = useLiveQuery(() => db.logs.toArray(), [cards])
  const scores = useMemo(() => scoreCards(logs ?? [], settings.scoreWindow), [logs, settings.scoreWindow])

  if (!decks || !cards) return <div className="screen" />

  const newAvailable = Math.max(0, settings.newPerDay - startedToday)
  const byDeck = new Map<string, Card[]>()
  for (const c of cards) byDeck.set(c.deckId, [...(byDeck.get(c.deckId) ?? []), c])
  const rows = decks.map((d) => ({
    deck: d,
    counts: countDeck(byDeck.get(d.id) ?? [], newAvailable),
    score: deckScore(scores, (byDeck.get(d.id) ?? []).map((c) => c.id)),
  }))
  const paused = new Set(decks.filter((d) => d.paused).map((d) => d.id))
  const activeCards = paused.size ? cards.filter((c) => !paused.has(c.deckId)) : cards
  const totals = countDeck(activeCards, newAvailable)
  const todayTotal = totals.due + totals.newToday

  async function onImport(file: File) {
    try {
      const msg = await importFile(file)
      toast(msg)
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo importar el archivo')
    }
  }

  return (
    <div className="screen has-bar">
      <div className="navbar">
        {streak > 0 ? (
          <span className="streak tnum">
            <Flame />
            {streak === 1 ? '1 día seguido' : `${streak} días seguidos`}
          </span>
        ) : (
          <span />
        )}
        <Link className="iconbtn" to="/ajustes" aria-label="Ajustes" style={{ marginRight: -8 }}>
          <Gear />
        </Link>
      </div>

      <h1 className="large-title">Hoy</h1>
      <p className="subtitle">{longDate()}</p>

      {decks.length === 0 ? (
        <div className="empty">
          <h2>Crea tu primer mazo</h2>
          <p>Un mazo agrupa tarjetas de un tema: un idioma, una asignatura, un lenguaje de programación…</p>
          <Link className="btn primary" to="/mazo/nuevo" style={{ marginTop: 8, maxWidth: 260 }}>
            Nuevo mazo
          </Link>
          <p style={{ marginTop: 8 }}>¿Tienes una copia o un CSV? Usa «Importar» abajo.</p>
        </div>
      ) : (
        <>
          <section aria-label="Repaso de hoy" className="today">
            {todayTotal > 0 ? (
              <>
                <p className="today-title tnum">{plural(todayTotal, 'tarjeta para hoy', 'tarjetas para hoy')}</p>
                <p className="subtitle">
                  {estimateMinutes(todayTotal) === 1 ? 'Un minuto' : `Unos ${estimateMinutes(todayTotal)} minutos`} · {plural(totals.due, 'repaso', 'repasos')}
                  {totals.newToday > 0 && ` y ${plural(totals.newToday, 'nueva', 'nuevas')}`}
                </p>
                <button className="btn primary" style={{ marginTop: 14 }} onClick={() => navigate('/estudiar')}>
                  Empezar repaso
                </button>
              </>
            ) : (
              <>
                <p className="today-title">Todo al día</p>
                <p className="subtitle">
                  {totals.nextDue ? `Tu próximo repaso es ${nextReviewPhrase(totals.nextDue)}.` : 'Añade tarjetas a un mazo para empezar.'}
                </p>
                {activeCards.length > 0 && (
                  <button className="btn tinted" style={{ marginTop: 14 }} onClick={() => navigate('/estudiar?extra=1')}>
                    Seguir repasando
                  </button>
                )}
              </>
            )}
          </section>

          <h2 className="section-title">Mazos</h2>
          <nav aria-label="Mazos" className="group" style={{ ['--sep-inset' as string]: '60px' }}>
            {rows.map(({ deck, counts, score }) => {
              const pending = counts.due + counts.newToday
              const parts = []
              if (counts.due) parts.push(plural(counts.due, 'repaso', 'repasos'))
              if (counts.newToday) parts.push(plural(counts.newToday, 'nueva', 'nuevas'))
              const sub = deck.paused
                ? 'En pausa'
                : counts.total === 0
                  ? 'Sin tarjetas'
                  : parts.length
                    ? parts.join(' · ')
                    : counts.nextDue
                      ? `Al día · próximo repaso ${nextReviewPhrase(counts.nextDue)}`
                      : 'Al día'
              return (
                <Link key={deck.id} className={`row${deck.paused ? ' deck-paused' : ''}`} to={`/mazo/${deck.id}`} style={{ minHeight: 60 }}>
                  <DeckIcon type={deck.type} color={deck.color} />
                  <span className="row-main">
                    <span className="row-title ellipsis">{deck.name}</span>
                    <span className="row-sub">{sub}</span>
                  </span>
                  {score && (
                    <span className={`score ${scoreTone(score.pct)} tnum`} aria-label={`Puntuación del mazo: ${score.pct} %`}>
                      {score.pct} %
                    </span>
                  )}
                  {deck.paused ? null : pending > 0 ? <span className="count tnum">{pending}</span> : counts.total > 0 ? <Check /> : null}
                  <ChevronRight />
                </Link>
              )
            })}
          </nav>
        </>
      )}

      <div className="bottom-bar toolbar">
        <div className="inner">
          <Link className="navlink bold" to="/mazo/nuevo" style={{ gap: 8 }}>
            <PlusCircle />
            Nuevo mazo
          </Link>
          <button className="navlink" style={{ gap: 6 }} onClick={() => fileRef.current?.click()}>
            <Download />
            Importar
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,.csv,.tsv,.txt,application/json,text/csv,text/plain"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) onImport(f)
            }}
          />
        </div>
      </div>
    </div>
  )
}
