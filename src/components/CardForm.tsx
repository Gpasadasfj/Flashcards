import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState } from 'react'
import { db, type Card, type Deck } from '../db'
import { makeCard, isNew } from '../scheduler'
import { dueLabel } from '../format'
import { useSettings } from '../settings'
import { scoreCards } from '../score'
import { ChevronRight, Plus } from './Icons'
import { Switch, useAutoGrow, useToast } from './ui'

interface Props {
  deck: Deck
  card?: Card
  onDone: () => void
}

/** Formulario para crear o editar una tarjeta. Se usa en el editor y desde la sesión de estudio. */
export function CardForm({ deck, card, onDone }: Props) {
  const toast = useToast()
  const decks = useLiveQuery(() => db.decks.orderBy('createdAt').toArray(), []) ?? [deck]
  const settings = useSettings()
  const logs = useLiveQuery(() => (card ? db.logs.where('cardId').equals(card.id).toArray() : []), [card?.id])
  const score = card && logs ? scoreCards(logs, settings.scoreWindow).get(card.id) : undefined
  const [deckId, setDeckId] = useState(card?.deckId ?? deck.id)
  const [front, setFront] = useState(card?.front ?? '')
  const [back, setBack] = useState(card?.back ?? '')
  const [reverse, setReverse] = useState(false)
  const frontRef = useAutoGrow(front)
  const backRef = useAutoGrow(back)
  const lastFocused = useRef<'front' | 'back'>('front')
  const target = decks.find((d) => d.id === deckId) ?? deck
  const code = target.type === 'code'
  const canSave = front.trim() !== '' && back.trim() !== ''

  async function save(): Promise<boolean> {
    if (!canSave) return false
    const f = front.trim()
    const b = back.trim()
    if (card) {
      await db.transaction('rw', db.cards, db.logs, db.chats, async () => {
        await db.cards.update(card.id, { front: f, back: b, deckId })
        if (deckId !== card.deckId) {
          // Si cambia de mazo, su historial y su chat se van con ella.
          await db.logs.where('cardId').equals(card.id).modify({ deckId })
          await db.chats.where('cardId').equals(card.id).modify({ deckId })
        }
      })
    } else {
      const now = Date.now()
      const fresh = [makeCard(deckId, f, b, now)]
      if (reverse) fresh.push(makeCard(deckId, b, f, now + 1))
      await db.cards.bulkAdd(fresh)
    }
    return true
  }

  function insertCode() {
    const which = lastFocused.current
    const el = which === 'front' ? frontRef.current : backRef.current
    const value = which === 'front' ? front : back
    const set = which === 'front' ? setFront : setBack
    const pos = el?.selectionStart ?? value.length
    const block = `${pos > 0 && value[pos - 1] !== '\n' ? '\n' : ''}\`\`\`\n\n\`\`\`\n`
    const next = value.slice(0, pos) + block + value.slice(pos)
    set(next)
    requestAnimationFrame(() => {
      if (!el) return
      el.focus()
      const caret = pos + block.indexOf('\n\n') + 1
      el.setSelectionRange(caret, caret)
    })
  }

  async function remove() {
    if (!card || !confirm('¿Eliminar esta tarjeta? Se perderá su historial de repasos.')) return
    await db.transaction('rw', db.cards, db.logs, db.chats, async () => {
      await db.logs.where('cardId').equals(card.id).delete()
      await db.chats.delete(card.id)
      await db.cards.delete(card.id)
    })
    onDone()
  }

  return (
    <form
      className="screen has-bar"
      onSubmit={async (e) => {
        e.preventDefault()
        if (await save()) onDone()
      }}
    >
      <div className="navbar center">
        <button type="button" className="navlink" onClick={onDone}>
          Cancelar
        </button>
        <h1>{card ? 'Editar tarjeta' : 'Nueva tarjeta'}</h1>
        <button type="submit" className="navlink bold" disabled={!canSave}>
          Guardar
        </button>
      </div>

      <label className="row" style={{ marginTop: 12, borderRadius: 12 }}>
        <span style={{ flex: 'none' }}>Mazo</span>
        <span className="row-value" style={{ flex: 1, textAlign: 'right' }}>{target.name}</span>
        <ChevronRight />
        <select aria-label="Mazo" value={deckId} onChange={(e) => setDeckId(e.target.value)} style={{ position: 'absolute', inset: 0, opacity: 0, width: '100%' }}>
          {decks.map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </select>
      </label>

      <label className="section-title" htmlFor="front">Anverso · lo que se pregunta</label>
      <div className="field">
        <textarea
          id="front"
          ref={frontRef}
          rows={2}
          className={`front ${code ? 'mono' : ''}`}
          placeholder={code ? 'Pregunta. Usa ``` para un bloque de código' : 'Pregunta, palabra o concepto'}
          value={front}
          onFocus={() => (lastFocused.current = 'front')}
          onChange={(e) => setFront(e.target.value)}
          autoFocus={!card}
          autoCapitalize="sentences"
          spellCheck={!code}
        />
      </div>

      <label className="section-title" htmlFor="back">Reverso · la respuesta</label>
      <div className="field">
        <textarea
          id="back"
          ref={backRef}
          rows={4}
          className={code ? 'mono' : ''}
          placeholder="Respuesta, traducción o explicación"
          value={back}
          onFocus={() => (lastFocused.current = 'back')}
          onChange={(e) => setBack(e.target.value)}
          spellCheck={!code}
        />
      </div>

      {code && (
        <div style={{ display: 'flex', gap: 8, marginTop: 10, paddingLeft: 4 }}>
          <button type="button" className="chip accent" onMouseDown={(e) => e.preventDefault()} onClick={insertCode}>
            Insertar bloque de código
          </button>
        </div>
      )}

      {!card && (
        <>
          <div className="row" style={{ marginTop: 22, borderRadius: 12, cursor: 'default', paddingRight: 16 }}>
            <span id="rev" style={{ flex: 1 }}>Crear también la inversa</span>
            <Switch checked={reverse} onChange={setReverse} labelledBy="rev" />
          </div>
          <p className="footnote">Añade otra tarjeta con la respuesta delante y la pregunta detrás.</p>
        </>
      )}

      {card && (
        <p className="footnote" style={{ marginTop: 16 }}>
          {isNew(card) ? 'Aún no la has estudiado.' : `Próximo repaso: ${dueLabel(card.due).toLowerCase()} · ${card.reps} ${card.reps === 1 ? 'repaso' : 'repasos'}${card.lapses ? ` · ${card.lapses} ${card.lapses === 1 ? 'fallo' : 'fallos'}` : ''}`}
          {score && (
            <>
              <br />
              Puntuación: {score.pct} % ({score.hits} {score.hits === 1 ? 'acierto' : 'aciertos'} en {settings.scoreWindow > 0 && score.total === settings.scoreWindow ? `los últimos ${score.total} repasos` : score.total === 1 ? 'su único repaso' : `sus ${score.total} repasos`})
            </>
          )}
        </p>
      )}

      <div className="bottom-bar">
        <div className="inner">
          {card ? (
            <button type="button" className="btn plain" style={{ color: 'var(--danger)' }} onClick={remove}>
              Eliminar tarjeta
            </button>
          ) : (
            <button
              type="button"
              className="btn tinted"
              disabled={!canSave}
              onClick={async () => {
                if (!(await save())) return
                toast(reverse ? 'Guardadas 2 tarjetas' : 'Tarjeta guardada')
                setFront('')
                setBack('')
                frontRef.current?.focus()
              }}
            >
              <Plus />
              Guardar y añadir otra
            </button>
          )}
        </div>
      </div>
    </form>
  )
}
