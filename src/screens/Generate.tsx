import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { db, DECK_TYPES, type DeckType } from '../db'
import { makeCard } from '../scheduler'
import { MODELS, useSettings } from '../settings'
import { normalizeFront } from '../format'
import { CardContent } from '../components/CardContent'
import { CheckCircle, ChevronLeft, ChevronRight, Clipboard, Refresh, Sparkles } from '../components/Icons'
import { Segmented, useAutoGrow, useToast } from '../components/ui'

interface Proposal {
  front: string
  back: string
  on: boolean
  dup: boolean
}

const COST_HINT: Record<string, string> = {
  'claude-haiku-5-5': 'menos de 1 céntimo',
  'claude-sonnet-5-5': 'unos 3 céntimos',
  'claude-opus-5-5': 'unos 6 céntimos',
}

export default function Generate() {
  const { deckId = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const settings = useSettings()
  const decks = useLiveQuery(() => db.decks.orderBy('createdAt').toArray(), [])
  const [targetId, setTargetId] = useState(deckId)
  const target = decks?.find((d) => d.id === targetId)
  const existing = useLiveQuery(() => db.cards.where('deckId').equals(targetId).toArray(), [targetId])

  const [text, setText] = useState('')
  const [count, setCount] = useState<number>(0)
  const [type, setType] = useState<DeckType | null>(null)
  const [hint, setHint] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [proposals, setProposals] = useState<Proposal[] | null>(null)
  const [editing, setEditing] = useState<number | null>(null)
  const textRef = useAutoGrow(text)

  useEffect(() => {
    if (target && type === null) setType(target.type)
  }, [target, type])

  if (!decks) return <div className="screen" />
  if (!target) {
    return (
      <div className="screen">
        <div className="empty"><h2>No se encuentra el mazo</h2><Link className="btn plain" to="/">Volver</Link></div>
      </div>
    )
  }

  const cardType = type ?? target.type
  const model = MODELS.find((m) => m.id === settings.model) ?? MODELS[0]
  const hasKey = settings.apiKey.trim() !== ''

  async function run() {
    if (!text.trim() || !target) return
    setLoading(true)
    setError(null)
    try {
      // El SDK de Claude se carga solo cuando hace falta, para que la app arranque rápido.
      const { generateCards } = await import('../ai')
      const cards = await generateCards({
        apiKey: settings.apiKey,
        model: settings.model,
        text: text.trim(),
        type: cardType,
        count: count || null,
        hint,
        deckName: target.name,
        existingFronts: (existing ?? []).map((c) => c.front),
      })
      if (!cards.length) throw new Error('Claude no ha encontrado nada que convertir en tarjetas en este texto.')
      const known = new Set((existing ?? []).map((c) => normalizeFront(c.front)))
      setProposals(cards.map((c) => ({ ...c, dup: known.has(normalizeFront(c.front)), on: !known.has(normalizeFront(c.front)) })))
      setEditing(null)
      window.scrollTo(0, 0)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron generar las tarjetas')
    } finally {
      setLoading(false)
    }
  }

  async function paste() {
    try {
      const t = await navigator.clipboard.readText()
      if (t) setText((prev) => (prev ? `${prev}\n${t}` : t))
    } catch {
      toast('Mantén pulsado el recuadro y elige «Pegar»')
      textRef.current?.focus()
    }
  }

  async function addSelected() {
    if (!proposals || !target) return
    const chosen = proposals.filter((p) => p.on && p.front.trim() && p.back.trim())
    const now = Date.now()
    await db.cards.bulkAdd(chosen.map((p, i) => makeCard(target.id, p.front.trim(), p.back.trim(), now + i)))
    toast(chosen.length === 1 ? '1 tarjeta añadida' : `${chosen.length} tarjetas añadidas`)
    navigate(`/mazo/${target.id}`, { replace: true })
  }

  if (proposals) {
    const n = proposals.filter((p) => p.on).length
    const dups = proposals.filter((p) => p.dup).length
    const update = (i: number, patch: Partial<Proposal>) => setProposals((ps) => ps!.map((p, j) => (j === i ? { ...p, ...patch } : p)))
    return (
      <div className="screen has-bar" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 140px)' }}>
        <div className="navbar">
          <button className="navlink back" onClick={() => setProposals(null)}><ChevronLeft />Texto</button>
          <button className="navlink" style={{ gap: 5 }} onClick={run} disabled={loading}>
            {loading ? 'Generando…' : <><Refresh />Regenerar</>}
          </button>
        </div>
        <h1 className="title2">{proposals.length === 1 ? '1 tarjeta propuesta' : `${proposals.length} tarjetas propuestas`}</h1>
        <p className="subtitle" style={{ marginTop: 2 }}>
          Toca una para editarla.{dups > 0 && ' Las que ya tenías vienen desmarcadas.'}
        </p>
        {error && <div className="error-box" role="alert">{error}</div>}

        <ul className="group" style={{ marginTop: 16, ['--sep-inset' as string]: '50px' }}>
          {proposals.map((p, i) => (
            <li key={i} style={{ display: 'flex', alignItems: 'flex-start', paddingLeft: 6, position: 'relative' }} className={i > 0 ? 'row-sep' : undefined}>
              <button
                aria-label={p.on ? `Quitar ${p.front}` : `Incluir ${p.front}`}
                aria-pressed={p.on}
                onClick={() => update(i, { on: !p.on })}
                style={{ flex: 'none', width: 44, height: 44, marginTop: 6, border: 0, background: 'none', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
              >
                <CheckCircle on={p.on} />
              </button>
              {editing === i ? (
                <div style={{ flex: 1, minWidth: 0, padding: '10px 16px 12px 0', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <EditBox value={p.front} label="Anverso" bold mono={cardType === 'code'} onChange={(v) => update(i, { front: v })} />
                  <EditBox value={p.back} label="Reverso" mono={cardType === 'code'} onChange={(v) => update(i, { back: v })} />
                  <button className="chip accent" style={{ alignSelf: 'flex-start' }} onClick={() => setEditing(null)}>Listo</button>
                </div>
              ) : (
                <button
                  onClick={() => setEditing(i)}
                  style={{ flex: 1, minWidth: 0, textAlign: 'left', border: 0, background: 'none', padding: '10px 16px 10px 6px', cursor: 'pointer', opacity: p.on ? 1 : 0.55, display: 'flex', flexDirection: 'column', gap: 2 }}
                >
                  <CardContent text={p.front} />
                  <CardContent text={p.back} className="row-sub15" />
                  {p.dup && <span style={{ marginTop: 2, fontSize: 13, fontWeight: 600, color: 'var(--orange-text)' }}>Ya está en el mazo</span>}
                </button>
              )}
            </li>
          ))}
        </ul>

        <div className="bottom-bar">
          <div className="inner">
            <button className="btn primary" disabled={n === 0} onClick={addSelected}>
              {n === 0 ? 'Ninguna seleccionada' : n === 1 ? 'Añadir 1 tarjeta' : `Añadir ${n} tarjetas`}
            </button>
            <p className="bar-note ellipsis">Se añadirán como nuevas a {target.name}</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="screen has-bar" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 140px)' }}>
      <div className="navbar center">
        <button className="navlink" onClick={() => navigate(`/mazo/${deckId}`)}>Cancelar</button>
        <h1>Generar con IA</h1>
        <span />
      </div>

      {!hasKey && (
        <Link to="/ajustes/clave" className="row" style={{ marginTop: 12, borderRadius: 12, background: 'var(--accent-soft)', color: 'var(--accent-soft-text)' }}>
          <span className="row-main">
            <span style={{ fontWeight: 600 }}>Configura tu clave de Claude</span>
            <span style={{ fontSize: 13, lineHeight: '18px' }}>La necesitas para generar tarjetas. Se guarda solo en este dispositivo.</span>
          </span>
          <ChevronRight />
        </Link>
      )}

      <label className="row" style={{ marginTop: 12, borderRadius: 12 }}>
        <span style={{ flex: 'none' }}>Mazo</span>
        <span className="row-value" style={{ flex: 1, textAlign: 'right' }}>{target.name}</span>
        <ChevronRight />
        <select
          aria-label="Mazo"
          value={targetId}
          onChange={(e) => {
            setTargetId(e.target.value)
            setType(null)
          }}
          style={{ position: 'absolute', inset: 0, opacity: 0 }}
        >
          {decks.map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </select>
      </label>

      <div className="section-title">
        <label htmlFor="src">Texto</label>
        <span className="tnum">{text.length.toLocaleString('es-ES')} caracteres</span>
      </div>
      <div className="field" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <textarea
          id="src"
          ref={textRef}
          rows={7}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={cardType === 'code' ? 'Pega aquí código, documentación o tus apuntes de programación' : 'Pega aquí tus apuntes, un artículo o una lista de palabras'}
          style={{ fontSize: 16, maxHeight: '45dvh', overflowY: 'auto' }}
        />
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="chip accent" onClick={paste}><Clipboard />Pegar</button>
          {text && <button className="chip" onClick={() => setText('')}>Borrar</button>}
        </div>
      </div>

      <h2 className="section-title">Opciones</h2>
      <div className="group">
        <div style={{ padding: '11px 16px', display: 'flex', flexDirection: 'column', gap: 9 }}>
          <span>Número de tarjetas</span>
          <Segmented label="Número de tarjetas" value={count} onChange={setCount} options={[{ value: 0, label: 'Auto' }, { value: 10, label: '10' }, { value: 20, label: '20' }, { value: 30, label: '30' }]} />
        </div>
        <label className="row row-sep">
          <span style={{ flex: 'none' }}>Tipo</span>
          <span className="row-value" style={{ flex: 1, textAlign: 'right' }}>{DECK_TYPES.find((t) => t.id === cardType)?.label}</span>
          <ChevronRight />
          <select aria-label="Tipo de tarjeta" value={cardType} onChange={(e) => setType(e.target.value as DeckType)} style={{ position: 'absolute', inset: 0, opacity: 0 }}>
            {DECK_TYPES.map((t) => (
              <option key={t.id} value={t.id}>{t.label}</option>
            ))}
          </select>
        </label>
        <label className="row row-sep" style={{ cursor: 'text' }}>
          <input value={hint} onChange={(e) => setHint(e.target.value)} placeholder="Indicaciones (opcional): «añade un ejemplo»" style={{ flex: 1, minWidth: 0, border: 0, background: 'none', outline: 'none', padding: 0, fontSize: 17 }} />
        </label>
      </div>

      {error && <div className="error-box" role="alert">{error}</div>}

      <div className="bottom-bar">
        <div className="inner">
          <button className="btn primary" disabled={!hasKey || !text.trim() || loading} onClick={run}>
            {loading ? (
              <>
                <span className="spinner" aria-hidden="true" />
                Generando tarjetas…
              </>
            ) : (
              <>
                <Sparkles color="#fff" />
                Generar tarjetas
              </>
            )}
          </button>
          <p className="bar-note">
            Claude {model.label} con tu clave · {COST_HINT[model.id]}
          </p>
        </div>
      </div>
    </div>
  )
}

function EditBox({ value, onChange, label, bold, mono }: { value: string; onChange: (v: string) => void; label: string; bold?: boolean; mono?: boolean }) {
  const ref = useAutoGrow(value)
  return (
    <textarea
      ref={ref}
      aria-label={label}
      value={value}
      rows={1}
      onChange={(e) => onChange(e.target.value)}
      style={{
        width: '100%',
        border: 0,
        borderRadius: 8,
        background: 'var(--fill)',
        padding: '8px 10px',
        resize: 'none',
        outline: 'none',
        fontSize: mono ? 14 : 16,
        lineHeight: mono ? '20px' : '21px',
        fontWeight: bold ? 600 : 400,
        fontFamily: mono ? "ui-monospace, 'SF Mono', Menlo, monospace" : undefined,
      }}
    />
  )
}
