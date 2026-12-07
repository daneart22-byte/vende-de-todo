import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { StoreProvider, useStore } from './store'
import { buildBackup, validateBackup, DEFAULT_TEMPLATE, type Contact, type Item, type Snapshot } from './data'
import { ContactForm, ItemForm, WhatsAppSheet } from './sheets'
import { CatalogSheet } from './catalogSheet'
import { UpdateBanner } from './update'
import { ContactDetail, ContactList, FollowUps, ItemDetail, ItemList, NavCtx, type Nav } from './views'
import { Empty, Icon, Sheet, useIsDesktop, type IconName } from './ui'
import { todayISO } from './util'

type Tab = 'seguimientos' | 'contactos' | 'articulos'

function parseHash(h: string): { tab: Tab; id?: string } {
  const [, tab, id] = h.replace(/^#/, '').split('/')
  if (tab === 'contactos' || tab === 'articulos') return { tab, id }
  return { tab: 'seguimientos' }
}

function useHash() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const f = () => setHash(location.hash)
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  return hash
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  )
}

type Modal =
  | { kind: 'wa'; contactId: string; preselect?: string[] }
  | { kind: 'contact'; contact?: Contact }
  | { kind: 'item'; item?: Item }
  | { kind: 'backup' }
  | { kind: 'catalog' }
  | null

function Shell() {
  const s = useStore()
  const hash = useHash()
  const route = parseHash(hash)
  const desktop = useIsDesktop()
  const [modal, setModal] = useState<Modal>(null)

  const nav: Nav = useMemo(
    () => ({
      go: (h) => {
        if (location.hash !== h) location.hash = h
      },
      whatsapp: (contactId, preselect) => setModal({ kind: 'wa', contactId, preselect }),
      editContact: (contact) => setModal({ kind: 'contact', contact }),
      editItem: (item) => setModal({ kind: 'item', item }),
      catalog: () => setModal({ kind: 'catalog' }),
    }),
    [],
  )
  const close = useCallback(() => setModal(null), [])

  const pending = s.offers.filter((o) => o.followUpAt && o.followUpAt <= todayISO()).length

  const tabs: { id: Tab; label: string; icon: IconName; badge?: number }[] = [
    { id: 'seguimientos', label: 'Seguimientos', icon: 'bell', badge: pending },
    { id: 'contactos', label: 'Contactos', icon: 'people' },
    { id: 'articulos', label: 'Artículos', icon: 'box' },
  ]

  const addLabel = route.tab === 'articulos' ? 'Agregar artículo' : 'Agregar contacto'
  const onAdd = () => (route.tab === 'articulos' ? nav.editItem() : nav.editContact())

  let main: React.ReactNode
  if (!s.ready) main = null
  else if (route.tab === 'seguimientos') main = <FollowUps />
  else {
    const List = route.tab === 'contactos' ? ContactList : ItemList
    const Detail = route.tab === 'contactos' ? ContactDetail : ItemDetail
    if (desktop) {
      main = (
        <div className="split">
          <List selectedId={route.id} />
          <div className="pane">
            {route.id ? (
              <Detail id={route.id} showBack={false} />
            ) : (
              <Empty title={route.tab === 'contactos' ? 'Elegí un contacto de la lista' : 'Elegí un artículo de la lista'} />
            )}
          </div>
        </div>
      )
    } else main = route.id ? <Detail id={route.id} showBack /> : <List />
  }

  const waContact = modal?.kind === 'wa' ? s.contactById.get(modal.contactId) : undefined

  return (
    <NavCtx.Provider value={nav}>
      <div className="app">
        <aside className="rail">
          <div className="brand">
            <span className="mark" aria-hidden="true">
              <Icon name="whatsapp" size={22} />
            </span>
            <div>
              <p className="wordmark">Vende de Todo</p>
              <p className="tagline">Organizá tus ventas por WhatsApp</p>
            </div>
          </div>
          <button className="btn add" onClick={onAdd}>
            <Icon name="plus" /> {addLabel}
          </button>
          <nav className="tabs" aria-label="Secciones">
            {tabs.map((t) => (
              <a key={t.id} href={`#/${t.id}`} className={`tab ${route.tab === t.id ? 'on' : ''}`} aria-current={route.tab === t.id ? 'page' : undefined}>
                <Icon name={t.icon} size={22} />
                <span>{t.label}</span>
                {!!t.badge && <span className="badge">{t.badge}</span>}
              </a>
            ))}
          </nav>
          <button className="rail-link" onClick={() => setModal({ kind: 'backup' })}>
            <Icon name="gear" size={18} /> Respaldo y mensaje
          </button>
        </aside>

        <header className="topbar">
          <div className="brand">
            <span className="mark" aria-hidden="true">
              <Icon name="whatsapp" size={20} />
            </span>
            <div>
              <p className="wordmark">Vende de Todo</p>
              <p className="tagline">Organizá tus ventas por WhatsApp</p>
            </div>
          </div>
          <button className="icon-btn on-dark" onClick={() => setModal({ kind: 'backup' })} aria-label="Respaldo y mensaje">
            <Icon name="gear" />
          </button>
        </header>

        <main className="main">{main}</main>

        {!(route.id && route.tab === 'contactos') && (
          <button className="fab" onClick={onAdd}>
            <Icon name="plus" size={24} /> {addLabel}
          </button>
        )}

        <nav className="bottom-nav" aria-label="Secciones">
          {tabs.map((t) => (
            <a key={t.id} href={`#/${t.id}`} className={`bn ${route.tab === t.id ? 'on' : ''}`} aria-current={route.tab === t.id ? 'page' : undefined}>
              <span className="bn-icon">
                <Icon name={t.icon} size={24} />
                {!!t.badge && <span className="badge">{t.badge}</span>}
              </span>
              <span>{t.label}</span>
            </a>
          ))}
        </nav>

        {modal?.kind === 'wa' && waContact && <WhatsAppSheet contact={waContact} preselect={modal.preselect} onClose={close} />}
        {modal?.kind === 'contact' && (
          <ContactForm
            contact={modal.contact}
            onClose={close}
            onOpenExisting={(id) => {
              close()
              nav.go(`#/contactos/${id}`)
            }}
            onSaved={(c, thenWa) => {
              nav.go(`#/contactos/${c.id}`)
              setModal(thenWa ? { kind: 'wa', contactId: c.id } : null)
            }}
          />
        )}
        {modal?.kind === 'item' && <ItemForm item={modal.item} onClose={close} onSaved={(i) => nav.go(`#/articulos/${i.id}`)} />}
        {modal?.kind === 'backup' && <BackupSheet onClose={close} />}
        {modal?.kind === 'catalog' && <CatalogSheet onClose={close} />}

        <UpdateBanner />

        <div className="toasts" role="status" aria-live="polite">
          {s.toasts.map((t) => (
            <div key={t.id} className="toast">
              <Icon name="check" size={18} /> {t.text}
            </div>
          ))}
        </div>
      </div>
    </NavCtx.Provider>
  )
}

/* ===================== Respaldo y mensaje ===================== */

function BackupSheet({ onClose }: { onClose: () => void }) {
  const s = useStore()
  const [template, setTemplate] = useState(s.settings.template)
  const [pending, setPending] = useState<Snapshot | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const exportJson = () => {
    const data = JSON.stringify(buildBackup(s), null, 2)
    const blob = new Blob([data], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `vende-de-todo-respaldo-${todayISO()}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    s.toast('Respaldo descargado')
  }

  const onFile = async (f: File | undefined) => {
    setError(null)
    setPending(null)
    if (!f) return
    try {
      const text = await f.text()
      let raw: unknown
      try {
        raw = JSON.parse(text)
      } catch {
        throw new Error('El archivo no se puede leer. Elegí el .json que descargaste con «Descargar respaldo».')
      }
      setPending(validateBackup(raw))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const photoCount = s.items.reduce((n, i) => n + i.photos.length, 0)
  const photoMB = (s.items.reduce((n, i) => n + i.photos.reduce((m, p) => m + p.length, 0), 0) / 1048576).toFixed(1)
  const hasData = s.contacts.length + s.items.length + s.offers.length > 0

  return (
    <Sheet title="Respaldo y mensaje" onClose={onClose}>
      <section className="settings-block">
        <h3>Mensaje inicial</h3>
        <p className="muted small">Donde dice {'{articulos}'} va la lista de artículos que elijas.</p>
        <textarea rows={4} value={template} onChange={(e) => setTemplate(e.target.value)} />
        <div className="row-btns left">
          <button
            className="btn primary"
            disabled={template === s.settings.template}
            onClick={async () => {
              await s.saveSettings({ template })
              s.toast('Mensaje guardado')
            }}
          >
            Guardar mensaje
          </button>
          {template !== DEFAULT_TEMPLATE && (
            <button className="link-btn" onClick={() => setTemplate(DEFAULT_TEMPLATE)}>
              Usar el mensaje original
            </button>
          )}
        </div>
      </section>

      <section className="settings-block">
        <h3>Respaldo</h3>
        <p className="muted small">
          Tus datos se guardan solo en este navegador. Descargá un respaldo seguido y usalo para pasar todo entre la computadora y el
          celular.
        </p>
        <p className="small">
          Ahora tenés {s.contacts.length} contactos, {s.items.length} artículos y {s.offers.length} seguimientos.
          {photoCount > 0 && ` El respaldo incluye las ${photoCount} fotos (${photoMB} MB aprox.).`}
        </p>
        <div className="row-btns left">
          <button className="btn primary" onClick={exportJson}>
            <Icon name="save" /> Descargar respaldo
          </button>
          <button className="btn ghost" onClick={() => fileRef.current?.click()}>
            <Icon name="upload" /> Restaurar respaldo
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        </div>
        {error && (
          <p className="err block" role="alert">
            {error}
          </p>
        )}
        {pending && (
          <div className="warn" role="alert">
            <p>
              El respaldo tiene {pending.contacts.length} contactos, {pending.items.length} artículos y {pending.offers.length}{' '}
              seguimientos.
            </p>
            {hasData && (
              <p>
                <strong>Se van a reemplazar todos los datos que tenés ahora en este navegador.</strong>
              </p>
            )}
            <div className="row-btns left">
              <button
                className="btn danger"
                onClick={async () => {
                  await s.replaceAll(pending)
                  setPending(null)
                  setTemplate(pending.settings.template)
                  s.toast('Respaldo restaurado')
                }}
              >
                {hasData ? 'Reemplazar mis datos' : 'Restaurar'}
              </button>
              <button className="btn ghost" onClick={() => setPending(null)}>
                Cancelar
              </button>
            </div>
          </div>
        )}
      </section>
    </Sheet>
  )
}
