import { useMemo, useRef, useState } from 'react'
import { useStore } from './store'
import { ITEM_STATUSES, uid, type Contact, type Item, type ItemStatus } from './data'
import { Icon, ItemTag, Sheet, Thumb, useIsDesktop } from './ui'
import { addDays, buildMessage, formatPhone, lempiras, normalizePhone, phoneProblem, todayISO, waLink } from './util'
import { askPersistentStorage, canShareFiles, compressPhoto, copyPhoto, MAX_PHOTOS, shareFiles, toFiles } from './photos'

/** Texto que acompaña las fotos de un artículo. */
export function itemCaption(i: Item): string {
  return [`*${i.name}*`, i.price === null ? 'Precio a consultar' : lempiras(i.price), i.details.trim()].filter(Boolean).join('\n')
}

/**
 * Manda las fotos de uno o varios artículos con su nombre y precio.
 * En el celular abre el menú Compartir (ahí se elige WhatsApp y el chat); en la computadora, si no se puede, las descarga.
 */
export async function shareItems(items: Item[], toast: (t: string) => void) {
  const withPhotos = items.filter((i) => i.photos.length)
  const files = withPhotos.flatMap((i) => toFiles(i.photos, i.name))
  const text = items.map(itemCaption).join('\n\n')
  if (!files.length) {
    try {
      await navigator.clipboard.writeText(text)
      toast('No hay fotos. Copié el nombre y precio para pegar en el chat')
    } catch {
      toast('Este artículo no tiene fotos')
    }
    return
  }
  const r = await shareFiles(files, text)
  if (r === 'downloaded') {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      /* no pasa nada */
    }
    toast('Fotos descargadas: arrastralas al chat de WhatsApp Web. El texto quedó copiado')
  }
}

/** Botón para mandar las fotos de los artículos elegidos. */
export function SharePhotosButton({ items, className = 'btn ghost' }: { items: Item[]; className?: string }) {
  const s = useStore()
  const desktop = useIsDesktop()
  const count = items.reduce((n, i) => n + i.photos.length, 0)
  const [busy, setBusy] = useState(false)
  if (!count) return null
  const single = items.length === 1 && items[0].photos.length >= 1
  return (
    <span className="share-photos">
      <button
        type="button"
        className={className}
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          try {
            await shareItems(items, s.toast)
          } finally {
            setBusy(false)
          }
        }}
      >
        <Icon name="share" size={18} /> {canShareFiles() ? 'Enviar' : 'Descargar'} {count === 1 ? 'la foto' : `${count} fotos`}
      </button>
      {desktop && single && (
        <button
          type="button"
          className="link-btn"
          onClick={async () => {
            const ok = await copyPhoto(items[0].photos[0])
            s.toast(ok ? 'Foto copiada: pegala en el chat con Ctrl+V' : 'Este navegador no deja copiar la foto')
          }}
        >
          <Icon name="copy" size={16} /> Copiar portada
        </button>
      )}
    </span>
  )
}

/* ================= WhatsApp ================= */

const REMIND = [
  { label: 'Mañana', days: 1 },
  { label: 'En 3 días', days: 3 },
  { label: 'En 1 semana', days: 7 },
  { label: 'Sin recordatorio', days: null },
] as const

export function WhatsAppSheet({
  contact,
  preselect,
  onClose,
}: {
  contact: Contact
  preselect?: string[]
  onClose: () => void
}) {
  const s = useStore()
  const offered = (s.offersByContact.get(contact.id) ?? []).map((o) => o.itemId)
  const initial = preselect ?? offered.filter((id) => s.itemById.get(id)?.status !== 'Vendido')
  const [selected, setSelected] = useState<string[]>(initial)
  const choices = useMemo(
    () =>
      [...s.items]
        .filter((i) => i.status !== 'Vendido' || selected.includes(i.id))
        .sort((a, b) => Number(offered.includes(b.id)) - Number(offered.includes(a.id)) || a.name.localeCompare(b.name)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s.items],
  )
  const names = (ids: string[]) => ids.map((id) => s.itemById.get(id)?.name ?? '').filter(Boolean)
  const [message, setMessage] = useState(() => buildMessage(s.settings.template, names(initial)))
  const [edited, setEdited] = useState(false)
  const [opened, setOpened] = useState(false)
  const [remind, setRemind] = useState<number | null>(3)

  const toggle = (id: string) => {
    const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]
    setSelected(next)
    if (!edited) setMessage(buildMessage(s.settings.template, names(next)))
  }

  const link = waLink(contact.phone, message)
  const selectedItems = selected.map((id) => s.itemById.get(id)).filter((i): i is Item => !!i)

  const onOpen = async () => {
    // Abrir el chat no cambia ningún estado; solo deja anotados los artículos ofrecidos como "Por contactar".
    await s.ensureOffers(contact.id, selected)
    setOpened(true)
  }

  const onMark = async () => {
    await s.ensureOffers(contact.id, selected)
    await s.markContacted(contact.id, selected, remind === null ? null : addDays(todayISO(), remind))
    s.toast(`${contact.name}: marcado como contactado`)
    onClose()
  }

  return (
    <Sheet
      title={`Escribir a ${contact.name}`}
      onClose={onClose}
      footer={
        <div className="wa-foot">
          <a
            className="btn wa big"
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onOpen}
          >
            <Icon name="whatsapp" size={22} /> Abrir WhatsApp
          </a>
          {selectedItems.some((i) => i.photos.length) && (
            <div className="wa-photos">
              <p className="hint">
                {opened
                  ? 'Ahora mandale las fotos: tocá el botón, elegí WhatsApp y el chat de ' + contact.name + '.'
                  : 'Primero abrí el chat con el mensaje; después volvé y mandale las fotos.'}
              </p>
              <SharePhotosButton items={selectedItems} />
            </div>
          )}
          {opened && (
            <div className="after-open">
              <p className="hint">¿Ya enviaste el mensaje?</p>
              <div className="chips" role="radiogroup" aria-label="Recordarme volver a escribir">
                {REMIND.map((r) => (
                  <button
                    key={r.label}
                    role="radio"
                    aria-checked={remind === r.days}
                    className={`chip ${remind === r.days ? 'on' : ''}`}
                    onClick={() => setRemind(r.days)}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <button className="btn primary big" onClick={onMark}>
                <Icon name="check" /> Marcar como contactado
              </button>
            </div>
          )}
        </div>
      }
    >
      <p className="muted small">{formatPhone(contact.phone)}</p>

      <fieldset className="pick">
        <legend>Artículos para ofrecer</legend>
        {choices.length === 0 && <p className="muted">Todavía no cargaste artículos. Podés escribir el mensaje igual.</p>}
        {choices.map((i) => (
          <label key={i.id} className={`pick-row ${selected.includes(i.id) ? 'on' : ''}`}>
            <input type="checkbox" checked={selected.includes(i.id)} onChange={() => toggle(i.id)} />
            <Thumb src={i.photos[0]} size={44} />
            <span className="pick-name">{i.name}</span>
            <span className="pick-meta">{lempiras(i.price)}</span>
            {i.status !== 'Disponible' && <ItemTag status={i.status} />}
          </label>
        ))}
      </fieldset>

      <label className="field">
        <span className="field-label">Mensaje</span>
        <textarea
          rows={5}
          value={message}
          onChange={(e) => {
            setMessage(e.target.value)
            setEdited(true)
          }}
        />
      </label>
      {edited && (
        <button
          className="link-btn"
          onClick={() => {
            setMessage(buildMessage(s.settings.template, names(selected)))
            setEdited(false)
          }}
        >
          Volver al mensaje original
        </button>
      )}
    </Sheet>
  )
}

/* ================= Contacto ================= */

export function ContactForm({
  contact,
  onClose,
  onSaved,
  onOpenExisting,
}: {
  contact?: Contact
  onClose: () => void
  onSaved: (c: Contact, thenWhatsApp: boolean) => void
  onOpenExisting: (id: string) => void
}) {
  const s = useStore()
  const [name, setName] = useState(contact?.name ?? '')
  const [phoneRaw, setPhoneRaw] = useState(contact ? formatPhone(contact.phone) : '')
  const [contactPerson, setContactPerson] = useState(contact?.contactPerson ?? '')
  const [city, setCity] = useState(contact?.city ?? '')
  const [notes, setNotes] = useState(contact?.notes ?? '')
  const [tried, setTried] = useState(false)
  const [allowDup, setAllowDup] = useState(false)

  const digits = normalizePhone(phoneRaw)
  const phoneErr = phoneProblem(digits)
  const dup = digits ? s.contacts.find((c) => c.phone === digits && c.id !== contact?.id) : undefined
  const nameErr = name.trim() ? null : 'Escribí el nombre de la persona o del negocio.'

  const save = async (thenWa: boolean) => {
    setTried(true)
    if (nameErr || phoneErr || (dup && !allowDup)) return
    const saved = await s.saveContact({
      id: contact?.id ?? uid(),
      name: name.trim(),
      contactPerson: contactPerson.trim(),
      city: city.trim(),
      phone: digits,
      notes: notes.trim(),
    })
    s.toast(contact ? 'Contacto guardado' : 'Contacto agregado')
    onSaved(saved, thenWa)
  }

  return (
    <Sheet
      title={contact ? 'Editar contacto' : 'Agregar contacto'}
      onClose={onClose}
      footer={
        <div className="row-btns">
          <button className="btn ghost" onClick={() => save(false)}>
            Guardar
          </button>
          <button className="btn wa" onClick={() => save(true)}>
            <Icon name="whatsapp" /> Guardar y abrir WhatsApp
          </button>
        </div>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save(false)
        }}
      >
        <label className="field">
          <span className="field-label">Persona o negocio</span>
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej. Clínica San Jorge"
            aria-invalid={tried && !!nameErr}
          />
          {tried && nameErr && <span className="err">{nameErr}</span>}
        </label>

        <label className="field">
          <span className="field-label">WhatsApp</span>
          <div className="phone-input">
            <span className="cc" aria-hidden="true">
              {phoneRaw.trim().startsWith('+') || phoneRaw.trim().startsWith('00') ? '' : '+504'}
            </span>
            <input
              inputMode="tel"
              autoComplete="tel"
              value={phoneRaw}
              onChange={(e) => {
                setPhoneRaw(e.target.value)
                setAllowDup(false)
              }}
              placeholder="9999-8888"
              aria-invalid={tried && !!phoneErr}
            />
          </div>
          {digits && !phoneErr && <span className="hint">Se guarda como {formatPhone(digits)}</span>}
          {!digits && <span className="hint">Para otro país, empezá con + y el código. Ej. +1 305 555 0100</span>}
          {tried && phoneErr && <span className="err">{phoneErr}</span>}
          {dup && (
            <div className="warn" role="alert">
              Este número ya está guardado como <strong>{dup.name}</strong>.
              <div className="warn-actions">
                <button type="button" className="link-btn" onClick={() => onOpenExisting(dup.id)}>
                  Ver ese contacto
                </button>
                {!allowDup && (
                  <button type="button" className="link-btn" onClick={() => setAllowDup(true)}>
                    Guardar igual
                  </button>
                )}
              </div>
            </div>
          )}
        </label>

        <div className="two">
          <label className="field">
            <span className="field-label">Persona de contacto (opcional)</span>
            <input value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} placeholder="Ej. Lic. Mejía" />
          </label>
          <label className="field">
            <span className="field-label">Ciudad (opcional)</span>
            <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Ej. San Pedro Sula" />
          </label>
        </div>
        <label className="field">
          <span className="field-label">Notas (opcional)</span>
          <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Dónde lo encontraste, qué busca…" />
        </label>
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}

/* ================= Artículo ================= */

export function ItemForm({ item, onClose, onSaved }: { item?: Item; onClose: () => void; onSaved?: (i: Item) => void }) {
  const s = useStore()
  const [name, setName] = useState(item?.name ?? '')
  const [price, setPrice] = useState(item?.price != null ? String(item.price) : '')
  const [status, setStatus] = useState<ItemStatus>(item?.status ?? 'Disponible')
  const [details, setDetails] = useState(item?.details ?? '')
  const [photos, setPhotos] = useState<string[]>(item?.photos ?? [])
  const [loadingPhotos, setLoadingPhotos] = useState(0)
  const [tried, setTried] = useState(false)
  const priceNum = price.trim() === '' ? null : Number(price.replace(/[,\s]/g, ''))
  const priceErr = priceNum !== null && (isNaN(priceNum) || priceNum < 0) ? 'Escribí el precio solo con números.' : null
  const nameErr = name.trim() ? null : 'Escribí el nombre del artículo.'

  const save = async () => {
    setTried(true)
    if (nameErr || priceErr || loadingPhotos) return
    const saved = await s.saveItem({
      id: item?.id ?? uid(),
      name: name.trim(),
      price: priceNum,
      status,
      details: details.trim(),
      photos,
    })
    s.toast(item ? 'Artículo guardado' : 'Artículo agregado')
    onSaved?.(saved)
    onClose()
  }

  return (
    <Sheet
      title={item ? 'Editar artículo' : 'Agregar artículo'}
      onClose={onClose}
      footer={
        <button className="btn primary big" onClick={save} disabled={loadingPhotos > 0}>
          {loadingPhotos > 0 ? 'Preparando fotos…' : item ? 'Guardar artículo' : 'Agregar artículo'}
        </button>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <label className="field">
          <span className="field-label">Nombre</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej. Camilla de exploración" />
          {tried && nameErr && <span className="err">{nameErr}</span>}
        </label>
        <PhotoEditor photos={photos} onChange={setPhotos} loading={loadingPhotos} setLoading={setLoadingPhotos} />
        <label className="field">
          <span className="field-label">Precio en lempiras</span>
          <div className="phone-input">
            <span className="cc" aria-hidden="true">L</span>
            <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Ej. 12500" />
          </div>
          {tried && priceErr && <span className="err">{priceErr}</span>}
        </label>
        <label className="field">
          <span className="field-label">Detalles (opcional, salen en el catálogo)</span>
          <textarea
            rows={2}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder="Ej. Marca Welch Allyn, poco uso, incluye cargador"
          />
        </label>
        <fieldset className="field">
          <legend className="field-label">Estado</legend>
          <div className="seg">
            {ITEM_STATUSES.map((st) => (
              <button type="button" key={st} className={`seg-btn ${status === st ? 'on' : ''}`} aria-pressed={status === st} onClick={() => setStatus(st)}>
                {st}
              </button>
            ))}
          </div>
        </fieldset>
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}

function PhotoEditor({
  photos,
  onChange,
  loading,
  setLoading,
}: {
  photos: string[]
  onChange: React.Dispatch<React.SetStateAction<string[]>>
  loading: number
  setLoading: (n: number) => void
}) {
  const desktop = useIsDesktop()
  const camRef = useRef<HTMLInputElement>(null)
  const galRef = useRef<HTMLInputElement>(null)
  const [err, setErr] = useState<string | null>(null)
  const room = MAX_PHOTOS - photos.length

  const add = async (list: FileList | null) => {
    setErr(null)
    const files = [...(list ?? [])].filter((f) => f.type.startsWith('image/'))
    if (!files.length) return
    const take = files.slice(0, room)
    if (files.length > room) setErr(`Entran hasta ${MAX_PHOTOS} fotos por artículo. Agregué ${take.length}.`)
    setLoading(take.length)
    askPersistentStorage()
    const out: string[] = []
    for (const f of take) {
      try {
        out.push(await compressPhoto(f))
      } catch {
        setErr('Una de las fotos no se pudo leer. Probá con otra.')
      }
    }
    onChange((prev) => [...prev, ...out].slice(0, MAX_PHOTOS))
    setLoading(0)
    if (camRef.current) camRef.current.value = ''
    if (galRef.current) galRef.current.value = ''
  }

  return (
    <div className="field">
      <span className="field-label">Fotos {photos.length > 0 && `(${photos.length} de ${MAX_PHOTOS})`}</span>
      {photos.length > 0 && (
        <ul className="photo-grid">
          {photos.map((p, n) => (
            <li key={n} className={n === 0 ? 'cover' : ''}>
              <img src={p} alt={`Foto ${n + 1}`} />
              {n === 0 ? (
                <span className="cover-tag">Portada</span>
              ) : (
                <button type="button" className="make-cover" onClick={() => onChange([p, ...photos.filter((_, k) => k !== n)])}>
                  Usar de portada
                </button>
              )}
              <button
                type="button"
                className="photo-x"
                aria-label={`Quitar foto ${n + 1}`}
                onClick={() => onChange(photos.filter((_, k) => k !== n))}
              >
                <Icon name="close" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {loading > 0 && <p className="hint">Achicando {loading === 1 ? 'la foto' : `${loading} fotos`} para que ocupen poco…</p>}
      {room > 0 && (
        <div className="row-btns left">
          {!desktop && (
            <button type="button" className="btn ghost" onClick={() => camRef.current?.click()} disabled={loading > 0}>
              <Icon name="camera" /> Tomar foto
            </button>
          )}
          <button type="button" className="btn ghost" onClick={() => galRef.current?.click()} disabled={loading > 0}>
            <Icon name="image" /> {desktop ? 'Agregar fotos' : 'Elegir de la galería'}
          </button>
        </div>
      )}
      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => add(e.target.files)} />
      <input ref={galRef} type="file" accept="image/*" multiple hidden onChange={(e) => add(e.target.files)} />
      {err && <span className="err">{err}</span>}
    </div>
  )
}

/* ================= Elegir artículos / contactos ================= */

export function PickSheet<T extends { id: string }>({
  title,
  options,
  render,
  onClose,
  onPick,
  action,
  emptyText,
}: {
  title: string
  options: T[]
  render: (o: T) => React.ReactNode
  onClose: () => void
  onPick: (ids: string[]) => void
  action: string
  emptyText: string
}) {
  const [sel, setSel] = useState<string[]>([])
  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        <button className="btn primary big" disabled={!sel.length} onClick={() => onPick(sel)}>
          {action}
          {sel.length ? ` (${sel.length})` : ''}
        </button>
      }
    >
      {options.length === 0 && <p className="muted">{emptyText}</p>}
      <div className="pick">
        {options.map((o) => (
          <label key={o.id} className={`pick-row ${sel.includes(o.id) ? 'on' : ''}`}>
            <input
              type="checkbox"
              checked={sel.includes(o.id)}
              onChange={() => setSel(sel.includes(o.id) ? sel.filter((x) => x !== o.id) : [...sel, o.id])}
            />
            {render(o)}
          </label>
        ))}
      </div>
    </Sheet>
  )
}
