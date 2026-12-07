import { openDB, type DBSchema, type IDBPDatabase } from 'idb'

export type ItemStatus = 'Disponible' | 'Reservado' | 'Vendido'
export const ITEM_STATUSES: ItemStatus[] = ['Disponible', 'Reservado', 'Vendido']

export type OfferStatus =
  | 'Por contactar'
  | 'Sin respuesta'
  | 'No le interesa'
  | 'Lo va a pensar'
  | 'Quiere comprar'
  | 'Venta concretada'
export const OFFER_STATUSES: OfferStatus[] = [
  'Por contactar',
  'Sin respuesta',
  'No le interesa',
  'Lo va a pensar',
  'Quiere comprar',
  'Venta concretada',
]
export const STATUS_KEY: Record<OfferStatus, string> = {
  'Por contactar': 'pending',
  'Sin respuesta': 'silent',
  'No le interesa': 'no',
  'Lo va a pensar': 'maybe',
  'Quiere comprar': 'wants',
  'Venta concretada': 'sold',
}

export interface Contact {
  id: string
  name: string // persona o negocio
  contactPerson: string
  city: string
  phone: string // solo dígitos, con código de país (ej. 50499998888)
  notes: string
  lastContactAt: string | null // fecha ISO (AAAA-MM-DD)
  createdAt: string
  updatedAt: string
}

export interface Item {
  id: string
  name: string
  price: number | null // lempiras
  status: ItemStatus
  quantity: number // unidades disponibles; 0 = vendido
  category: string // grupo libre, ej. «Médico» o «Laboratorio» ('' = sin categoría)
  details: string // descripción corta para el catálogo (marca, estado, medidas…)
  photos: string[] // fotos comprimidas (JPEG en data URL); la primera es la portada
  createdAt: string
  updatedAt: string
}

/** Una combinación contacto + artículo */
export interface Offer {
  id: string // `${contactId}|${itemId}`
  contactId: string
  itemId: string
  status: OfferStatus
  lastContactAt: string | null
  note: string
  followUpAt: string | null // fecha ISO opcional para volver a escribir
  unitsSold?: number // unidades descontadas del stock al marcar «Venta concretada»
  createdAt: string
  updatedAt: string
}

export interface Settings {
  id: 'settings'
  template: string
  catalogTitle: string
  catalogFooter: string
}

export const DEFAULT_CATALOG_TITLE = 'Equipos a la venta'
export const DEFAULT_CATALOG_FOOTER = ''
/** Pie que traía la primera versión por error; se borra al cargar. */
const OLD_FOOTER = 'Dr. Dannee Escoto · Consultas por WhatsApp'
export const SUGGESTED_CATEGORIES = ['Médico', 'Laboratorio']

export const DEFAULT_TEMPLATE =
  'Hola, buen día. Tengo a la venta {articulos}. ¿Le interesa que le envíe fotos, precio y detalles?'

interface Schema extends DBSchema {
  contacts: { key: string; value: Contact }
  items: { key: string; value: Item }
  offers: { key: string; value: Offer; indexes: { byContact: string; byItem: string } }
  meta: { key: string; value: Settings }
}

let dbPromise: Promise<IDBPDatabase<Schema>> | null = null
function db() {
  if (!dbPromise) {
    dbPromise = openDB<Schema>('vende-de-todo', 1, {
      upgrade(d) {
        d.createObjectStore('contacts', { keyPath: 'id' })
        d.createObjectStore('items', { keyPath: 'id' })
        const offers = d.createObjectStore('offers', { keyPath: 'id' })
        offers.createIndex('byContact', 'contactId')
        offers.createIndex('byItem', 'itemId')
        d.createObjectStore('meta', { keyPath: 'id' })
      },
    })
  }
  return dbPromise
}

export interface Snapshot {
  contacts: Contact[]
  items: Item[]
  offers: Offer[]
  settings: Settings
}

export async function loadAll(): Promise<Snapshot> {
  const d = await db()
  const [contacts, items, offers, settings] = await Promise.all([
    d.getAll('contacts'),
    d.getAll('items'),
    d.getAll('offers'),
    d.get('meta', 'settings'),
  ])
  return {
    contacts,
    items: items.map(fillItem),
    offers,
    settings: fillSettings(settings),
  }
}

/** Los artículos guardados antes de las fotos no tienen `details` ni `photos`. */
export function fillItem(i: Item): Item {
  return { ...i, quantity: normQty(i.quantity, i.status), category: i.category ?? '', details: i.details ?? '', photos: Array.isArray(i.photos) ? i.photos : [] }
}
export function fillSettings(s: Partial<Settings> | undefined): Settings {
  return {
    id: 'settings',
    template: typeof s?.template === 'string' ? s.template : DEFAULT_TEMPLATE,
    catalogTitle: typeof s?.catalogTitle === 'string' ? s.catalogTitle : DEFAULT_CATALOG_TITLE,
    catalogFooter:
      typeof s?.catalogFooter === 'string' && s.catalogFooter !== OLD_FOOTER ? s.catalogFooter : DEFAULT_CATALOG_FOOTER,
  }
}

export const uid = () =>
  (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36))

export async function putContact(c: Contact) {
  await (await db()).put('contacts', c)
}
export async function putItem(i: Item) {
  await (await db()).put('items', i)
}
export async function putOffer(o: Offer) {
  await (await db()).put('offers', o)
}
export async function putOffers(list: Offer[]) {
  const tx = (await db()).transaction('offers', 'readwrite')
  await Promise.all([...list.map((o) => tx.store.put(o)), tx.done])
}
export async function deleteOffer(id: string) {
  await (await db()).delete('offers', id)
}
export async function putSettings(s: Settings) {
  await (await db()).put('meta', s)
}

export async function deleteContact(id: string) {
  const d = await db()
  const tx = d.transaction(['contacts', 'offers'], 'readwrite')
  const keys = await tx.objectStore('offers').index('byContact').getAllKeys(id)
  await Promise.all([
    tx.objectStore('contacts').delete(id),
    ...keys.map((k) => tx.objectStore('offers').delete(k)),
  ])
  await tx.done
}
export async function deleteItem(id: string) {
  const d = await db()
  const tx = d.transaction(['items', 'offers'], 'readwrite')
  const keys = await tx.objectStore('offers').index('byItem').getAllKeys(id)
  await Promise.all([
    tx.objectStore('items').delete(id),
    ...keys.map((k) => tx.objectStore('offers').delete(k)),
  ])
  await tx.done
}

/* ---------- Respaldo JSON ---------- */

export const BACKUP_APP = 'vende-de-todo'
export const BACKUP_VERSION = 2 // 2: artículos con fotos y descripción

export function buildBackup(s: Snapshot) {
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    contacts: s.contacts,
    items: s.items,
    offers: s.offers,
    settings: s.settings,
  }
}

const isStr = (v: unknown) => typeof v === 'string'
const isStrOrNull = (v: unknown) => v === null || typeof v === 'string'

/** Devuelve el respaldo validado o lanza un Error con un mensaje claro en español. */
export function validateBackup(raw: unknown): Snapshot {
  if (!raw || typeof raw !== 'object') throw new Error('El archivo no tiene el formato de un respaldo.')
  const r = raw as Record<string, unknown>
  if (r.app !== BACKUP_APP) throw new Error('Este archivo no es un respaldo de Vende de Todo.')
  if (typeof r.version !== 'number' || r.version > BACKUP_VERSION)
    throw new Error('El respaldo es de una versión más nueva de la app. Actualizá la app y probá de nuevo.')
  if (!Array.isArray(r.contacts) || !Array.isArray(r.items) || !Array.isArray(r.offers))
    throw new Error('Al respaldo le faltan contactos, artículos o seguimientos.')

  r.contacts.forEach((c: Record<string, unknown>, i: number) => {
    if (!c || !isStr(c.id) || !isStr(c.name) || !isStr(c.phone) || !/^\d{6,15}$/.test(c.phone as string))
      throw new Error(`El contacto número ${i + 1} está incompleto o tiene un teléfono inválido.`)
  })
  r.items.forEach((it: Record<string, unknown>, i: number) => {
    if (!it || !isStr(it.id) || !isStr(it.name) || !ITEM_STATUSES.includes(it.status as ItemStatus))
      throw new Error(`El artículo número ${i + 1} está incompleto.`)
  })
  const cIds = new Set(r.contacts.map((c: Contact) => c.id))
  const iIds = new Set(r.items.map((it: Item) => it.id))
  r.offers.forEach((o: Record<string, unknown>, i: number) => {
    if (
      !o ||
      !isStr(o.id) ||
      !cIds.has(o.contactId as string) ||
      !iIds.has(o.itemId as string) ||
      !OFFER_STATUSES.includes(o.status as OfferStatus) ||
      !isStrOrNull(o.followUpAt) ||
      !isStrOrNull(o.lastContactAt)
    )
      throw new Error(`El seguimiento número ${i + 1} no coincide con ningún contacto o artículo.`)
  })

  const now = new Date().toISOString()
  const contacts: Contact[] = r.contacts.map((c: Partial<Contact>) => ({
    id: c.id!,
    name: c.name!,
    contactPerson: c.contactPerson ?? '',
    city: c.city ?? '',
    phone: c.phone!,
    notes: c.notes ?? '',
    lastContactAt: c.lastContactAt ?? null,
    createdAt: c.createdAt ?? now,
    updatedAt: c.updatedAt ?? now,
  }))
  const items: Item[] = r.items.map((it: Partial<Item>) => ({
    id: it.id!,
    name: it.name!,
    price: typeof it.price === 'number' ? it.price : null,
    status: it.status!,
    quantity: normQty(it.quantity, it.status!),
    category: typeof it.category === 'string' ? it.category : '',
    details: typeof it.details === 'string' ? it.details : '',
    photos: Array.isArray(it.photos)
      ? it.photos.filter((p): p is string => typeof p === 'string' && p.startsWith('data:image/'))
      : [],
    createdAt: it.createdAt ?? now,
    updatedAt: it.updatedAt ?? now,
  }))
  const offers: Offer[] = r.offers.map((o: Partial<Offer>) => ({
    id: o.id!,
    contactId: o.contactId!,
    itemId: o.itemId!,
    status: o.status!,
    lastContactAt: o.lastContactAt ?? null,
    note: o.note ?? '',
    followUpAt: o.followUpAt ?? null,
    unitsSold: typeof o.unitsSold === 'number' && o.unitsSold > 0 ? Math.floor(o.unitsSold) : undefined,
    createdAt: o.createdAt ?? now,
    updatedAt: o.updatedAt ?? now,
  }))
  return { contacts, items, offers, settings: fillSettings(r.settings as Partial<Settings> | undefined) }
}

export async function replaceAll(s: Snapshot) {
  const d = await db()
  const tx = d.transaction(['contacts', 'items', 'offers', 'meta'], 'readwrite')
  await Promise.all([
    tx.objectStore('contacts').clear(),
    tx.objectStore('items').clear(),
    tx.objectStore('offers').clear(),
  ])
  await Promise.all([
    ...s.contacts.map((c) => tx.objectStore('contacts').put(c)),
    ...s.items.map((i) => tx.objectStore('items').put(i)),
    ...s.offers.map((o) => tx.objectStore('offers').put(o)),
    tx.objectStore('meta').put(s.settings),
  ])
  await tx.done
}

export async function getOffer(id: string) {
  return (await db()).get('offers', id)
}
export async function getContact(id: string) {
  return (await db()).get('contacts', id)
}
export async function getItem(id: string) {
  return (await db()).get('items', id)
}
export async function getOffersByContact(contactId: string) {
  return (await db()).getAllFromIndex('offers', 'byContact', contactId)
}

/** Categorías en uso, más las sugeridas, sin repetir y en orden alfabético. */
export function categoriesOf(items: Item[], withSuggested = false): string[] {
  const set = new Map<string, string>()
  for (const c of [...(withSuggested ? SUGGESTED_CATEGORIES : []), ...items.map((i) => i.category.trim())])
    if (c && !set.has(c.toLowerCase())) set.set(c.toLowerCase(), c)
  return [...set.values()].sort((a, b) => a.localeCompare(b))
}

/** Artículos de antes de la cantidad: 1 si está a la venta, 0 si está vendido. */
export function normQty(q: unknown, status: ItemStatus): number {
  if (typeof q === 'number' && isFinite(q) && q >= 0) return Math.floor(q)
  return status === 'Vendido' ? 0 : 1
}
