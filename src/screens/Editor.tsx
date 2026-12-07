import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate, useParams } from 'react-router-dom'
import { db } from '../db'
import { CardForm } from '../components/CardForm'

export default function Editor() {
  const { deckId = '', cardId } = useParams()
  const navigate = useNavigate()
  const data = useLiveQuery(async () => {
    const deck = await db.decks.get(deckId)
    const card = cardId ? await db.cards.get(cardId) : undefined
    return { deck, card }
  }, [deckId, cardId])

  if (!data) return <div className="screen" />
  const back = () => navigate(`/mazo/${deckId}`, { replace: true })
  if (!data.deck || (cardId && !data.card)) {
    return (
      <div className="screen">
        <div className="empty">
          <h2>No se encuentra la tarjeta</h2>
          <button className="btn plain" onClick={back}>Volver</button>
        </div>
      </div>
    )
  }
  // key: al pasar de una tarjeta a otra, el formulario empieza de cero.
  return <CardForm key={cardId ?? 'new'} deck={data.deck} card={data.card} onDone={back} />
}
