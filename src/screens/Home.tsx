import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { db } from '../db'
import { countDeck, getStreak, newStartedToday } from '../queue'
import { useSettings } from '../settings'
import { estimateMinutes, longDate, nextReviewPhrase, plural } from '../format'
import { importFile } from '../backup'
import { scoreCards } from '../score'
import { createFolder } from '../folders'
import { DeckList } from '../components/DeckList'
import { Download, Flame, FolderPlus, Gear, PlusCircle } from '../components/Icons'
import { NameSheet, useToast } from '../components/ui'

export default function Home() {
  const navigate = useNavigate()
  const toast = useToast()
  const settings = useSettings()
  const fileRef = useRef<HTMLInputElement>(null)
  const decks = useLiveQuery(() => db.decks.orderBy('createdAt').toArray(), [])
  const cards = useLiveQuery(() => db.cards.toArray(), [])
  const folders = useLiveQuery(() => db.folders.toArray(), [])
  const [newFolder, setNewFolder] = useState(false)
  const startedToday = useLiveQuery(() => newStartedToday(), [cards]) ?? 0
  const streak = useLiveQuery(() => getStreak(), [cards]) ?? 0
  const logs = useLiveQuery(() => db.logs.toArray(), [cards])
  const scores = useMemo(() => scoreCards(logs ?? [], settings.scoreWindow), [logs, settings.scoreWindow])

  if (!decks || !cards || !folders) return <div className="screen" />

  const newAvailable = Math.max(0, settings.newPerDay - startedToday)
  const paused = new Set(decks.filter((d) => d.paused).map((d) => d.id))
  const activeCards = paused.size ? cards.filter((c) => !paused.has(c.deckId)) : cards
  const totals = countDeck(activeCards, newAvailable)
  const todayTotal = totals.due + totals.newToday

  async function onImport(file: File) {
    try {
      const msg = await importFile(file)
      toast(msg)
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo importar el archivo')
    }
  }

  return (
    <div className="screen has-bar">
      <div className="navbar">
        {streak > 0 ? (
          <span className="streak tnum">
            <Flame />
            {streak === 1 ? '1 día seguido' : `${streak} días seguidos`}
          </span>
        ) : (
          <span />
        )}
        <Link className="iconbtn" to="/ajustes" aria-label="Ajustes" style={{ marginRight: -8 }}>
          <Gear />
        </Link>
      </div>

      <h1 className="large-title">Hoy</h1>
      <p className="subtitle">{longDate()}</p>

      {decks.length === 0 && folders.length === 0 ? (
        <div className="empty">
          <h2>Crea tu primer mazo</h2>
          <p>Un mazo agrupa tarjetas de un tema: un idioma, una asignatura, un lenguaje de programación…</p>
          <Link className="btn primary" to="/mazo/nuevo" style={{ marginTop: 8, maxWidth: 260 }}>
            Nuevo mazo
          </Link>
          <p style={{ marginTop: 8 }}>¿Tienes una copia o un CSV? Usa «Importar» abajo.</p>
        </div>
      ) : (
        <>
          <section aria-label="Repaso de hoy" className="today">
            {todayTotal > 0 ? (
              <>
                <p className="today-title tnum">{plural(todayTotal, 'tarjeta para hoy', 'tarjetas para hoy')}</p>
                <p className="subtitle">
                  {estimateMinutes(todayTotal) === 1 ? 'Un minuto' : `Unos ${estimateMinutes(todayTotal)} minutos`} · {plural(totals.due, 'repaso', 'repasos')}
                  {totals.newToday > 0 && ` y ${plural(totals.newToday, 'nueva', 'nuevas')}`}
                </p>
                <button className="btn primary" style={{ marginTop: 14 }} onClick={() => navigate('/estudiar')}>
                  Empezar repaso
                </button>
              </>
            ) : (
              <>
                <p className="today-title">Todo al día</p>
                <p className="subtitle">
                  {totals.nextDue ? `Tu próximo repaso es ${nextReviewPhrase(totals.nextDue)}.` : 'Añade tarjetas a un mazo para empezar.'}
                </p>
                {activeCards.length > 0 && (
                  <button className="btn tinted" style={{ marginTop: 14 }} onClick={() => navigate('/estudiar?extra=1')}>
                    Seguir repasando
                  </button>
                )}
              </>
            )}
          </section>

          <h2 className="section-title">Mazos</h2>
          <DeckList folders={folders} decks={decks} cards={cards} scores={scores} newAvailable={newAvailable} />
        </>
      )}

      {newFolder && (
        <NameSheet title="Nueva carpeta" confirm="Crear" placeholder="Por ejemplo: Programación" onClose={() => setNewFolder(false)} onSubmit={async (name) => {
          await createFolder(name)
          toast(`Carpeta «${name}» creada`)
        }} />
      )}

      <div className="bottom-bar toolbar">
        <div className="inner">
          <Link className="navlink bold" to="/mazo/nuevo" style={{ gap: 8 }}>
            <PlusCircle />
            Nuevo mazo
          </Link>
          <button className="navlink" style={{ gap: 6 }} onClick={() => setNewFolder(true)}>
            <FolderPlus />
            Carpeta
          </button>
          <button className="navlink" style={{ gap: 6 }} onClick={() => fileRef.current?.click()}>
            <Download />
            Importar
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,.csv,.tsv,.txt,application/json,text/csv,text/plain"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) onImport(f)
            }}
          />
        </div>
      </div>
    </div>
  )
}
