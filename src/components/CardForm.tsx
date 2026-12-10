import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState } from 'react'
import { db, isTest, type Card, type CardKind, type Deck } from '../db'
import { makeCard, isNew } from '../scheduler'
import { dueLabel } from '../format'
import { useSettings } from '../settings'
import { scoreCards } from '../score'
import { Plus } from './Icons'
import { Segmented, Switch, useAutoGrow, useToast } from './ui'
import { Picker } from './Picker'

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
  const [kind, setKind] = useState<CardKind>(card && isTest(card) ? 'test' : 'basic')
  // En las de test, este campo es la explicación (opcional); el reverso es la opción correcta.
  const [back, setBack] = useState((card && isTest(card) ? card.explanation : card?.back) ?? '')
  const [options, setOptions] = useState<string[]>(card?.options?.length === 4 ? card.options : ['', '', '', ''])
  const [correct, setCorrect] = useState<number | null>(card && isTest(card) ? (card.correct ?? null) : null)
  const [reverse, setReverse] = useState(false)
  const frontRef = useAutoGrow(front)
  const backRef = useAutoGrow(back)
  const lastFocused = useRef<'front' | 'back'>('front')
  const target = decks.find((d) => d.id === deckId) ?? deck
  const code = target.type === 'code'
  const test = kind === 'test'
  const canSave = front.trim() !== '' && (test ? options.every((o) => o.trim() !== '') && correct !== null : back.trim() !== '')
  const missing = !test || canSave ? '' : !front.trim() ? 'Escribe la pregunta' : options.some((o) => !o.trim()) ? 'Rellena las 4 respuestas' : 'Marca cuál es la correcta'

  /** Campos según el tipo; en las normales se quitan los de test (undefined borra el campo). */
  function fields(): Partial<Card> {
    const f = front.trim()
    if (!test) return { front: f, back: back.trim(), kind: undefined, options: undefined, correct: undefined, explanation: undefined }
    const opts = options.map((o) => o.trim())
    return { front: f, back: opts[correct!], kind: 'test', options: opts, correct: correct!, explanation: back.trim() || undefined }
  }

  async function save(): Promise<boolean> {
    if (!canSave) return false
    const f = front.trim()
    const b = back.trim()
    if (card) {
      await db.transaction('rw', db.cards, db.logs, db.chats, async () => {
        await db.cards.update(card.id, { ...fields(), deckId })
        if (deckId !== card.deckId) {
          // Si cambia de mazo, su historial y su chat se van con ella.
          await db.logs.where('cardId').equals(card.id).modify({ deckId })
          await db.chats.where('cardId').equals(card.id).modify({ deckId })
        }
      })
    } else {
      const now = Date.now()
      const fresh = [{ ...makeCard(deckId, f, b, now), ...fields() }]
      if (reverse && !test) fresh.push(makeCard(deckId, b, f, now + 1))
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

      <Picker
        style={{ marginTop: 12, borderRadius: 12 }}
        label="Mazo"
        ariaLabel="Mazo"
        value={deckId}
        options={decks.map((d) => ({ value: d.id, label: d.name }))}
        onChange={setDeckId}
      />

      <div style={{ marginTop: 16 }}>
        <Segmented
          label="Tipo de tarjeta"
          value={kind}
          options={[
            { value: 'basic', label: 'Normal' },
            { value: 'test', label: 'Test' },
          ]}
          onChange={setKind}
        />
      </div>

      <label className="section-title" htmlFor="front">{test ? 'Pregunta' : 'Anverso · lo que se pregunta'}</label>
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

      {test && (
        <>
          <h2 className="section-title">Respuestas · marca la correcta</h2>
          <div className="group" role="radiogroup" aria-label="Respuesta correcta">
            {options.map((o, i) => (
              <div key={i} className="row test-edit">
                <button
                  type="button"
                  role="radio"
                  aria-checked={correct === i}
                  aria-label={`Marcar la respuesta ${'ABCD'[i]} como correcta`}
                  className={`test-radio${correct === i ? ' on' : ''}`}
                  onClick={() => setCorrect(i)}
                >
                  {correct === i ? '✓' : 'ABCD'[i]}
                </button>
                <input
                  value={o}
                  onChange={(e) => setOptions((all) => all.map((x, j) => (j === i ? e.target.value : x)))}
                  placeholder={`Respuesta ${'ABCD'[i]}`}
                  aria-label={`Respuesta ${'ABCD'[i]}`}
                  className={code ? 'mono' : ''}
                  spellCheck={!code}
                />
              </div>
            ))}
          </div>
          <p className="footnote">Al estudiar, las respuestas salen en un orden distinto cada vez.</p>
        </>
      )}

      <label className="section-title" htmlFor="back">{test ? 'Explicación · opcional' : 'Reverso · la respuesta'}</label>
      <div className="field">
        <textarea
          id="back"
          ref={backRef}
          rows={test ? 3 : 4}
          className={code ? 'mono' : ''}
          placeholder={test ? 'Por qué es esa la respuesta. Se muestra al responder' : 'Respuesta, traducción o explicación'}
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

      {missing && <p className="footnote" style={{ color: 'var(--orange-text)' }}>{missing}.</p>}

      {!card && !test && (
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
                toast(reverse && !test ? 'Guardadas 2 tarjetas' : 'Tarjeta guardada')
                setFront('')
                setBack('')
                setOptions(['', '', '', ''])
                setCorrect(null)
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
