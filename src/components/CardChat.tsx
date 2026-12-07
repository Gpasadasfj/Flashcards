import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Card, Deck } from '../db'
import type { ChatHistory } from '../ai'
import { useSettings } from '../settings'
import { CardContent, plainPreview } from './CardContent'
import { ArrowUp } from './Icons'
import { useAutoGrow } from './ui'

const SUGGESTIONS_HIDDEN = ['Dame una pista', '¿Con qué lo puedo relacionar?', 'Dame contexto']
const SUGGESTIONS_REVEALED = ['Explícamelo de otra forma', 'Dame un ejemplo', '¿Cómo lo recuerdo?']

function textOf(m: ChatHistory[number]): string {
  if (typeof m.content === 'string') return m.content
  return m.content.map((b) => (b.type === 'text' ? b.text : '')).join('')
}

export function CardChat({ card, deck, revealed, history, onHistory, onClose }: {
  card: Card
  deck: Deck
  revealed: boolean
  history: ChatHistory
  onHistory: (h: ChatHistory) => void
  onClose: () => void
}) {
  const s = useSettings()
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const inputRef = useAutoGrow(input)

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [history, streaming, error])
  useEffect(() => () => abortRef.current?.abort(), [])

  async function send(question: string) {
    const q = question.trim()
    if (!q || streaming !== null) return
    setError(null)
    setInput('')
    const next: ChatHistory = [...history, { role: 'user', content: q }]
    onHistory(next)
    setStreaming('')
    const ctrl = new AbortController()
    abortRef.current = ctrl
    try {
      const { chatAboutCard } = await import('../ai')
      const done = await chatAboutCard(
        { apiKey: s.apiKey, model: s.model, history: next, signal: ctrl.signal, card: { deckName: deck.name, type: deck.type, front: card.front, back: card.back, revealed } },
        setStreaming,
      )
      onHistory(done)
    } catch (e) {
      if (ctrl.signal.aborted) return
      // Quita la pregunta que falló y la devuelve al campo para reintentar.
      onHistory(history)
      setInput(q)
      setError(e instanceof Error ? e.message : 'No se pudo contactar con Claude')
    } finally {
      if (abortRef.current === ctrl) setStreaming(null)
    }
  }

  const suggestions = revealed ? SUGGESTIONS_REVEALED : SUGGESTIONS_HIDDEN

  return (
    <div className="modal chat" role="dialog" aria-label="Preguntar a Claude sobre esta tarjeta">
      <div className="navbar center">
        {history.length > 0 && streaming === null ? (
          <button
            className="navlink"
            onClick={() => {
              if (confirm('¿Borrar esta conversación y empezar de cero?')) {
                setError(null)
                onHistory([])
              }
            }}
          >
            Borrar
          </button>
        ) : (
          <span />
        )}
        <h1>Preguntar a Claude</h1>
        <button className="navlink bold" onClick={onClose}>Listo</button>
      </div>

      <div className="chat-context">
        <span className="chat-context-label">Sobre la tarjeta</span>
        <span className="chat-context-text">{plainPreview(card.front)}</span>
        {!revealed && <span className="chat-context-note">Aún no has visto la respuesta: Claude te dará pistas sin desvelarla.</span>}
      </div>

      <div className="chat-log">
        {!s.apiKey ? (
          <div className="empty" style={{ paddingTop: 24 }}>
            <p>Para chatear con Claude necesitas configurar tu clave.</p>
            <Link className="btn tinted" to="/ajustes/clave" style={{ marginTop: 12 }}>Configurar clave</Link>
          </div>
        ) : (
          <>
            {history.length === 0 && streaming === null && (
              <div className="chat-suggestions">
                {suggestions.map((t) => (
                  <button key={t} className="chip" onClick={() => send(t)}>{t}</button>
                ))}
              </div>
            )}
            {history.map((m, i) => (
              <div key={i} className={`bubble ${m.role}`}>
                {m.role === 'user' ? textOf(m) : <CardContent text={textOf(m)} />}
              </div>
            ))}
            {streaming !== null && (
              <div className="bubble assistant">
                {streaming ? <CardContent text={streaming} /> : <span className="typing" aria-label="Claude está escribiendo"><i /><i /><i /></span>}
              </div>
            )}
            {error && <div className="error-box" role="alert">{error}</div>}
          </>
        )}
        <div ref={endRef} />
      </div>

      {s.apiKey && (
        <form
          className="chat-input"
          onSubmit={(e) => {
            e.preventDefault()
            send(input)
          }}
        >
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                send(input)
              }
            }}
            placeholder="Pregunta lo que quieras…"
            aria-label="Tu pregunta"
          />
          <button type="submit" className="send" disabled={!input.trim() || streaming !== null} aria-label="Enviar">
            <ArrowUp />
          </button>
        </form>
      )}
    </div>
  )
}
