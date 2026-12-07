import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { db, DECK_COLORS, DECK_TYPES, newId, type DeckType } from '../db'
import { DeckGlyph } from '../components/Icons'

/** Crear un mazo o editar su nombre, tipo y color. */
export default function DeckForm() {
  const { deckId } = useParams()
  const navigate = useNavigate()
  const existing = useLiveQuery(() => (deckId ? db.decks.get(deckId) : undefined), [deckId])
  const deckCount = useLiveQuery(() => db.decks.count(), []) ?? 0
  const [name, setName] = useState('')
  const [type, setType] = useState<DeckType>('qa')
  const [color, setColor] = useState<string | null>(null)

  useEffect(() => {
    if (existing) {
      setName(existing.name)
      setType(existing.type)
      setColor(existing.color)
    }
  }, [existing])

  const chosenColor = color ?? DECK_COLORS[deckCount % DECK_COLORS.length]
  const back = deckId ? `/mazo/${deckId}` : '/'

  async function save() {
    const trimmed = name.trim()
    if (!trimmed) return
    if (existing) {
      await db.decks.update(existing.id, { name: trimmed, type, color: chosenColor })
      navigate(back, { replace: true })
    } else {
      const id = newId()
      await db.decks.add({ id, name: trimmed, type, color: chosenColor, createdAt: Date.now() })
      navigate(`/mazo/${id}`, { replace: true })
    }
  }

  return (
    <form
      className="screen"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <div className="navbar center">
        <button type="button" className="navlink" onClick={() => navigate(back)}>
          Cancelar
        </button>
        <h1>{deckId ? 'Editar mazo' : 'Nuevo mazo'}</h1>
        <button type="submit" className="navlink bold" disabled={!name.trim()}>
          {deckId ? 'Guardar' : 'Crear'}
        </button>
      </div>

      <div style={{ display: 'flex', justifyContent: 'center', marginTop: 20 }}>
        <span className="deck-icon" style={{ width: 72, height: 72, background: chosenColor }}>
          <DeckGlyph type={type} size={36} />
        </span>
      </div>

      <label className="section-title" htmlFor="deck-name">Nombre</label>
      <div className="field">
        <input id="deck-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Por ejemplo: Inglés — Vocabulario B2" autoFocus={!deckId} enterKeyHint="done" />
      </div>

      <h2 className="section-title">Tipo</h2>
      <div className="group" role="radiogroup" aria-label="Tipo de mazo">
        {DECK_TYPES.map((t) => (
          <button key={t.id} type="button" role="radio" aria-checked={type === t.id} className="row" onClick={() => setType(t.id)}>
            <span className="row-main">
              <span className="row-title">{t.label}</span>
              <span className="row-sub">{t.hint}</span>
            </span>
            {type === t.id && (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
            )}
          </button>
        ))}
      </div>

      <h2 className="section-title">Color</h2>
      <div className="group" role="radiogroup" aria-label="Color" style={{ display: 'flex', flexWrap: 'wrap', gap: 14, padding: 16, justifyContent: 'space-between' }}>
        {DECK_COLORS.map((c) => (
          <button key={c} type="button" role="radio" aria-checked={c === chosenColor} aria-label={`Color ${c}`} className="color-swatch" style={{ background: c }} onClick={() => setColor(c)} />
        ))}
      </div>
    </form>
  )
}
