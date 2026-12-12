import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { isTest, type Card, type Deck } from '../db'
import { chatAboutCard, type ChatHistory } from '../ai'
import { useSettings } from '../settings'
import { CardContent, plainPreview } from './CardContent'
import { ArrowUp, Copy } from './Icons'
import { useAutoGrow, useToast } from './ui'

const SUGGESTIONS_HIDDEN = ['Dame una pista', '¿Con qué lo puedo relacionar?', 'Dame contexto']
const SUGGESTIONS_REVEALED = ['Explícamelo de otra forma', 'Dame un ejemplo', '¿Cómo lo recuerdo?']

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Respaldo para navegadores sin permiso de portapapeles.
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  }
}

function textOf(m: ChatHistory[number]): string {
  if (typeof m.content === 'string') return m.content
  return m.content.map((b) => (b.type === 'text' ? b.text : '')).join('')
}

export function CardChat({ card, deck, revealed, flipped = false, history, onHistory, onAppend, onClose }: {
  card: Card
  /** La tarjeta se está estudiando al revés (se ve el reverso y se responde con el anverso). */
  flipped?: boolean
  deck: Deck
  revealed: boolean
  history: ChatHistory
  onHistory: (h: ChatHistory) => void
  /** Añade el texto al final de la respuesta de la tarjeta. */
  onAppend: (text: string) => Promise<void>
  onClose: () => void
}) {
  const s = useSettings()
  const toast = useToast()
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
      const done = await chatAboutCard(
        { apiKey: s.apiKey, model: s.model, history: next, signal: ctrl.signal, card: { deckName: deck.name, type: deck.type, front: flipped ? card.back : card.front, back: flipped ? card.front : card.back, options: isTest(card) ? card.options : undefined, correct: card.correct, explanation: card.explanation, revealed } },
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

  async function copy(text: string, what: string) {
    toast((await copyText(text)) ? `${what} copiado` : 'No se pudo copiar')
  }

  async function append(text: string) {
    await onAppend(text)
    toast(isTest(card) ? 'Añadido a la explicación de la tarjeta' : 'Añadido a la respuesta de la tarjeta')
  }

  const transcript = history.map((m) => `${m.role === 'user' ? 'Tú' : 'Claude'}: ${textOf(m).trim()}`).join('\n\n')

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
        <span className="chat-context-text">{plainPreview(flipped ? card.back : card.front)}</span>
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
            {history.map((m, i) => {
              const text = textOf(m).trim()
              if (m.role === 'user') return <div key={i} className="bubble user">{text}</div>
              const added = (isTest(card) ? (card.explanation ?? '') : card.back).includes(text)
              return (
                <div key={i} className="bubble-wrap">
                  <div className="bubble assistant">
                    <CardContent text={text} />
                  </div>
                  <div className="bubble-actions">
                    <button className="chip small" onClick={() => copy(text, 'Mensaje')}>
                      <Copy /> Copiar
                    </button>
                    <button className="chip small accent" disabled={added || streaming !== null} onClick={() => append(text)}>
                      {isTest(card) ? (added ? '✓ En la explicación' : '+ Añadir a la explicación') : added ? '✓ En la respuesta' : '+ Añadir a la respuesta'}
                    </button>
                  </div>
                </div>
              )
            })}
            {streaming !== null && (
              <div className="bubble assistant">
                {streaming ? <CardContent text={streaming} /> : <span className="typing" aria-label="Claude está escribiendo"><i /><i /><i /></span>}
              </div>
            )}
            {error && <div className="error-box" role="alert">{error}</div>}
            {history.length > 1 && streaming === null && (
              <button className="chip small" style={{ alignSelf: 'center', marginTop: 4 }} onClick={() => copy(transcript, 'Chat')}>
                <Copy /> Copiar todo el chat
              </button>
            )}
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
