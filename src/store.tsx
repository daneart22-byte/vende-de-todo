import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import * as db from './data'
import type { Contact, Item, Offer, OfferStatus, Snapshot } from './data'
import { todayISO } from './util'

type Toast = { id: number; text: string }

interface Store extends Snapshot {
  ready: boolean
  contactById: Map<string, Contact>
  itemById: Map<string, Item>
  offersByContact: Map<string, Offer[]>
  offersByItem: Map<string, Offer[]>
  saveContact: (c: Omit<Contact, 'createdAt' | 'updatedAt' | 'lastContactAt'> & Partial<Contact>) => Promise<Contact>
  removeContact: (id: string) => Promise<void>
  saveItem: (i: Omit<Item, 'createdAt' | 'updatedAt' | 'details' | 'photos' | 'category' | 'quantity'> & Partial<Item>) => Promise<Item>
  removeItem: (id: string) => Promise<void>
  ensureOffers: (contactId: string, itemIds: string[]) => Promise<void>
  removeOffer: (id: string) => Promise<void>
  updateOffer: (
    id: string,
    patch: Partial<Pick<Offer, 'status' | 'note' | 'followUpAt' | 'lastContactAt'>>,
    units?: number,
  ) => Promise<void>
  markContacted: (contactId: string, itemIds: string[], followUpAt: string | null) => Promise<void>
  saveSettings: (patch: Partial<Omit<db.Settings, 'id'>>) => Promise<void>
  replaceAll: (s: Snapshot) => Promise<void>
  toast: (text: string) => void
  toasts: Toast[]
}

const Ctx = createContext<Store | null>(null)
export const useStore = () => useContext(Ctx)!

export const offerId = (contactId: string, itemId: string) => `${contactId}|${itemId}`

export function StoreProvider({ children }: { children: ReactNode }) {
  const [snap, setSnap] = useState<Snapshot>({
    contacts: [],
    items: [],
    offers: [],
    settings: db.fillSettings(undefined),
  })
  const [ready, setReady] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])

  // Si se guardan dos cosas seguidas, solo se aplica la lectura más reciente.
  const seq = useRef(0)
  const reload = useCallback(async () => {
    const n = ++seq.current
    const data = await db.loadAll()
    if (n === seq.current) setSnap(data)
  }, [])
  useEffect(() => {
    reload().then(() => setReady(true))
  }, [reload])

  const toast = useCallback((text: string) => {
    const id = Date.now() + Math.random()
    setToasts([{ id, text }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2600)
  }, [])

  const derived = useMemo(() => {
    const contactById = new Map(snap.contacts.map((c) => [c.id, c]))
    const itemById = new Map(snap.items.map((i) => [i.id, i]))
    const offersByContact = new Map<string, Offer[]>()
    const offersByItem = new Map<string, Offer[]>()
    for (const o of snap.offers) {
      if (!offersByContact.has(o.contactId)) offersByContact.set(o.contactId, [])
      offersByContact.get(o.contactId)!.push(o)
      if (!offersByItem.has(o.itemId)) offersByItem.set(o.itemId, [])
      offersByItem.get(o.itemId)!.push(o)
    }
    return { contactById, itemById, offersByContact, offersByItem }
  }, [snap])

  const store: Store = {
    ...snap,
    ...derived,
    ready,
    toasts,
    toast,
    async saveContact(c) {
      const now = new Date().toISOString()
      const prev = await db.getContact(c.id)
      const full: Contact = {
        lastContactAt: null,
        ...prev,
        ...c,
        createdAt: prev?.createdAt ?? now,
        updatedAt: now,
      }
      await db.putContact(full)
      await reload()
      return full
    },
    async removeContact(id) {
      await db.deleteContact(id)
      await reload()
    },
    async saveItem(i) {
      const now = new Date().toISOString()
      const prev = await db.getItem(i.id)
      const merged: Item = { details: '', photos: [], category: '', quantity: 1, ...(prev && db.fillItem(prev)), ...i, createdAt: prev?.createdAt ?? now, updatedAt: now }
      const full = withStock(merged, prev ? db.fillItem(prev) : undefined)
      await db.putItem(full)
      await reload()
      return full
    },
    async removeItem(id) {
      await db.deleteItem(id)
      await reload()
    },
    async ensureOffers(contactId, itemIds) {
      const now = new Date().toISOString()
      const existing = new Set((await db.getOffersByContact(contactId)).map((o) => o.itemId))
      const fresh: Offer[] = itemIds
        .filter((id) => !existing.has(id))
        .map((itemId) => ({
          id: offerId(contactId, itemId),
          contactId,
          itemId,
          status: 'Por contactar',
          lastContactAt: null,
          note: '',
          followUpAt: null,
          createdAt: now,
          updatedAt: now,
        }))
      if (fresh.length) {
        await db.putOffers(fresh)
        await reload()
      }
    },
    async removeOffer(id) {
      await db.deleteOffer(id)
      await reload()
    },
    async updateOffer(id, patch, units) {
      const o = await db.getOffer(id) // siempre leer lo último guardado
      if (!o) return
      const next: Offer = { ...o, ...patch, updatedAt: new Date().toISOString() }
      if (patch.status && patch.status !== o.status) {
        if (patch.status !== 'Por contactar') next.lastContactAt = todayISO()
        // Supuestos: cuando la venta se cierra o no le interesa, ya no hace falta recordatorio.
        if (patch.status === 'Venta concretada' || patch.status === 'No le interesa') next.followUpAt = null
      }
      // Stock: «Venta concretada» descuenta unidades; si se deshace, se devuelven.
      const raw = await db.getItem(o.itemId)
      const item = raw && db.fillItem(raw)
      if (item && patch.status && patch.status !== o.status) {
        let qty = item.quantity
        if (patch.status === 'Venta concretada') {
          const dec = Math.min(Math.max(1, Math.floor(units ?? 1)), qty)
          qty -= dec
          next.unitsSold = dec
        } else if (o.status === 'Venta concretada') {
          qty += o.unitsSold ?? (item.status === 'Vendido' ? 1 : 0) // ventas de antes de la cantidad: 1 unidad
          next.unitsSold = undefined
        }
        if (qty !== item.quantity) {
          const status = qty === 0 ? 'Vendido' : item.status === 'Vendido' ? 'Disponible' : item.status
          await db.putItem({ ...item, quantity: qty, status, updatedAt: next.updatedAt })
        }
      }
      await db.putOffer(next)
      if (next.lastContactAt && next.lastContactAt !== o.lastContactAt) {
        const c = await db.getContact(o.contactId)
        if (c && (!c.lastContactAt || c.lastContactAt < next.lastContactAt))
          await db.putContact({ ...c, lastContactAt: next.lastContactAt })
      }
      await reload()
    },
    async markContacted(contactId, itemIds, followUpAt) {
      const today = todayISO()
      const now = new Date().toISOString()
      const c = await db.getContact(contactId)
      if (c) await db.putContact({ ...c, lastContactAt: today, updatedAt: now })
      const offers = (await db.getOffersByContact(contactId)).filter((o) => itemIds.includes(o.itemId))
      await db.putOffers(
        offers.map((o) => ({
          ...o,
          status: o.status === 'Por contactar' ? ('Sin respuesta' as OfferStatus) : o.status,
          lastContactAt: today,
          followUpAt: followUpAt ?? o.followUpAt,
          updatedAt: now,
        })),
      )
      await reload()
    },
    async saveSettings(patch) {
      await db.putSettings({ ...snap.settings, ...patch, id: 'settings' })
      await reload()
    },
    async replaceAll(s) {
      await db.replaceAll(s)
      await reload()
    },
  }

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>
}

/** Mantiene juntos la cantidad y el estado del artículo. */
function withStock(i: Item, prev?: Item): Item {
  let quantity = Math.max(0, Math.floor(Number.isFinite(i.quantity) ? i.quantity : 1))
  let status = i.status
  const wasSold = prev?.status === 'Vendido'
  if (status === 'Vendido' && !wasSold) quantity = 0 // lo marcaron vendido a mano
  else if (status !== 'Vendido' && quantity === 0) {
    if (wasSold) quantity = 1 // lo volvieron a poner a la venta
    else status = 'Vendido'
  } else if (status === 'Vendido' && quantity > 0) status = 'Disponible' // le sumaron unidades
  return { ...i, quantity, status }
}
