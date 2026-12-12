import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Rating, type Grade } from 'ts-fsrs'
import { db, isTest, type Card, type Deck } from '../db'
import { decksIn } from '../folders'
import { buildExtraQueue, buildQueue, getStreak, newStartedToday } from '../queue'
import { GRADES, previewDue, reviewCard } from '../scheduler'
import { getSettings, useSettings } from '../settings'
import { scoreCards, scoreTone } from '../score'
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
  /** Si se puede seguir con un repaso extra (hay tarjetas que estudiar por adelantado). */
  extraAvailable: boolean
  streak: number
  nextDue: number | null
}

/** Un mazo concreto, los de una carpeta (con sus subcarpetas) o todos; en carpeta y repaso diario, sin los mazos en pausa. */
async function loadCards(deckId?: string, folderId?: string): Promise<Card[]> {
  if (deckId) return db.cards.where('deckId').equals(deckId).toArray()
  const decks = (await db.decks.toArray()).filter((d) => !d.paused)
  const ids = new Set((folderId ? decksIn(await db.folders.toArray(), decks, folderId) : decks).map((d) => d.id))
  return (await db.cards.toArray()).filter((c) => ids.has(c.deckId))
}

export default function Study() {
  const { deckId, folderId } = useParams()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  // Repaso extra: seguir estudiando cuando ya no queda nada para hoy.
  const extra = params.get('extra') === '1'
  const exit = useCallback(() => navigate(deckId ? `/mazo/${deckId}` : folderId ? `/carpeta/${folderId}` : '/', { replace: true }), [navigate, deckId, folderId])

  const [decks, setDecks] = useState<Map<string, Deck>>(new Map())
  const [batch, setBatch] = useState<Card[] | null>(null)
  const [batchSize, setBatchSize] = useState(5)
  const [index, setIndex] = useState(0)
  const [revealed, setRevealed] = useState(false)
  /** Tarjetas test: índice de la opción elegida, o 'unknown' si se pulsó «No lo sé». */
  const [picked, setPicked] = useState<number | 'unknown' | null>(null)
  const [tally, setTally] = useState<Tally>(EMPTY_TALLY)
  const [again, setAgain] = useState<string[]>([])
  const [startedAt, setStartedAt] = useState(Date.now())
  const [summary, setSummary] = useState<Summary | null>(null)
  const [editing, setEditing] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  const startBatch = useCallback(async () => {
    const [settings, cards, started, allDecks] = await Promise.all([getSettings(), loadCards(deckId, folderId), newStartedToday(), db.decks.toArray()])
    const deckMap = new Map(allDecks.map((d) => [d.id, d]))
    const orderOf = (id: string) => deckMap.get(id)?.order ?? settings.order
    const logs = await db.logs.where('cardId').anyOf(cards.map((c) => c.id)).toArray()
    const scores = new Map([...scoreCards(logs, settings.scoreWindow)].map(([id, s]) => [id, s.pct]))
    const queue = extra
      ? buildExtraQueue(cards, Date.now(), orderOf, scores)
      : buildQueue(cards, Math.max(0, settings.newPerDay - started), undefined, Date.now(), orderOf, scores)
    const size = settings.batchSize > 0 ? settings.batchSize : queue.length
    setDecks(deckMap)
    setBatchSize(size)
    setBatch(queue.slice(0, size))
    setIndex(0)
    setRevealed(false)
    setTally(EMPTY_TALLY)
    setAgain([])
    setStartedAt(Date.now())
    setSummary(null)
    if (queue.length === 0) await finish()
  }, [deckId, folderId, extra])

  async function finish() {
    const [settings, cards, started, streak] = await Promise.all([getSettings(), loadCards(deckId, folderId), newStartedToday(), getStreak()])
    const remaining = (extra ? buildExtraQueue(cards) : buildQueue(cards, Math.max(0, settings.newPerDay - started))).length
    const future = cards.filter((c) => c.reps > 0).map((c) => c.due).sort((a, b) => a - b)
    setSummary({ remaining, extraAvailable: buildExtraQueue(cards).length > 0, streak, nextDue: future.find((d) => d > Date.now()) ?? null })
  }

  useEffect(() => {
    startBatch()
  }, [startBatch])

  const card = batch && index < batch.length ? batch[index] : null
  // Si la tanda se queda sin tarjeta actual sin haber valorado la última (p. ej. al borrarla), se muestra el resumen.
  const batchOver = batch !== null && index >= batch.length
  useEffect(() => {
    if (batchOver && !summary) finish()
  }, [batchOver, summary])
  useEffect(() => {
    if (!revealed) setPicked(null)
  }, [revealed])
  const test = card ? isTest(card) : false
  // Las opciones salen desordenadas cada vez que sale la tarjeta.
  const order = useMemo(() => {
    const n = card?.options?.length ?? 0
    const a = Array.from({ length: n }, (_, i) => i)
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[a[i], a[j]] = [a[j], a[i]]
    }
    return a
  }, [card?.id, index, card?.options?.length])
  // Qué cara sale como pregunta, según el mazo; en aleatorio se sortea cada vez que sale la tarjeta.
  const flipped = useMemo(() => {
    if (!card || test) return false
    const side = decks.get(card.deckId)?.side
    return side === 'back' || (side === 'random' && Math.random() < 0.5)
  }, [card?.id, index, test, decks])
  const right = test && card !== null && picked === card.correct
  const pick = useCallback(
    (i: number | 'unknown') => {
      if (revealed) return
      setPicked(i)
      setRevealed(true)
    },
    [revealed],
  )

  // El chat de cada tarjeta se guarda: al volver a salir la tarjeta, sigue ahí.
  const chat = useLiveQuery(() => (card ? db.chats.get(card.id) : undefined), [card?.id])
  const live = useSettings()
  const cardLogs = useLiveQuery(() => (card ? db.logs.where('cardId').equals(card.id).toArray() : []), [card?.id])
  const score = card && cardLogs ? scoreCards(cardLogs, live.scoreWindow).get(card.id) : undefined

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
      if (test) {
        // Test: 1–4 eligen respuesta; después, Intro sigue si has fallado y 2–4 valoran si has acertado.
        if (!revealed && ['1', '2', '3', '4'].includes(e.key) && order[Number(e.key) - 1] !== undefined) pick(order[Number(e.key) - 1])
        else if (revealed && !right && (e.key === ' ' || e.key === 'Enter')) {
          e.preventDefault()
          rate(Rating.Again)
        } else if (revealed && right && ['2', '3', '4'].includes(e.key)) rate(Number(e.key) as Grade)
        return
      }
      if (!revealed && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault()
        setRevealed(true)
      } else if (revealed && ['1', '2', '3', '4'].includes(e.key)) {
        rate(Number(e.key) as Grade)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [card, revealed, rate, editing, chatOpen, test, right, order, pick])

  if (!batch) return <div className="screen" />

  if (!card) {
    if (!summary) return <div className="screen" />
    return <BatchDone batchLen={batch.length} tally={tally} again={again} startedAt={startedAt} summary={summary} batchSize={batchSize} extra={extra} onContinue={startBatch} onExtra={() => setParams({ extra: '1' }, { replace: true })} onExit={exit} />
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
            {extra ? 'Extra · ' : ''}{index + 1} de {batch.length}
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
            <span style={{ flex: 1 }}>{deck.name}</span>
            {score && (
              <span className={`score ${scoreTone(score.pct)} tnum`} title={`${score.hits} de ${score.total} aciertos`}>
                {score.pct} % aciertos
              </span>
            )}
          </span>
        )}
        <CardContent text={flipped ? card.back : card.front} className="q" />
        {test ? (
          <>
            <div className="test-options" role="group" aria-label="Respuestas">
              {order.map((i, pos) => {
                const state = !revealed ? '' : i === card.correct ? 'correct' : i === picked ? 'wrong' : 'dim'
                return (
                  <button key={i} className={`test-option ${state}`} disabled={revealed || busy} onClick={() => pick(i)}>
                    <span className="test-letter" aria-hidden="true">{state === 'correct' ? '✓' : state === 'wrong' ? '✕' : 'ABCD'[pos]}</span>
                    <CardContent text={card.options![i]} />
                  </button>
                )
              })}
            </div>
            {revealed && (
              <div className="answer reveal">
                <p className={`test-result ${right ? 'ok' : 'ko'}`}>
                  {right ? '¡Correcto!' : picked === 'unknown' ? 'No la sabías: la correcta está en verde.' : 'Incorrecto: la correcta está en verde.'}
                </p>
                {card.explanation && <CardContent text={card.explanation} />}
              </div>
            )}
          </>
        ) : (
          revealed && (
            <div className="answer reveal">
              <CardContent text={flipped ? card.front : card.back} />
            </div>
          )
        )}
      </article>

      <div style={{ marginTop: 16, height: 64, flex: 'none' }}>
        {!revealed ? (
          test ? (
            <button className="btn plain" style={{ height: 64, borderRadius: 16 }} onClick={() => pick('unknown')}>
              No lo sé
            </button>
          ) : (
            <button className="btn primary" style={{ height: 64, borderRadius: 16 }} onClick={() => setRevealed(true)} autoFocus>
              Mostrar respuesta
            </button>
          )
        ) : test && !right ? (
          <button className="btn primary reveal" style={{ height: 64, borderRadius: 16, flexDirection: 'column', gap: 2 }} disabled={busy} onClick={() => rate(Rating.Again)} autoFocus>
            Continuar
            <span style={{ fontSize: 13, fontWeight: 500, opacity: 0.85 }}>Volverá a salir en {shortInterval(preview![Rating.Again] - now)}</span>
          </button>
        ) : (
          <div className="grades reveal" role="group" aria-label="¿Cómo te ha ido?" style={test ? { gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' } : undefined}>
            {GRADES.filter((g) => !test || g.grade !== Rating.Again).map((g) => (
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
          flipped={flipped}
          history={chatHistory}
          onHistory={(history) => saveChat(card, history)}
          onAppend={async (text) => {
            // Texto actual + salto de línea + línea en blanco + texto del mensaje.
            // En las de test se añade a la explicación (el reverso es la opción correcta).
            const join = (base = '') => (base.trim() ? `${base.trimEnd()}\n\n${text.trim()}` : text.trim())
            const change = test ? { explanation: join(card.explanation) } : { back: join(card.back) }
            await db.cards.update(card.id, change)
            setBatch((b) => b && b.map((c) => (c.id === card.id ? { ...c, ...change } : c)))
          }}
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
              // Si se ha borrado, la siguiente tarjeta ocupa su sitio y debe empezar con la respuesta oculta.
              if (!fresh) setRevealed(false)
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

function BatchDone({ batchLen, tally, again, startedAt, summary, batchSize, extra, onContinue, onExtra, onExit }: { batchLen: number; tally: Tally; again: string[]; startedAt: number; summary: Summary; batchSize: number; extra: boolean; onContinue: () => void; onExtra: () => void; onExit: () => void }) {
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
          {nothingStudied ? (extra ? 'No hay tarjetas' : 'Nada pendiente') : finishedToday && !extra ? '¡Repaso de hoy terminado!' : 'Tanda completada'}
        </h1>
        <p className="subtitle" style={{ fontSize: 17, lineHeight: '22px', marginTop: 4 }}>
          {nothingStudied
            ? summary.nextDue
              ? `Tu próximo repaso es ${nextReviewPhrase(summary.nextDue)}.`
              : 'No hay tarjetas para estudiar ahora.'
            : `${plural(batchLen, 'tarjeta', 'tarjetas')} en ${plural(minutes, 'minuto', 'minutos')}${extra ? ' · repaso extra' : ''}`}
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
            <span style={{ flex: 1, color: 'var(--label)' }}>{extra ? 'Quedan por adelantar' : 'Quedan para hoy'}</span>
            <span className="tnum" style={{ fontWeight: 600 }}>{plural(summary.remaining, 'tarjeta', 'tarjetas')}</span>
          </div>
        </li>
      </ul>
      {finishedToday && !extra && summary.extraAvailable && (
        <p className="footnote">Si quieres más, puedes adelantar tarjetas que aún no tocaban. El método lo tiene en cuenta: repasar antes de tiempo alarga menos el próximo intervalo.</p>
      )}

      <div className="bottom-bar" style={{ background: 'var(--bg)', borderTop: 0 }}>
        <div className="inner">
          {finishedToday ? (
            !extra && summary.extraAvailable ? (
              <>
                <button className="btn primary" onClick={onExtra}>Seguir repasando</button>
                <button className="btn ghost" onClick={onExit}>Volver al inicio</button>
              </>
            ) : (
              <button className="btn primary" onClick={onExit}>Volver al inicio</button>
            )
          ) : (
            <>
              <button className="btn primary" onClick={onContinue}>Seguir con {next} más</button>
              <button className="btn ghost" onClick={onExit}>{extra ? 'Terminar' : 'Terminar por hoy'}</button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
