// Guarda una copia de la app para que abra aunque no haya internet.
const CACHE = 'vende-de-todo-v1' // versión del archivo: avisos 1
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})
self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone()
          caches.open(CACHE).then((c) => c.put(req, copy))
        }
        return res
      })
      .catch(() => caches.match(req).then((r) => r || caches.match('./'))),
  )
})

/* ---------- Avisos de seguimientos ----------
 * Sin servidor: Chrome despierta a la app instalada de vez en cuando (Periodic Background Sync,
 * más o menos una vez al día, cuando él decide) y ahí revisamos si hay seguimientos para hoy.
 */
const pad = (n) => String(n).padStart(2, '0')
const todayISO = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function readAll() {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('vende-de-todo')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      if (!db.objectStoreNames.contains('offers')) return resolve(null)
      const tx = db.transaction(['offers', 'contacts', 'items', 'meta'], 'readonly')
      const out = {}
      const get = (store, key) => {
        const r = key ? tx.objectStore(store).get(key) : tx.objectStore(store).getAll()
        r.onsuccess = () => (out[key || store] = r.result)
      }
      get('offers'); get('contacts'); get('items'); get('meta', 'avisos')
      tx.oncomplete = () => { db.close(); resolve(out) }
      tx.onerror = () => reject(tx.error)
    }
  })
}

function markNotified(date) {
  return new Promise((resolve) => {
    const open = indexedDB.open('vende-de-todo')
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction('meta', 'readwrite')
      tx.objectStore('meta').put({ id: 'avisos', lastNotified: date })
      tx.oncomplete = () => { db.close(); resolve() }
      tx.onerror = () => resolve()
    }
    open.onerror = () => resolve()
  })
}

async function notifyDue({ force = false } = {}) {
  const data = await readAll()
  if (!data) return
  const today = todayISO()
  const hour = new Date().getHours()
  // Ni de madrugada ni de noche, y una sola vez por día.
  if (!force && (hour < 7 || hour >= 21)) return
  if (!force && data.avisos && data.avisos.lastNotified === today) return
  const contacts = new Map(data.contacts.map((c) => [c.id, c]))
  const items = new Map(data.items.map((i) => [i.id, i]))
  const due = data.offers.filter((o) => o.followUpAt && o.followUpAt <= today && contacts.has(o.contactId))
  if (!due.length) return
  const byContact = new Map()
  for (const o of due) {
    if (!byContact.has(o.contactId)) byContact.set(o.contactId, [])
    const it = items.get(o.itemId)
    if (it) byContact.get(o.contactId).push(it.name)
  }
  const lines = [...byContact].map(([cid, names]) => `${contacts.get(cid).name}${names.length ? `: ${names.join(', ')}` : ''}`)
  const n = byContact.size
  await self.registration.showNotification(
    n === 1 ? 'Hoy tenés que escribirle a 1 contacto' : `Hoy tenés que escribirles a ${n} contactos`,
    {
      body: lines.slice(0, 4).join('\n') + (lines.length > 4 ? `\ny ${lines.length - 4} más` : ''),
      icon: 'icon-192.png',
      badge: 'icon-192.png',
      tag: 'seguimientos-del-dia',
      data: { url: './#/seguimientos' },
    },
  )
  await markNotified(today)
}

self.addEventListener('periodicsync', (e) => {
  if (e.tag === 'recordatorios') e.waitUntil(notifyDue())
})

// La app pide un aviso de prueba o una revisión al abrirse.
self.addEventListener('message', (e) => {
  if (e.data === 'probar-avisos') e.waitUntil(notifyDue({ force: true }))
})

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = new URL(e.notification.data?.url || './', self.registration.scope).href
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) {
          c.navigate?.(url)
          return c.focus()
        }
      }
      return self.clients.openWindow(url)
    }),
  )
})
