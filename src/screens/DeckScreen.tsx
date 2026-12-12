import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { CARD_SIDES, db, isTest, STUDY_ORDERS } from '../db'
import { countDeck, newStartedToday } from '../queue'
import { isDue, isNew } from '../scheduler'
import { useSettings } from '../settings'
import { dueLabel } from '../format'
import { ChevronLeft, More, Plus, Search, Sparkles } from '../components/Icons'
import { plainPreview } from '../components/CardContent'
import { deckScore, scoreCards, scoreTone } from '../score'
import { ActionSheet, Switch } from '../components/ui'
import { Picker } from '../components/Picker'
import { pathOf } from '../folders'

export default function DeckScreen() {
  const { deckId = '' } = useParams()
  const navigate = useNavigate()
  const settings = useSettings()
  const [query, setQuery] = useState('')
  const [menu, setMenu] = useState(false)
  const deck = useLiveQuery(async () => (await db.decks.get(deckId)) ?? null, [deckId])
  const cards = useLiveQuery(() => db.cards.where('deckId').equals(deckId).toArray(), [deckId])
  const folders = useLiveQuery(() => db.folders.toArray(), [])
  const startedToday = useLiveQuery(() => newStartedToday(), [cards]) ?? 0
  const logs = useLiveQuery(() => (cards ? db.logs.where('cardId').anyOf(cards.map((c) => c.id)).toArray() : []), [cards])
  const scores = useMemo(() => scoreCards(logs ?? [], settings.scoreWindow), [logs, settings.scoreWindow])

  const now = Date.now()
  const sorted = useMemo(() => {
    if (!cards) return []
    const rank = (c: (typeof cards)[number]) => (isDue(c, now) ? 0 : isNew(c) ? 1 : 2)
    return [...cards].sort((a, b) => rank(a) - rank(b) || (rank(a) === 1 ? a.createdAt - b.createdAt : a.due - b.due))
  }, [cards, now])

  if (deck === null) {
    return (
      <div className="screen">
        <div className="navbar">
          <Link className="navlink back" to="/"><ChevronLeft />Hoy</Link>
        </div>
        <div className="empty"><h2>Este mazo ya no existe</h2></div>
      </div>
    )
  }
  if (!deck || !cards || !folders) return <div className="screen" />

  const folder = folders.find((f) => f.id === deck.folderId)
  const back = folder ? `/carpeta/${folder.id}` : '/'
  const folderOptions = [
    { value: '', label: 'Ninguna', hint: 'En la pantalla de inicio' },
    ...folders
      .map((f) => ({ value: f.id, label: f.name, hint: pathOf(folders, f.id).map((x) => x.name).join(' › ') }))
      .sort((a, b) => a.hint.localeCompare(b.hint, 'es', { numeric: true, sensitivity: 'base' })),
  ]

  const counts = countDeck(cards, Math.max(0, settings.newPerDay - startedToday), now)
  const pending = counts.due + counts.newToday
  const overall = deckScore(scores, cards.map((c) => c.id))
  const order = deck.order ?? settings.order
  const q = query.trim().toLowerCase()
  const visible = q ? sorted.filter((c) => c.front.toLowerCase().includes(q) || c.back.toLowerCase().includes(q)) : sorted

  async function deleteDeck() {
    if (!confirm(`¿Borrar el mazo «${deck!.name}» y sus ${cards!.length} tarjetas? No se puede deshacer.`)) return
    await db.transaction('rw', db.decks, db.cards, db.logs, db.chats, async () => {
      await db.cards.where('deckId').equals(deckId).delete()
      await db.chats.where('deckId').equals(deckId).delete()
      await db.logs.where('deckId').equals(deckId).delete()
      await db.decks.delete(deckId)
    })
    navigate(back, { replace: true })
  }

  return (
    <div className="screen">
      <div className="navbar">
        <Link className="navlink back" to={back}><ChevronLeft />{folder ? folder.name : 'Hoy'}</Link>
        <button className="iconbtn" aria-label="Más opciones del mazo" style={{ marginRight: -8 }} onClick={() => setMenu(true)}>
          <More />
        </button>
      </div>

      <h1 className="large-title">{deck.name}</h1>

      <dl className="stats">
        <div><dd style={{ color: 'var(--accent)' }}>{counts.due}</dd><dt>Por repasar</dt></div>
        <div><dd style={{ color: 'var(--orange-text)' }}>{counts.newCount}</dd><dt>Nuevas</dt></div>
        <div><dd>{counts.learned}</dd><dt>Aprendidas</dt></div>
        <div><dd>{counts.total}</dd><dt>Total</dt></div>
      </dl>

      {pending === 0 && cards.length > 0 ? (
        <button className="btn tinted" style={{ marginTop: 12 }} onClick={() => navigate(`/estudiar/${deckId}?extra=1`)}>
          Al día · Seguir repasando
        </button>
      ) : (
        <button className="btn primary" style={{ marginTop: 12 }} disabled={pending === 0} onClick={() => navigate(`/estudiar/${deckId}`)}>
          {pending === 0 ? 'Nada pendiente hoy' : pending === 1 ? 'Estudiar 1 tarjeta' : `Estudiar ${pending} tarjetas`}
        </button>
      )}

      <div style={{ marginTop: 10, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        <Link className="btn plain" to={`/mazo/${deckId}/tarjeta/nueva`} style={{ fontSize: 16, gap: 7 }}>
          <Plus />
          Añadir tarjeta
        </Link>
        <Link className="btn tinted" to={`/mazo/${deckId}/generar`} style={{ fontSize: 16, gap: 7 }}>
          <Sparkles color="var(--accent)" />
          Generar con IA
        </Link>
      </div>

      {cards.length > 0 && (
        <div className="group" style={{ marginTop: 22 }}>
          <div className="row" style={{ cursor: 'default', paddingRight: 16 }}>
            <span className="row-main">
              <span className="row-title">Puntuación del mazo</span>
              <span className="row-sub">
                {overall
                  ? `Media de ${overall.cards} ${overall.cards === 1 ? 'tarjeta estudiada' : 'tarjetas estudiadas'}${overall.cards < cards.length ? ` de ${cards.length}` : ''}`
                  : 'Aún no has estudiado ninguna tarjeta'}
              </span>
            </span>
            {overall && <span className={`score big ${scoreTone(overall.pct)} tnum`}>{overall.pct} %</span>}
          </div>
          <Picker
            className="row-sep"
            label="Orden"
            ariaLabel="Orden de las tarjetas al estudiar"
            value={order}
            options={STUDY_ORDERS.map((o) => ({ value: o.id, label: o.label, hint: o.hint }))}
            onChange={(v) => db.decks.update(deckId, { order: v })}
          />
          <Picker
            className="row-sep"
            label="Mostrar"
            ariaLabel="Qué cara sale primero al estudiar"
            value={deck.side ?? 'front'}
            options={CARD_SIDES.map((o) => ({ value: o.id, label: o.label, hint: o.hint }))}
            onChange={(v) => db.decks.update(deckId, { side: v === 'front' ? undefined : v })}
          />
          {folders.length > 0 && (
            <Picker
              className="row-sep"
              label="Carpeta"
              ariaLabel="Carpeta del mazo"
              value={deck.folderId ?? ''}
              options={folderOptions}
              onChange={(v) => db.decks.update(deckId, { folderId: v || undefined })}
            />
          )}
          <div className="row row-sep" style={{ cursor: 'default', paddingRight: 16 }}>
            <span className="row-main">
              <span id="daily" className="row-title">En el repaso diario</span>
              <span className="row-sub">{deck.paused ? 'En pausa: solo lo estudias desde aquí' : 'Sus tarjetas entran en «Hoy»'}</span>
            </span>
            <Switch checked={!deck.paused} onChange={(on) => db.decks.update(deckId, { paused: on ? undefined : true })} labelledBy="daily" />
          </div>
        </div>
      )}

      {cards.length > 0 ? (
        <>
          <label className="search" style={{ marginTop: 22 }}>
            <Search />
            <input type="search" placeholder={`Buscar en ${cards.length} ${cards.length === 1 ? 'tarjeta' : 'tarjetas'}`} aria-label="Buscar tarjetas" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>

          <h2 className="section-title">Tarjetas</h2>
          {visible.length === 0 ? (
            <p className="footnote" style={{ textAlign: 'center' }}>Ninguna tarjeta contiene «{query}».</p>
          ) : (
            <ul className="group">
              {visible.map((c) => {
                const due = isDue(c, now)
                const fresh = isNew(c)
                const score = scores.get(c.id)
                return (
                  <li key={c.id}>
                    <Link className="row" to={`/mazo/${deckId}/tarjeta/${c.id}`} style={{ paddingRight: 16 }}>
                      <span className="row-main">
                        <span className="row-title ellipsis">{plainPreview(c.front)}</span>
                        <span className="row-sub15 ellipsis">{isTest(c) ? `Test · ✓ ${plainPreview(c.back)}` : plainPreview(c.back)}</span>
                      </span>
                      <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3 }}>
                        <span style={{ fontSize: 15, fontWeight: due || fresh ? 600 : 400, color: due ? 'var(--accent)' : fresh ? 'var(--orange-text)' : 'var(--label-2)', whiteSpace: 'nowrap' }}>
                          {fresh ? 'Nueva' : due ? 'Hoy' : dueLabel(c.due, now)}
                        </span>
                        {score && (
                          <span className={`score ${scoreTone(score.pct)} tnum`} aria-label={`${score.pct} % de aciertos en los últimos ${score.total} repasos`}>
                            {score.pct} %
                          </span>
                        )}
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      ) : (
        <div className="empty" style={{ marginTop: 32 }}>
          <h2>Mazo vacío</h2>
          <p>Añade tarjetas a mano o pega un texto y deja que Claude las genere por ti.</p>
        </div>
      )}

      {menu && (
        <ActionSheet
          title={deck.name}
          onClose={() => setMenu(false)}
          actions={[
            { label: 'Editar mazo', onSelect: () => navigate(`/mazo/${deckId}/editar`) },
            { label: 'Borrar mazo', danger: true, onSelect: deleteDeck },
          ]}
        />
      )}
    </div>
  )
}
