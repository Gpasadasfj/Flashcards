import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { db } from '../db'
import { countDeck, newStartedToday } from '../queue'
import { useSettings } from '../settings'
import { nextReviewPhrase, plural } from '../format'
import { scoreCards } from '../score'
import { createFolder, decksIn, deleteFolder, pathOf } from '../folders'
import { DeckList } from '../components/DeckList'
import { ChevronLeft, FolderPlus, More, PlusCircle } from '../components/Icons'
import { ActionSheet, NameSheet, useToast } from '../components/ui'

export default function FolderScreen() {
  const { folderId = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const settings = useSettings()
  const [menu, setMenu] = useState(false)
  const [naming, setNaming] = useState<'new' | 'rename' | null>(null)
  const folders = useLiveQuery(() => db.folders.toArray(), [])
  const decks = useLiveQuery(() => db.decks.orderBy('createdAt').toArray(), [])
  const cards = useLiveQuery(() => db.cards.toArray(), [])
  const startedToday = useLiveQuery(() => newStartedToday(), [cards]) ?? 0
  const logs = useLiveQuery(() => db.logs.toArray(), [cards])
  const scores = useMemo(() => scoreCards(logs ?? [], settings.scoreWindow), [logs, settings.scoreWindow])

  if (!folders || !decks || !cards) return <div className="screen" />
  const folder = folders.find((f) => f.id === folderId)
  if (!folder) {
    return (
      <div className="screen">
        <div className="navbar">
          <Link className="navlink back" to="/"><ChevronLeft />Hoy</Link>
        </div>
        <div className="empty"><h2>Esta carpeta ya no existe</h2></div>
      </div>
    )
  }

  const path = pathOf(folders, folderId)
  const parent = path.length > 1 ? path[path.length - 2] : null
  const back = parent ? `/carpeta/${parent.id}` : '/'
  const newAvailable = Math.max(0, settings.newPerDay - startedToday)
  const inside = decksIn(folders, decks, folderId)
  const activeIds = new Set(inside.filter((d) => !d.paused).map((d) => d.id))
  const activeCards = cards.filter((c) => activeIds.has(c.deckId))
  const counts = countDeck(activeCards, newAvailable)
  const pending = counts.due + counts.newToday
  const empty = !inside.length && !folders.some((f) => f.parentId === folderId)

  async function remove() {
    const n = inside.length
    const where = parent ? `«${parent.name}»` : 'Inicio'
    const msg = n || folders!.some((f) => f.parentId === folderId)
      ? `¿Borrar la carpeta «${folder!.name}»? Su contenido no se borra: pasa a ${where}.`
      : `¿Borrar la carpeta «${folder!.name}»?`
    if (!confirm(msg)) return
    await deleteFolder(folderId)
    navigate(back, { replace: true })
  }

  return (
    <div className="screen has-bar">
      <div className="navbar">
        <Link className="navlink back" to={back}><ChevronLeft />{parent ? parent.name : 'Hoy'}</Link>
        <button className="iconbtn" aria-label="Más opciones de la carpeta" style={{ marginRight: -8 }} onClick={() => setMenu(true)}>
          <More />
        </button>
      </div>

      <h1 className="large-title">{folder.name}</h1>
      {path.length > 1 && <p className="subtitle ellipsis">{['Inicio', ...path.slice(0, -1).map((f) => f.name)].join(' › ')}</p>}

      {activeCards.length > 0 && (
        <section aria-label="Repaso de la carpeta" className="today">
          <p className="today-title tnum">{pending > 0 ? plural(pending, 'tarjeta para hoy', 'tarjetas para hoy') : 'Todo al día'}</p>
          <p className="subtitle">
            {pending > 0
              ? `${plural(counts.due, 'repaso', 'repasos')}${counts.newToday ? ` y ${plural(counts.newToday, 'nueva', 'nuevas')}` : ''} en ${plural(activeIds.size, 'mazo', 'mazos')}`
              : counts.nextDue
                ? `Próximo repaso ${nextReviewPhrase(counts.nextDue)}.`
                : 'Nada pendiente.'}
          </p>
          {pending > 0 ? (
            <button className="btn primary" style={{ marginTop: 14 }} onClick={() => navigate(`/estudiar/carpeta/${folderId}`)}>
              Estudiar carpeta
            </button>
          ) : (
            <button className="btn tinted" style={{ marginTop: 14 }} onClick={() => navigate(`/estudiar/carpeta/${folderId}?extra=1`)}>
              Seguir repasando
            </button>
          )}
        </section>
      )}

      {empty ? (
        <div className="empty" style={{ marginTop: 32 }}>
          <h2>Carpeta vacía</h2>
          <p>Crea aquí un mazo o una subcarpeta, o vuelve atrás, mantén pulsado un mazo y arrástralo sobre esta carpeta.</p>
        </div>
      ) : (
        <>
          <h2 className="section-title">Contenido</h2>
          <DeckList folderId={folderId} folders={folders} decks={decks} cards={cards} scores={scores} newAvailable={newAvailable} />
        </>
      )}

      {menu && (
        <ActionSheet
          title={folder.name}
          onClose={() => setMenu(false)}
          actions={[
            { label: 'Renombrar carpeta', onSelect: () => setNaming('rename') },
            { label: 'Borrar carpeta', danger: true, onSelect: remove },
          ]}
        />
      )}
      {naming && (
        <NameSheet
          title={naming === 'new' ? `Nueva carpeta en «${folder.name}»` : 'Renombrar carpeta'}
          initial={naming === 'rename' ? folder.name : ''}
          confirm={naming === 'new' ? 'Crear' : 'Guardar'}
          onClose={() => setNaming(null)}
          onSubmit={async (name) => {
            if (naming === 'new') {
              await createFolder(name, folderId)
              toast(`Carpeta «${name}» creada`)
            } else await db.folders.update(folderId, { name })
          }}
        />
      )}

      <div className="bottom-bar toolbar">
        <div className="inner">
          <Link className="navlink bold" to={`/mazo/nuevo?carpeta=${folderId}`} style={{ gap: 8 }}>
            <PlusCircle />
            Nuevo mazo
          </Link>
          <button className="navlink" style={{ gap: 6 }} onClick={() => setNaming('new')}>
            <FolderPlus />
            Subcarpeta
          </button>
        </div>
      </div>
    </div>
  )
}
