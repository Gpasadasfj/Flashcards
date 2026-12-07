import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Rating, type Grade } from 'ts-fsrs'
import { db, type Card, type Deck } from '../db'
import { buildQueue, getStreak, newStartedToday } from '../queue'
import { GRADES, previewDue, reviewCard } from '../scheduler'
import { getSettings } from '../settings'
import { nextReviewPhrase, plural, shortInterval } from '../format'
import { CardContent, plainPreview } from '../components/CardContent'
import { CardForm } from '../components/CardForm'
import { CardChat } from '../components/CardChat'
import type { ChatHistory } from '../ai'
import { Cards, ChatBubble, Close, DeckGlyph, Flame, Pencil } from '../components/Icons'

type Tally = Record<Grade, number>

function saveChat(card: Card, history: ChatHistory) {
  if (history.length === 0) return db.chats.delete(card.id)
  return db.chats.put({ cardId: card.id, deckId: card.deckId, history, updatedAt: Date.now() })
}
const EMPTY_TALLY: Tally = { [Rating.Again]: 0, [Rating.Hard]: 0, [Rating.Good]: 0, [Rating.Easy]: 0 } as Tally

interface Summary {
  remaining: number
  streak: number
  nextDue: number | null
}

async function loadCards(deckId?: string): Promise<Card[]> {
  return deckId ? db.cards.where('deckId').equals(deckId).toArray() : db.cards.toArray()
}

export default function Study() {
  const { deckId } = useParams()
  const navigate = useNavigate()
  const exit = useCallback(() => navigate(deckId ? `/mazo/${deckId}` : '/', { replace: true }), [navigate, deckId])

  const [decks, setDecks] = useState<Map<string, Deck>>(new Map())
  const [batch, setBatch] = useState<Card[] | null>(null)
  const [batchSize, setBatchSize] = useState(5)
  const [index, setIndex] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [tally, setTally] = useState<Tally>(EMPTY_TALLY)
  const [again, setAgain] = useState<string[]>([])
  const [startedAt, setStartedAt] = useState(Date.now())
  const [summary, setSummary] = useState<Summary | null>(null)
  const [editing, setEditing] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  const startBatch = useCallback(async () => {
    const [settings, cards, started, allDecks] = await Promise.all([getSettings(), loadCards(deckId), newStartedToday(), db.decks.toArray()])
    const queue = buildQueue(cards, Math.max(0, settings.newPerDay - started))
    const size = settings.batchSize > 0 ? settings.batchSize : queue.length
    setDecks(new Map(allDecks.map((d) => [d.id, d])))
    setBatchSize(size)
    setBatch(queue.slice(0, size))
    setIndex(0)
    setRevealed(false)
    setTally(EMPTY_TALLY)
    setAgain([])
    setStartedAt(Date.now())
    setSummary(null)
    if (queue.length === 0) await finish()
  }, [deckId])

  async function finish() {
    const [settings, cards, started, streak] = await Promise.all([getSettings(), loadCards(deckId), newStartedToday(), getStreak()])
    const remaining = buildQueue(cards, Math.max(0, settings.newPerDay - started)).length
    const future = cards.filter((c) => c.reps > 0).map((c) => c.due).sort((a, b) => a - b)
    setSummary({ remaining, streak, nextDue: future.find((d) => d > Date.now()) ?? null })
  }

  useEffect(() => {
    startBatch()
  }, [startBatch])

  const card = batch && index < batch.length ? batch[index] : null
  // El chat de cada tarjeta se guarda: al volver a salir la tarjeta, sigue ahí.
  const chat = useLiveQuery(() => (card ? db.chats.get(card.id) : undefined), [card?.id])

  const rate = useCallback(
    async (grade: Grade) => {
      if (!card || busy) return
      setBusy(true)
      try {
        await reviewCard(card, grade)
        setTally((t) => ({ ...t, [grade]: t[grade] + 1 }))
        if (grade === Rating.Again) setAgain((a) => [...a, card.front])
        setRevealed(false)
        if (batch && index + 1 >= batch.length) await finish()
        setIndex((i) => i + 1)
      } finally {
        setBusy(false)
      }
    },
    [card, busy, batch, index],
  )

  // Teclado (útil en el ordenador): espacio para mostrar, 1–4 para valorar.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editing || chatOpen || !card || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (!revealed && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault()
        setRevealed(true)
      } else if (revealed && ['1', '2', '3', '4'].includes(e.key)) {
        rate(Number(e.key) as Grade)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [card, revealed, rate, editing, chatOpen])

  if (!batch) return <div className="screen" />

  if (!card) {
    if (!summary) return <div className="screen" />
    return <BatchDone batchLen={batch.length} tally={tally} again={again} startedAt={startedAt} summary={summary} batchSize={batchSize} onContinue={startBatch} onExit={exit} />
  }

  const deck = decks.get(card.deckId)
  const chatHistory = (chat?.cardId === card.id ? chat.history : []) as ChatHistory
  const preview = revealed ? previewDue(card) : null
  const now = Date.now()

  return (
    <div className="screen study">
      <div className="navbar" style={{ display: 'grid', gridTemplateColumns: '44px 1fr 44px' }}>
        <button className="iconbtn" aria-label="Terminar sesión" style={{ marginLeft: -8 }} onClick={exit}>
          <Close />
        </button>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
          <span className="tnum" style={{ fontSize: 15, fontWeight: 600 }}>
            {index + 1} de {batch.length}
          </span>
          <div className="progress" role="progressbar" aria-label="Progreso de la tanda" aria-valuemin={0} aria-valuemax={batch.length} aria-valuenow={index}>
            <div style={{ width: `${(index / batch.length) * 100}%` }} />
          </div>
        </div>
        <button className="iconbtn" aria-label="Editar esta tarjeta" style={{ marginRight: -8, justifySelf: 'end' }} onClick={() => setEditing(true)}>
          <Pencil />
        </button>
      </div>

      <article className="study-card" key={card.id} aria-live="polite">
        {deck && (
          <span style={{ fontSize: 13, color: 'var(--label-2)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 18, height: 18, borderRadius: '50%', background: deck.color, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
              <DeckGlyph type={deck.type} size={11} />
            </span>
            {deck.name}
          </span>
        )}
        <CardContent text={card.front} className="q" />
        {revealed && (
          <div className="answer reveal">
            <CardContent text={card.back} />
          </div>
        )}
      </article>

      <div style={{ marginTop: 16, height: 64, flex: 'none' }}>
        {!revealed ? (
          <button className="btn primary" style={{ height: 64, borderRadius: 16 }} onClick={() => setRevealed(true)} autoFocus>
            Mostrar respuesta
          </button>
        ) : (
          <div className="grades reveal" role="group" aria-label="¿Cómo te ha ido?">
            {GRADES.map((g) => (
              <button key={g.grade} className={`grade ${g.tone}`} disabled={busy} onClick={() => rate(g.grade)}>
                <b>{g.label}</b>
                <span>{shortInterval(preview![g.grade] - now)}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {deck && (
        <button className="fab" aria-label="Preguntar a Claude sobre esta tarjeta" onClick={() => setChatOpen(true)}>
          <ChatBubble />
          {chatHistory.length > 0 && <span className="dot-badge" />}
        </button>
      )}

      {chatOpen && deck && (
        <CardChat
          card={card}
          deck={deck}
          revealed={revealed}
          history={chatHistory}
          onHistory={(history) => saveChat(card, history)}
          onClose={() => setChatOpen(false)}
        />
      )}

      {editing && deck && (
        <div className="modal">
          <CardForm
            deck={deck}
            card={card}
            onDone={async () => {
              setEditing(false)
              const fresh = await db.cards.get(card.id)
              setBatch((b) => {
                if (!b) return b
                if (!fresh) return b.filter((c) => c.id !== card.id)
                return b.map((c) => (c.id === card.id ? fresh : c))
              })
            }}
          />
        </div>
      )}
    </div>
  )
}

function BatchDone({ batchLen, tally, again, startedAt, summary, batchSize, onContinue, onExit }: { batchLen: number; tally: Tally; again: string[]; startedAt: number; summary: Summary; batchSize: number; onContinue: () => void; onExit: () => void }) {
  const minutes = Math.max(1, Math.round((Date.now() - startedAt) / 60000))
  const finishedToday = summary.remaining === 0
  const nothingStudied = batchLen === 0
  const next = Math.min(batchSize, summary.remaining)
  const rows: { label: string; color: string; n: number }[] = [
    { label: 'Bien', color: '#34C759', n: tally[Rating.Good] },
    { label: 'Fácil', color: '#5B6BE0', n: tally[Rating.Easy] },
    { label: 'Difícil', color: '#FF9500', n: tally[Rating.Hard] },
    { label: 'Otra vez', color: '#FF3B30', n: tally[Rating.Again] },
  ]

  return (
    <div className="screen has-bar" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 150px)' }}>
      <div className="navbar">
        <button className="iconbtn" aria-label="Cerrar" style={{ marginLeft: -8 }} onClick={onExit}>
          <Close />
        </button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', marginTop: 12 }}>
        <svg className="pop" width="64" height="64" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="32" fill="#34C759" /><path d="M19 33.5l9 9L46 23" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" /></svg>
        <h1 className="title2" style={{ marginTop: 16 }}>
          {nothingStudied ? 'Nada pendiente' : finishedToday ? '¡Repaso de hoy terminado!' : 'Tanda completada'}
        </h1>
        <p className="subtitle" style={{ fontSize: 17, lineHeight: '22px', marginTop: 4 }}>
          {nothingStudied
            ? summary.nextDue
              ? `Tu próximo repaso es ${nextReviewPhrase(summary.nextDue)}.`
              : 'No hay tarjetas para estudiar ahora.'
            : `${plural(batchLen, 'tarjeta', 'tarjetas')} en ${plural(minutes, 'minuto', 'minutos')}`}
        </p>
      </div>

      {!nothingStudied && (
        <>
          <h2 className="section-title" style={{ marginTop: 26 }}>Cómo te ha ido</h2>
          <ul className="group" style={{ ['--sep-inset' as string]: '38px' }}>
            {rows.map((r) => (
              <li key={r.label}>
                <div className="row" style={{ cursor: 'default', paddingRight: 16 }}>
                  <span className="dot" style={{ background: r.color }} />
                  <span style={{ flex: 1 }}>{r.label}</span>
                  <span className="tnum" style={{ fontWeight: 600, color: r.n ? 'var(--label)' : 'var(--label-2)' }}>{r.n}</span>
                </div>
              </li>
            ))}
          </ul>
          {again.length > 0 && (
            <p className="footnote">
              {again.length === 1 ? `«${plainPreview(again[0])}» volverá a salir en unos minutos.` : `${again.length} tarjetas volverán a salir en unos minutos.`}
            </p>
          )}
        </>
      )}

      <ul className="group" style={{ marginTop: 22, ['--sep-inset' as string]: '50px' }}>
        <li>
          <div className="row" style={{ cursor: 'default', paddingRight: 16 }}>
            <Flame size={22} />
            <span style={{ flex: 1 }}>Racha</span>
            <span className="tnum" style={{ fontWeight: 600, color: 'var(--orange-text)' }}>{plural(summary.streak, 'día', 'días')}</span>
          </div>
        </li>
        <li>
          <div className="row" style={{ cursor: 'default', paddingRight: 16, color: 'var(--accent)' }}>
            <Cards />
            <span style={{ flex: 1, color: 'var(--label)' }}>Quedan para hoy</span>
            <span className="tnum" style={{ fontWeight: 600 }}>{plural(summary.remaining, 'tarjeta', 'tarjetas')}</span>
          </div>
        </li>
      </ul>

      <div className="bottom-bar" style={{ background: 'var(--bg)', borderTop: 0 }}>
        <div className="inner">
          {finishedToday ? (
            <button className="btn primary" onClick={onExit}>Volver al inicio</button>
          ) : (
            <>
              <button className="btn primary" onClick={onContinue}>Seguir con {next} más</button>
              <button className="btn ghost" onClick={onExit}>Terminar por hoy</button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
