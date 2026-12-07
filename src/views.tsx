import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { categoriesOf, ITEM_STATUSES, OFFER_STATUSES, STATUS_KEY, type OfferStatus, type Contact, type Item, type ItemStatus, type Offer } from './data'
import { useStore } from './store'
import { OfferCard } from './offer'
import { AttachBox, PickSheet } from './sheets'
import { RemindersSetup } from './reminders'
import { Empty, Icon, ItemTag, SearchBox, StatusTag, Thumb } from './ui'
import { unitsLabel } from './util'
import { formatPhone, lempiras, norm, relDay, shortDate, todayISO, addDays } from './util'

export interface Nav {
  go: (hash: string) => void
  whatsapp: (contactId: string, preselect?: string[]) => void
  editContact: (c?: Contact) => void
  editItem: (i?: Item) => void
  catalog: () => void
}
export const NavCtx = createContext<Nav | null>(null)
const useNav = () => useContext(NavCtx)!

/* ===================== Seguimientos ===================== */

export function FollowUps() {
  const s = useStore()
  const nav = useNav()
  const [q, setQ] = useState('')
  const today = todayISO()

  const match = (o: Offer) => {
    if (!q.trim()) return true
    const c = s.contactById.get(o.contactId)
    const i = s.itemById.get(o.itemId)
    const nq = norm(q)
    const dq = q.replace(/\D/g, '')
    return (
      norm(c?.name ?? '').includes(nq) ||
      norm(c?.contactPerson ?? '').includes(nq) ||
      norm(i?.name ?? '').includes(nq) ||
      (dq.length >= 3 && (c?.phone ?? '').includes(dq))
    )
  }

  const groups = useMemo(() => {
    const withDate = s.offers.filter((o) => o.followUpAt).sort((a, b) => a.followUpAt!.localeCompare(b.followUpAt!))
    const week = addDays(today, 7)
    return {
      overdue: withDate.filter((o) => o.followUpAt! < today),
      today: withDate.filter((o) => o.followUpAt === today),
      soon: withDate.filter((o) => o.followUpAt! > today && o.followUpAt! <= week),
    }
  }, [s.offers, today])

  const searching = q.trim().length > 0
  const results = searching ? s.offers.filter(match) : []
  const dueCount = groups.overdue.length + groups.today.length
  const [tab, setTab] = useState<'recordatorios' | 'todos'>(() => (dueCount > 0 ? 'recordatorios' : 'todos'))
  const [statusFilter, setStatusFilter] = useState<OfferStatus | null>(null)

  return (
    <section className="view">
      <header className="view-head">
        <h1>Seguimientos</h1>
        <SearchBox value={q} onChange={setQ} placeholder="Buscar por negocio, teléfono o artículo" />
      </header>

      {searching ? (
        <Group title={`${results.length} resultado${results.length === 1 ? '' : 's'}`} list={results} nav={nav} />
      ) : s.offers.length === 0 ? (
        <Empty title="Todavía no hay seguimientos">
          <p>Agregá un contacto, ofrecele un artículo por WhatsApp y acá vas a ver a quién volver a escribirle.</p>
          <button className="btn primary" onClick={() => nav.editContact()}>
            <Icon name="plus" /> Agregar contacto
          </button>
        </Empty>
      ) : (
        <>
          <StatusSummary
            active={statusFilter}
            onPick={(st) => {
              setStatusFilter(st === statusFilter ? null : st)
              setTab('todos')
            }}
          />
          <div className="seg tabs-seg" role="tablist">
            <button role="tab" aria-selected={tab === 'recordatorios'} className={`seg-btn ${tab === 'recordatorios' ? 'on' : ''}`} onClick={() => setTab('recordatorios')}>
              Recordatorios{dueCount > 0 && <span className="badge inline">{dueCount}</span>}
            </button>
            <button role="tab" aria-selected={tab === 'todos'} className={`seg-btn ${tab === 'todos' ? 'on' : ''}`} onClick={() => setTab('todos')}>
              Todos los contactados
            </button>
          </div>
          {tab === 'recordatorios' ? (
            <>
              <RemindersSetup />
              <Group title="Vencidos" tone="overdue" list={groups.overdue} nav={nav} />
              <Group title="Hoy" tone="today" list={groups.today} nav={nav} />
              {dueCount === 0 && <p className="all-clear">No tenés a nadie pendiente para hoy.</p>}
              <Group title="Próximos 7 días" list={groups.soon} nav={nav} quiet />
              {groups.soon.length + dueCount === 0 && (
                <p className="muted small">
                  Los que no tienen recordatorio están en «Todos los contactados».
                </p>
              )}
            </>
          ) : (
            <AllContacted statusFilter={statusFilter} setStatusFilter={setStatusFilter} />
          )}
        </>
      )}
    </section>
  )
}

/** Cuántos artículos ofrecidos hay en cada estado. Tocar uno filtra la lista. */
function StatusSummary({ active, onPick }: { active: OfferStatus | null; onPick: (st: OfferStatus) => void }) {
  const s = useStore()
  const contacted = new Set(s.offers.map((o) => o.contactId)).size
  return (
    <div className="summary">
      <p className="summary-lead">
        <strong>{contacted}</strong> contacto{contacted === 1 ? '' : 's'} con <strong>{s.offers.length}</strong> artículo
        {s.offers.length === 1 ? '' : 's'} ofrecido{s.offers.length === 1 ? '' : 's'}
      </p>
      <div className="summary-grid">
        {OFFER_STATUSES.map((st) => {
          const n = s.offers.filter((o) => o.status === st).length
          return (
            <button
              key={st}
              className={`stat st-${STATUS_KEY[st]} ${active === st ? 'on' : ''} ${n ? '' : 'zero'}`}
              aria-pressed={active === st}
              onClick={() => onPick(st)}
            >
              <span className="stat-n">{n}</span>
              <span className="stat-label">{st}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Panel: cada contacto con los equipos que se le ofrecieron, su estado y el próximo recordatorio. */
function AllContacted({
  statusFilter,
  setStatusFilter,
}: {
  statusFilter: OfferStatus | null
  setStatusFilter: (st: OfferStatus | null) => void
}) {
  const s = useStore()
  const nav = useNav()
  const [itemFilter, setItemFilter] = useState('')
  const today = todayISO()
  const offeredItems = s.items.filter((i) => s.offersByItem.has(i.id)).sort((a, b) => a.name.localeCompare(b.name))

  const rows = s.contacts
    .map((c) => {
      const offers = (s.offersByContact.get(c.id) ?? [])
        .filter((o) => s.itemById.has(o.itemId))
        .sort((a, b) => OFFER_STATUSES.indexOf(b.status) - OFFER_STATUSES.indexOf(a.status))
      const next = offers
        .map((o) => o.followUpAt)
        .filter((d): d is string => !!d)
        .sort()[0]
      return { c, offers, next }
    })
    .filter(({ offers }) => offers.length > 0)
    .filter(({ offers }) => !statusFilter || offers.some((o) => o.status === statusFilter))
    .filter(({ offers }) => !itemFilter || offers.some((o) => o.itemId === itemFilter))
    // Primero los que tienen recordatorio más cercano; después los más recientes.
    .sort((a, b) => (a.next ?? '9999').localeCompare(b.next ?? '9999') || b.c.updatedAt.localeCompare(a.c.updatedAt))

  return (
    <div className="all-contacted">
      <div className="filters">
        {statusFilter && (
          <button className="chip on" onClick={() => setStatusFilter(null)}>
            {statusFilter} <Icon name="close" size={14} />
          </button>
        )}
        <label className="select">
          <span className="sr">Filtrar por artículo</span>
          <select value={itemFilter} onChange={(e) => setItemFilter(e.target.value)}>
            <option value="">Todos los artículos</option>
            {offeredItems.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        </label>
        <span className="muted small">
          {rows.length} contacto{rows.length === 1 ? '' : 's'}
        </span>
      </div>

      {rows.length === 0 ? (
        <Empty title="Nadie coincide con el filtro" />
      ) : (
        <ul className="board">
          {rows.map(({ c, offers, next }) => (
            <li key={c.id} className="board-row">
              <div className="board-main">
                <button className="fu-contact" onClick={() => nav.go(`#/contactos/${c.id}`)}>
                  {c.name}
                </button>
                <span className="board-sub">
                  {[c.contactPerson, c.city].filter(Boolean).join(', ') || formatPhone(c.phone)}
                  {' · '}
                  {c.lastContactAt ? `Último contacto ${shortDate(c.lastContactAt)}` : 'Sin contactar todavía'}
                </span>
                <div className="board-items">
                  {offers.map((o) => {
                    const item = s.itemById.get(o.itemId)!
                    const dim = (statusFilter && o.status !== statusFilter) || (itemFilter && o.itemId !== itemFilter)
                    return (
                      <button
                        key={o.id}
                        className={`board-item st-${STATUS_KEY[o.status]} ${dim ? 'dim' : ''}`}
                        onClick={() => nav.go(`#/contactos/${c.id}`)}
                        title={o.note || undefined}
                      >
                        <Thumb src={item.photos[0]} size={30} />
                        <span className="bi-text">
                          <span className="bi-name">{item.name}</span>
                          <span className="bi-status">{o.status}</span>
                        </span>
                      </button>
                    )
                  })}
                </div>
                <span className={`when ${next && next < today ? 'late' : ''}`}>
                  <Icon name="bell" size={14} /> {next ? `Volver a escribir: ${relDay(next)}` : 'Sin recordatorio'}
                </span>
              </div>
              <button className="btn wa round" onClick={() => nav.whatsapp(c.id)} aria-label={`Abrir WhatsApp con ${c.name}`}>
                <Icon name="whatsapp" size={24} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Agrupa los seguimientos por contacto: cada contacto sale una vez, con sus artículos abajo. */
function byContact(list: Offer[]): Offer[][] {
  const map = new Map<string, Offer[]>()
  for (const o of list) {
    if (!map.has(o.contactId)) map.set(o.contactId, [])
    map.get(o.contactId)!.push(o)
  }
  return [...map.values()]
}

function Group({ title, list, nav, tone, quiet }: { title: string; list: Offer[]; nav: Nav; tone?: string; quiet?: boolean }) {
  if (!list.length && (quiet || tone)) return null
  const groups = byContact(list)
  return (
    <div className={`group ${tone ?? ''}`}>
      <h2 className="group-title">
        {title}{' '}
        <span className="count">
          {groups.length} contacto{groups.length === 1 ? '' : 's'}
        </span>
      </h2>
      <ul className="fu-list">
        {groups.map((g) => (
          <FollowUpRow key={g[0].contactId} offers={g} nav={nav} />
        ))}
      </ul>
    </div>
  )
}

function FollowUpRow({ offers, nav }: { offers: Offer[]; nav: Nav }) {
  const s = useStore()
  const c = s.contactById.get(offers[0].contactId)
  if (!c) return null
  const today = todayISO()
  const rows = offers.filter((o) => s.itemById.has(o.itemId))
  const top = [...rows].sort((a, b) => OFFER_STATUSES.indexOf(b.status) - OFFER_STATUSES.indexOf(a.status))[0]
  return (
    <li className={`fu-row ${top ? `st-${STATUS_KEY[top.status]}` : ''}`}>
      <div className="fu-main">
        <button className="fu-contact" onClick={() => nav.go(`#/contactos/${c.id}`)}>
          {c.name}
        </button>
        <ul className="fu-items">
          {rows.map((o) => {
            const i = s.itemById.get(o.itemId)!
            const overdue = o.followUpAt && o.followUpAt < today
            return (
              <li key={o.id} className={`fu-line st-${STATUS_KEY[o.status]}`}>
                <button className="fu-item" onClick={() => nav.go(`#/articulos/${i.id}`)}>
                  {i.name}
                </button>
                <StatusTag status={o.status} />
                {o.followUpAt && (
                  <span className={`when ${overdue ? 'late' : ''}`}>
                    <Icon name="bell" size={14} /> {relDay(o.followUpAt)}
                  </span>
                )}
                {o.note && <p className="fu-note">{o.note}</p>}
              </li>
            )
          })}
        </ul>
      </div>
      <button
        className="btn wa round"
        onClick={() => nav.whatsapp(c.id, rows.map((o) => o.itemId))}
        aria-label={`Abrir WhatsApp con ${c.name}`}
      >
        <Icon name="whatsapp" size={24} />
      </button>
    </li>
  )
}

/* ===================== Contactos ===================== */

export function ContactList({ selectedId }: { selectedId?: string }) {
  const s = useStore()
  const nav = useNav()
  const [q, setQ] = useState('')
  const list = useMemo(() => {
    const nq = norm(q.trim())
    const dq = q.replace(/\D/g, '')
    return [...s.contacts]
      .filter((c) => {
        if (!nq) return true
        const items = (s.offersByContact.get(c.id) ?? []).map((o) => s.itemById.get(o.itemId)?.name ?? '')
        return (
          norm(c.name).includes(nq) ||
          norm(c.contactPerson).includes(nq) ||
          norm(c.city).includes(nq) ||
          (dq.length >= 3 && c.phone.includes(dq)) ||
          items.some((n) => norm(n).includes(nq))
        )
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }, [q, s.contacts, s.offersByContact, s.itemById])

  return (
    <section className="view list-view">
      <header className="view-head">
        <h1>Contactos</h1>
        <SearchBox value={q} onChange={setQ} placeholder="Buscar por nombre, teléfono, ciudad o artículo" />
      </header>
      {s.contacts.length === 0 ? (
        <Empty title="Agregá tu primer contacto">
          <p>Solo necesitás el nombre y el número de WhatsApp. El número no se guarda en tu teléfono.</p>
          <button className="btn primary" onClick={() => nav.editContact()}>
            <Icon name="plus" /> Agregar contacto
          </button>
        </Empty>
      ) : list.length === 0 ? (
        <Empty title="Ningún contacto coincide con la búsqueda" />
      ) : (
        <ul className="cards">
          {list.map((c) => {
            const offers = s.offersByContact.get(c.id) ?? []
            return (
              <li key={c.id} className={`card ${selectedId === c.id ? 'selected' : ''}`}>
                <button className="card-main" onClick={() => nav.go(`#/contactos/${c.id}`)}>
                  <span className="card-title">{c.name}</span>
                  <span className="card-sub">
                    {[c.contactPerson, c.city].filter(Boolean).join(', ') || formatPhone(c.phone)}
                  </span>
                  {offers.length > 0 && (
                    <span className="dots" aria-label={`${offers.length} artículos ofrecidos`}>
                      {offers.map((o) => (
                        <span key={o.id} className={`dot st-${STATUS_KEY[o.status]}`} title={`${s.itemById.get(o.itemId)?.name}: ${o.status}`} />
                      ))}
                      <span className="dots-label">
                        {offers.length} artículo{offers.length === 1 ? '' : 's'}
                      </span>
                    </span>
                  )}
                </button>
                <button className="btn wa round" onClick={() => nav.whatsapp(c.id)} aria-label={`Abrir WhatsApp con ${c.name}`}>
                  <Icon name="whatsapp" size={24} />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export function ContactDetail({ id, showBack }: { id: string; showBack: boolean }) {
  const s = useStore()
  const nav = useNav()
  const c = s.contactById.get(id)
  const [picking, setPicking] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  if (!c) return <Empty title="Este contacto ya no existe" />
  const offers = [...(s.offersByContact.get(c.id) ?? [])].sort(
    (a, b) =>
      a.createdAt.localeCompare(b.createdAt) ||
      (s.itemById.get(a.itemId)?.name ?? '').localeCompare(s.itemById.get(b.itemId)?.name ?? ''),
  )
  const offeredIds = new Set(offers.map((o) => o.itemId))
  const available = s.items.filter((i) => !offeredIds.has(i.id) && i.status !== 'Vendido')

  return (
    <section className="view detail">
      {showBack && (
        <button className="back" onClick={() => history.back()}>
          <Icon name="back" /> Contactos
        </button>
      )}
      <header className="detail-head">
        <div>
          <h1>{c.name}</h1>
          <ul className="facts">
            {c.contactPerson && <li>{c.contactPerson}</li>}
            <li>
              <Icon name="phone" size={16} /> {formatPhone(c.phone)}
            </li>
            {c.city && (
              <li>
                <Icon name="pin" size={16} /> {c.city}
              </li>
            )}
            <li>
              <Icon name="clock" size={16} /> {c.lastContactAt ? `Último contacto ${shortDate(c.lastContactAt)}` : 'Sin contactar'}
            </li>
          </ul>
          {c.notes && <p className="notes">{c.notes}</p>}
        </div>
        <div className="detail-tools">
          <button className="icon-btn" onClick={() => nav.editContact(c)} aria-label="Editar contacto">
            <Icon name="edit" />
          </button>
        </div>
      </header>

      <div className="wa-bar">
        <button className="btn wa big" onClick={() => nav.whatsapp(c.id)}>
          <Icon name="whatsapp" size={24} /> Abrir WhatsApp
        </button>
      </div>

      <div className="section-head">
        <h2>Artículos ofrecidos</h2>
        <button className="btn ghost small" onClick={() => setPicking(true)}>
          <Icon name="plus" size={18} /> Ofrecer artículo
        </button>
      </div>
      {offers.length === 0 ? (
        <Empty title="Todavía no le ofreciste nada">
          <p>Elegí artículos al abrir WhatsApp o tocá «Ofrecer artículo».</p>
        </Empty>
      ) : (
        <div className="offers">
          {offers.map((o) => (
            <OfferCard key={o.id} offer={o} side="item" onOpenItem={(iid) => nav.go(`#/articulos/${iid}`)} />
          ))}
        </div>
      )}

      <div className="danger-zone">
        {confirmDel ? (
          <p>
            ¿Borrar a {c.name} y sus {offers.length} seguimientos?{' '}
            <button
              className="link-btn danger"
              onClick={async () => {
                await s.removeContact(c.id)
                s.toast('Contacto borrado')
                nav.go('#/contactos')
              }}
            >
              Borrar
            </button>{' '}
            <button className="link-btn" onClick={() => setConfirmDel(false)}>
              Cancelar
            </button>
          </p>
        ) : (
          <button className="link-btn muted" onClick={() => setConfirmDel(true)}>
            <Icon name="trash" size={16} /> Borrar contacto
          </button>
        )}
      </div>

      {picking && (
        <PickSheet
          title={`Ofrecer a ${c.name}`}
          options={available}
          emptyText="No hay más artículos disponibles. Agregalos en la sección Artículos."
          action="Agregar"
          render={(i) => (
            <>
              <Thumb src={i.photos[0]} size={44} />
              <span className="pick-name">{i.name}</span>
              <span className="pick-meta">{lempiras(i.price)}</span>
            </>
          )}
          onClose={() => setPicking(false)}
          onPick={async (ids) => {
            await s.ensureOffers(c.id, ids)
            setPicking(false)
          }}
        />
      )}
    </section>
  )
}

/* ===================== Artículos ===================== */

export function ItemList({ selectedId }: { selectedId?: string }) {
  const s = useStore()
  const nav = useNav()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<ItemStatus | 'Todos'>('Todos')
  const [cat, setCat] = useState('')
  const cats = categoriesOf(s.items)
  const list = s.items
    .filter(
      (i) =>
        (filter === 'Todos' || i.status === filter) &&
        (!cat || i.category.trim().toLowerCase() === cat.toLowerCase()) &&
        (norm(i.name).includes(norm(q.trim())) || norm(i.category).includes(norm(q.trim()))),
    )
    .sort((a, b) => ITEM_STATUSES.indexOf(a.status) - ITEM_STATUSES.indexOf(b.status) || a.name.localeCompare(b.name))

  return (
    <section className="view list-view">
      <header className="view-head">
        <div className="title-row">
          <h1>Artículos</h1>
          {s.items.length > 0 && (
            <button className="btn ghost small" onClick={() => nav.catalog()}>
              <Icon name="book" size={18} /> Catálogo
            </button>
          )}
        </div>
        <SearchBox value={q} onChange={setQ} placeholder="Buscar artículo" />
        <div className="chips" role="radiogroup" aria-label="Filtrar por estado">
          {(['Todos', ...ITEM_STATUSES] as const).map((f) => (
            <button key={f} role="radio" aria-checked={filter === f} className={`chip ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>
              {f}
            </button>
          ))}
        </div>
        {cats.length > 0 && (
          <div className="chips" role="radiogroup" aria-label="Filtrar por categoría">
            {['', ...cats].map((c) => (
              <button key={c || 'todas'} role="radio" aria-checked={cat === c} className={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>
                {c || 'Todas las categorías'}
              </button>
            ))}
          </div>
        )}
      </header>
      {s.items.length === 0 ? (
        <Empty title="Cargá lo que tenés a la venta">
          <p>Nombre, fotos, precio en lempiras y estado. Después lo ofrecés a cada interesado o armás un catálogo para mandar.</p>
          <button className="btn primary" onClick={() => nav.editItem()}>
            <Icon name="plus" /> Agregar artículo
          </button>
        </Empty>
      ) : list.length === 0 ? (
        <Empty title="Ningún artículo coincide" />
      ) : (
        <ul className="cards">
          {list.map((i) => {
            const offers = s.offersByItem.get(i.id) ?? []
            const hot = offers.filter((o) => o.status === 'Quiere comprar').length
            return (
              <li key={i.id} className={`card with-thumb ${selectedId === i.id ? 'selected' : ''}`}>
                <Thumb src={i.photos[0]} size={64} alt="" />
                <button className="card-main" onClick={() => nav.go(`#/articulos/${i.id}`)}>
                  <span className="card-title">{i.name}</span>
                  <span className="card-sub price">
                    {lempiras(i.price)}
                    {i.status !== 'Vendido' && i.quantity > 1 && <span className="qty-note"> · {unitsLabel(i.quantity)}</span>}
                    {i.category && <span className="pick-cat">{i.category}</span>}
                  </span>
                  <span className="card-sub">
                    {offers.length === 0
                      ? 'Sin interesados'
                      : `${offers.length} interesado${offers.length === 1 ? '' : 's'}${hot ? `, ${hot} quiere${hot === 1 ? '' : 'n'} comprar` : ''}`}
                  </span>
                </button>
                <ItemTag status={i.status} />
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export function ItemDetail({ id, showBack }: { id: string; showBack: boolean }) {
  const s = useStore()
  const nav = useNav()
  const i = s.itemById.get(id)
  // En el celular, que la ficha empiece arriba (con la foto) y no donde quedó la lista.
  useEffect(() => {
    if (showBack) window.scrollTo(0, 0)
  }, [id, showBack])
  const [picking, setPicking] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  if (!i) return <Empty title="Este artículo ya no existe" />
  const offers = [...(s.offersByItem.get(i.id) ?? [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const taken = new Set(offers.map((o) => o.contactId))

  return (
    <section className="view detail">
      {showBack && (
        <button className="back" onClick={() => history.back()}>
          <Icon name="back" /> Artículos
        </button>
      )}
      <Gallery key={i.id} photos={i.photos} name={i.name} onAdd={() => nav.editItem(i)} />
      <header className="detail-head">
        <div>
          <h1>{i.name}</h1>
          <p className="big-price">
            {lempiras(i.price)}
            {i.category && <span className="pick-cat">{i.category}</span>}
          </p>
          <div className="stock-row">
            <span className="stock-label">{i.quantity === 0 ? 'Sin unidades' : unitsLabel(i.quantity)}</span>
            <div className="stepper small">
              <button
                className="icon-btn"
                aria-label="Una unidad menos"
                disabled={i.quantity === 0}
                onClick={() => s.saveItem({ ...i, quantity: i.quantity - 1 })}
              >
                −
              </button>
              <button className="icon-btn" aria-label="Una unidad más" onClick={() => s.saveItem({ ...i, quantity: i.quantity + 1 })}>
                +
              </button>
            </div>
          </div>
          {i.details && <p className="notes">{i.details}</p>}
          <div className="seg compact">
            {ITEM_STATUSES.map((st) => (
              <button
                key={st}
                className={`seg-btn ${i.status === st ? 'on' : ''}`}
                aria-pressed={i.status === st}
                onClick={() => s.saveItem({ ...i, status: st })}
              >
                {st}
              </button>
            ))}
          </div>
        </div>
        <div className="detail-tools">
          <button className="icon-btn" onClick={() => nav.editItem(i)} aria-label="Editar artículo">
            <Icon name="edit" />
          </button>
        </div>
      </header>

      <AttachBox items={[i]} />

      <div className="section-head">
        <h2>Interesados</h2>
        <button className="btn ghost small" onClick={() => setPicking(true)}>
          <Icon name="plus" size={18} /> Ofrecer a un contacto
        </button>
      </div>
      {offers.length === 0 ? (
        <Empty title="Nadie lo consultó todavía" />
      ) : (
        <div className="offers">
          {offers.map((o) => (
            <div key={o.id} className="offer-wrap">
              <OfferCard offer={o} side="contact" onOpenContact={(cid) => nav.go(`#/contactos/${cid}`)} />
              <button className="btn wa small" onClick={() => nav.whatsapp(o.contactId, [i.id])}>
                <Icon name="whatsapp" size={18} /> WhatsApp
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="danger-zone">
        {confirmDel ? (
          <p>
            ¿Borrar {i.name} y sus {offers.length} seguimientos?{' '}
            <button
              className="link-btn danger"
              onClick={async () => {
                await s.removeItem(i.id)
                s.toast('Artículo borrado')
                nav.go('#/articulos')
              }}
            >
              Borrar
            </button>{' '}
            <button className="link-btn" onClick={() => setConfirmDel(false)}>
              Cancelar
            </button>
          </p>
        ) : (
          <button className="link-btn muted" onClick={() => setConfirmDel(true)}>
            <Icon name="trash" size={16} /> Borrar artículo
          </button>
        )}
      </div>

      {picking && (
        <PickSheet
          title={`Ofrecer ${i.name}`}
          options={s.contacts.filter((c) => !taken.has(c.id))}
          emptyText="Todos tus contactos ya tienen este artículo."
          action="Agregar"
          render={(c) => (
            <>
              <span className="pick-name">{c.name}</span>
              <span className="pick-meta">{formatPhone(c.phone)}</span>
            </>
          )}
          onClose={() => setPicking(false)}
          onPick={async (ids) => {
            for (const cid of ids) await s.ensureOffers(cid, [i.id])
            setPicking(false)
          }}
        />
      )}
    </section>
  )
}

function Gallery({ photos, name, onAdd }: { photos: string[]; name: string; onAdd: () => void }) {
  const [cur, setCur] = useState(0)
  const [zoom, setZoom] = useState(false)
  if (!photos.length)
    return (
      <button className="gallery-empty" onClick={onAdd}>
        <Icon name="camera" size={26} />
        <span>Agregá fotos para mandarlas a los interesados y que salgan en el catálogo</span>
      </button>
    )
  const n = Math.min(cur, photos.length - 1)
  return (
    <div className="gallery">
      <button className="gallery-main" onClick={() => setZoom(true)} aria-label="Ver foto en grande">
        <img src={photos[n]} alt={`${name}, foto ${n + 1}`} />
      </button>
      {photos.length > 1 && (
        <div className="gallery-strip">
          {photos.map((p, k) => (
            <button key={k} className={k === n ? 'on' : ''} onClick={() => setCur(k)} aria-label={`Foto ${k + 1}`}>
              <img src={p} alt="" />
            </button>
          ))}
        </div>
      )}
      {zoom && (
        <div className="zoom" role="dialog" aria-label={name} onClick={() => setZoom(false)}>
          <img src={photos[n]} alt={`${name}, foto ${n + 1}`} />
          <button className="icon-btn on-dark" aria-label="Cerrar">
            <Icon name="close" />
          </button>
        </div>
      )}
    </div>
  )
}
