import { useState } from 'react'
import { OFFER_STATUSES, STATUS_KEY, type Offer } from './data'
import { useStore } from './store'
import { Icon, ItemTag, NoteField, StatusTag } from './ui'
import { calendarLink } from './reminders'
import { addDays, lempiras, relDay, shortDate, todayISO } from './util'

const QUICK = [
  { label: 'Mañana', days: 1 },
  { label: '3 días', days: 3 },
  { label: '1 semana', days: 7 },
]

/**
 * Tarjeta de seguimiento de un artículo con un interesado.
 * `side` decide qué mostrar como título: el artículo (en la ficha del contacto) o el contacto (en la ficha del artículo).
 */
export function OfferCard({
  offer,
  side,
  onOpenContact,
  onOpenItem,
}: {
  offer: Offer
  side: 'item' | 'contact'
  onOpenContact?: (id: string) => void
  onOpenItem?: (id: string) => void
}) {
  const s = useStore()
  const item = s.itemById.get(offer.itemId)
  const contact = s.contactById.get(offer.contactId)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [askUnits, setAskUnits] = useState(false)
  const [units, setUnits] = useState(1)
  if (!item || !contact) return null
  const due = offer.followUpAt ? offer.followUpAt <= todayISO() : false

  return (
    <article className={`offer st-${STATUS_KEY[offer.status]}`}>
      <header className="offer-head">
        {side === 'item' ? (
          <button className="offer-title" onClick={() => onOpenItem?.(item.id)}>
            {item.name}
            <span className="offer-sub">
              {lempiras(item.price)} {item.status !== 'Disponible' && <ItemTag status={item.status} />}
            </span>
          </button>
        ) : (
          <button className="offer-title" onClick={() => onOpenContact?.(contact.id)}>
            {contact.name}
            <span className="offer-sub">{[contact.contactPerson, contact.city].filter(Boolean).join(', ') || ' '}</span>
          </button>
        )}
        <StatusTag status={offer.status} />
      </header>

      <div className="answers" role="radiogroup" aria-label={`Qué respondió sobre ${item.name}`}>
        {OFFER_STATUSES.map((st) => (
          <button
            key={st}
            role="radio"
            aria-checked={offer.status === st}
            className={`answer st-${STATUS_KEY[st]} ${offer.status === st ? 'on' : ''}`}
            onClick={async () => {
              if (st === offer.status) return
              // Si hay varias unidades, preguntar cuántas vendió antes de descontarlas.
              if (st === 'Venta concretada' && item.quantity > 1) {
                setUnits(1)
                setAskUnits(true)
                return
              }
              setAskUnits(false)
              await s.updateOffer(offer.id, { status: st })
              s.toast(
                st === 'Venta concretada'
                  ? `${item.name}: vendido${item.quantity <= 1 ? ', ya no quedan unidades' : ''}`
                  : `${item.name}: ${st}`,
              )
            }}
          >
            {st}
          </button>
        ))}
      </div>

      {askUnits && (
        <div className="units-ask" role="group" aria-label="Unidades vendidas">
          <span>¿Cuántas unidades le vendiste? Tenés {item.quantity}.</span>
          <div className="stepper">
            <button type="button" className="icon-btn" aria-label="Una menos" onClick={() => setUnits(Math.max(1, units - 1))}>
              −
            </button>
            <span className="stepper-n">{units}</span>
            <button
              type="button"
              className="icon-btn"
              aria-label="Una más"
              onClick={() => setUnits(Math.min(item.quantity, units + 1))}
            >
              +
            </button>
          </div>
          <button
            type="button"
            className="btn primary small"
            onClick={async () => {
              setAskUnits(false)
              await s.updateOffer(offer.id, { status: 'Venta concretada' }, units)
              const left = item.quantity - units
              s.toast(`${item.name}: ${left === 0 ? 'ya no quedan unidades' : `quedan ${left}`}`)
            }}
          >
            Confirmar venta
          </button>
          <button type="button" className="link-btn" onClick={() => setAskUnits(false)}>
            Cancelar
          </button>
        </div>
      )}
      {offer.status === 'Venta concretada' && !!offer.unitsSold && (
        <p className="muted small sold-units">
          Le vendiste {offer.unitsSold} unidad{offer.unitsSold === 1 ? '' : 'es'}. Si cambiás la respuesta, vuelven al stock.
        </p>
      )}

      <NoteField
        value={offer.note}
        placeholder="Qué respondió (ej. pidió fotos, le parece caro)"
        onSave={async (note) => {
          await s.updateOffer(offer.id, { note })
          s.toast('Nota guardada')
        }}
      />

      <div className="followup">
        <span className={`fu-label ${due ? 'due' : ''}`}>
          <Icon name="bell" size={16} />
          {offer.followUpAt ? `Volver a escribir: ${relDay(offer.followUpAt)}` : 'Volver a escribir'}
        </span>
        <div className="chips small">
          {QUICK.map((q) => {
            const d = addDays(todayISO(), q.days)
            return (
              <button
                key={q.label}
                className={`chip ${offer.followUpAt === d ? 'on' : ''}`}
                onClick={() => s.updateOffer(offer.id, { followUpAt: d })}
              >
                {q.label}
              </button>
            )
          })}
          <label className="chip date-chip">
            <span className="sr">Elegir fecha</span>
            <input
              type="date"
              value={offer.followUpAt ?? ''}
              min={todayISO()}
              onChange={(e) => s.updateOffer(offer.id, { followUpAt: e.target.value || null })}
            />
          </label>
          {offer.followUpAt && (
            <button className="chip" onClick={() => s.updateOffer(offer.id, { followUpAt: null })}>
              Quitar
            </button>
          )}
          {offer.followUpAt && (
            <a
              className="chip cal-chip"
              href={calendarLink(offer.followUpAt, contact, [item])}
              target="_blank"
              rel="noopener noreferrer"
              title="Crea un evento a las 9:00 de ese día con aviso de Google Calendar"
            >
              <Icon name="clock" size={14} /> Agregar a Google Calendar
            </a>
          )}
        </div>
      </div>

      <footer className="offer-foot">
        <span className="muted small">
          {offer.lastContactAt ? `Último contacto: ${shortDate(offer.lastContactAt)}` : 'Sin contacto todavía'}
        </span>
        {confirmRemove ? (
          <span className="confirm-inline">
            ¿Quitar este artículo de {contact.name}?
            <button className="link-btn danger" onClick={() => s.removeOffer(offer.id)}>
              Quitar
            </button>
            <button className="link-btn" onClick={() => setConfirmRemove(false)}>
              No
            </button>
          </span>
        ) : (
          <button className="link-btn muted" onClick={() => setConfirmRemove(true)}>
            Quitar artículo
          </button>
        )}
      </footer>
    </article>
  )
}
