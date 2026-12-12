import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Link } from 'react-router-dom'
import type { Card, Deck, Folder } from '../db'
import { canMove, decksIn, moveItem, byName, type MoveItem } from '../folders'
import { countDeck } from '../queue'
import { nextReviewPhrase, plural } from '../format'
import { deckScore, scoreTone, type CardScore } from '../score'
import { Check, ChevronRight, DeckIcon, FolderIcon } from './Icons'
import { useToast } from './ui'

/** Pulsación larga antes de empezar a arrastrar, y cuánto se puede mover el dedo mientras. */
const HOLD_MS = 380
const SLOP = 8

interface Drag {
  item: MoveItem
  label: string
  x: number
  y: number
  /** Carpeta bajo el dedo: id, 'root' para el inicio, o null. */
  over: string | null
}

interface Props {
  /** Carpeta que se está viendo; sin valor = inicio. */
  folderId?: string
  folders: Folder[]
  decks: Deck[]
  cards: Card[]
  scores: Map<string, CardScore>
  newAvailable: number
}

/** Carpetas y mazos de un nivel. Mantén pulsado un mazo o carpeta y arrástralo sobre una carpeta para moverlo. */
export function DeckList({ folderId, folders, decks, cards, scores, newAvailable }: Props) {
  const toast = useToast()
  const [drag, setDrag] = useState<Drag | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const press = useRef<{ x: number; y: number; timer: number; item: MoveItem; label: string } | null>(null)
  /** Tras soltar, el navegador manda un clic al enlace: se ignora. */
  const swallowClick = useRef(false)

  const byDeck = new Map<string, Card[]>()
  for (const c of cards) byDeck.set(c.deckId, [...(byDeck.get(c.deckId) ?? []), c])
  const subFolders = folders.filter((f) => f.parentId === folderId).sort(byName)
  const levelDecks = decks.filter((d) => d.folderId === folderId)
  const parent = folderId ? folders.find((f) => f.id === folderId)?.parentId : undefined
  const parentName = parent ? folders.find((f) => f.id === parent)?.name : 'Inicio'

  const update = (d: Drag | null) => {
    dragRef.current = d
    setDrag(d)
  }

  // Mientras se arrastra, el dedo no debe desplazar la página.
  useEffect(() => {
    const block = (e: TouchEvent) => {
      if (dragRef.current) e.preventDefault()
    }
    document.addEventListener('touchmove', block, { passive: false })
    return () => document.removeEventListener('touchmove', block)
  }, [])

  useEffect(() => {
    if (!drag) return
    const targetAt = (x: number, y: number) => {
      const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop]')
      return el?.dataset.drop ?? null
    }
    const onMove = (e: PointerEvent) => {
      const cur = dragRef.current
      if (!cur) return
      update({ ...cur, x: e.clientX, y: e.clientY, over: targetAt(e.clientX, e.clientY) })
    }
    const onUp = async () => {
      const cur = dragRef.current
      update(null)
      swallowClick.current = true
      setTimeout(() => (swallowClick.current = false), 400)
      if (!cur?.over) return
      const target = cur.over === 'root' ? undefined : cur.over
      if (!canMove(cur.item, target, folders, decks)) return
      if (await moveItem(cur.item, target)) {
        const name = target ? folders.find((f) => f.id === target)?.name : 'Inicio'
        toast(`«${cur.label}» movido a «${name}»`)
      }
    }
    const onCancel = () => update(null)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
    }
    // Solo al empezar o terminar un arrastre.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag !== null])

  function startPress(e: ReactPointerEvent, item: MoveItem, label: string) {
    if (e.button !== 0) return
    const { clientX: x, clientY: y } = e
    const timer = window.setTimeout(() => {
      press.current = null
      navigator.vibrate?.(10)
      update({ item, label, x, y, over: null })
    }, HOLD_MS)
    press.current = { x, y, timer, item, label }
  }
  function movePress(e: ReactPointerEvent) {
    const p = press.current
    if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > SLOP) cancelPress()
  }
  function cancelPress() {
    if (press.current) window.clearTimeout(press.current.timer)
    press.current = null
  }

  const dragProps = (item: MoveItem, label: string) => ({
    onPointerDown: (e: ReactPointerEvent) => startPress(e, item, label),
    onPointerMove: movePress,
    onPointerUp: cancelPress,
    onPointerCancel: cancelPress,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  })

  const isDragged = (kind: MoveItem['kind'], id: string) => drag?.item.kind === kind && drag.item.id === id
  const dropOk = (target: string | undefined) => !!drag && canMove(drag.item, target, folders, decks)

  if (!subFolders.length && !levelDecks.length) return null

  return (
    <>
      <nav
        aria-label={folderId ? 'Contenido de la carpeta' : 'Mazos y carpetas'}
        className={`group deck-list${drag ? ' is-dragging' : ''}`}
        style={{ ['--sep-inset' as string]: '60px' }}
        onClickCapture={(e) => {
          if (swallowClick.current || dragRef.current) {
            e.preventDefault()
            e.stopPropagation()
          }
        }}
      >
        {subFolders.map((f) => {
          const inside = decksIn(folders, decks, f.id)
          const active = inside.filter((d) => !d.paused)
          const counts = countDeck(active.flatMap((d) => byDeck.get(d.id) ?? []), newAvailable)
          const pending = counts.due + counts.newToday
          const childFolders = folders.filter((x) => x.parentId === f.id).length
          const parts = []
          if (childFolders) parts.push(plural(childFolders, 'carpeta', 'carpetas'))
          parts.push(plural(inside.length, 'mazo', 'mazos'))
          const over = drag?.over === f.id && dropOk(f.id)
          return (
            <Link
              key={f.id}
              className={`row draggable${isDragged('folder', f.id) ? ' dragged' : ''}${over ? ' drop-over' : ''}`}
              to={`/carpeta/${f.id}`}
              style={{ minHeight: 60 }}
              data-drop={f.id}
              {...dragProps({ kind: 'folder', id: f.id }, f.name)}
            >
              <FolderIcon />
              <span className="row-main">
                <span className="row-title ellipsis">{f.name}</span>
                <span className="row-sub">{parts.join(' · ')}</span>
              </span>
              {pending > 0 && <span className="count tnum">{pending}</span>}
              <ChevronRight />
            </Link>
          )
        })}
        {levelDecks.map((deck) => {
          const deckCards = byDeck.get(deck.id) ?? []
          const counts = countDeck(deckCards, newAvailable)
          const score = deckScore(scores, deckCards.map((c) => c.id))
          const pending = counts.due + counts.newToday
          const parts = []
          if (counts.due) parts.push(plural(counts.due, 'repaso', 'repasos'))
          if (counts.newToday) parts.push(plural(counts.newToday, 'nueva', 'nuevas'))
          const sub = deck.paused
            ? 'En pausa'
            : counts.total === 0
              ? 'Sin tarjetas'
              : parts.length
                ? parts.join(' · ')
                : counts.nextDue
                  ? `Al día · próximo repaso ${nextReviewPhrase(counts.nextDue)}`
                  : 'Al día'
          return (
            <Link
              key={deck.id}
              className={`row draggable${deck.paused ? ' deck-paused' : ''}${isDragged('deck', deck.id) ? ' dragged' : ''}`}
              to={`/mazo/${deck.id}`}
              style={{ minHeight: 60 }}
              {...dragProps({ kind: 'deck', id: deck.id }, deck.name)}
            >
              <DeckIcon type={deck.type} color={deck.color} />
              <span className="row-main">
                <span className="row-title ellipsis">{deck.name}</span>
                <span className="row-sub">{sub}</span>
              </span>
              {score && (
                <span className={`score ${scoreTone(score.pct)} tnum`} aria-label={`Puntuación del mazo: ${score.pct} %`}>
                  {score.pct} %
                </span>
              )}
              {deck.paused ? null : pending > 0 ? <span className="count tnum">{pending}</span> : counts.total > 0 ? <Check /> : null}
              <ChevronRight />
            </Link>
          )
        })}
      </nav>
      {!drag && folders.length > 0 && levelDecks.length > 0 && (
        <p className="footnote">Mantén pulsado un mazo y arrástralo a una carpeta para moverlo.</p>
      )}

      {drag && folderId && (
        <div className={`drop-out${drag.over === (parent ?? 'root') && dropOk(parent) ? ' drop-over' : ''}`} data-drop={parent ?? 'root'}>
          Sacar a «{parentName}»
        </div>
      )}
      {drag && (
        <div className="drag-ghost" style={{ transform: `translate(${drag.x}px, ${drag.y}px)` }} aria-hidden="true">
          {drag.label}
        </div>
      )}
    </>
  )
}
