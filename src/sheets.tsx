import { useMemo, useRef, useState } from 'react'
import { useStore } from './store'
import { categoriesOf, ITEM_STATUSES, uid, type Contact, type Item, type ItemStatus } from './data'
import { itemsPdf } from './catalog'
import { Icon, ItemTag, Sheet, Thumb, useIsDesktop } from './ui'
import { unitsLabel } from './util'
import { addDays, buildMessage, formatPhone, lempiras, normalizePhone, phoneProblem, todayISO, waLink } from './util'
import { askPersistentStorage, canShareFiles, compressPhoto, copyPhoto, MAX_PHOTOS, shareFiles, slug, toFiles } from './photos'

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
    toast(`${files.length === 1 ? 'Foto descargada' : `${files.length} fotos descargadas`}. Adjuntalas en el chat de WhatsApp`)
  }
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
        // También los vendidos que ya se le ofrecieron a este contacto, para que no «desaparezcan» (salen sin marcar y con la etiqueta Vendido).
        .filter((i) => i.status !== 'Vendido' || selected.includes(i.id) || offered.includes(i.id))
        .sort(
          (a, b) =>
            Number(a.status === 'Vendido') - Number(b.status === 'Vendido') ||
            Number(offered.includes(b.id)) - Number(offered.includes(a.id)) ||
            a.name.localeCompare(b.name),
        ),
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
        <CategoryPicker
          items={choices.filter((i) => i.status !== 'Vendido')}
          onPick={(ids) => {
            setSelected(ids)
            if (!edited) setMessage(buildMessage(s.settings.template, names(ids)))
          }}
        />
        {choices.length === 0 && <p className="muted">Todavía no cargaste artículos. Podés escribir el mensaje igual.</p>}
        {choices.map((i) => (
          <label key={i.id} className={`pick-row ${selected.includes(i.id) ? 'on' : ''}`}>
            <input type="checkbox" checked={selected.includes(i.id)} onChange={() => toggle(i.id)} />
            <Thumb src={i.photos[0]} size={44} />
            <span className="pick-name">
              {i.name}
              {i.category && <span className="pick-cat">{i.category}</span>}
            </span>
            <span className="pick-meta">
              {lempiras(i.price)}
              {i.status !== 'Vendido' && i.quantity > 1 && <span className="qty-note"> · {unitsLabel(i.quantity)}</span>}
            </span>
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
      <AttachBox items={selectedItems} contactName={contact.name} />
    </Sheet>
  )
}

/**
 * Adjuntar solo los artículos elegidos: un PDF con ellos o sus fotos.
 * En el celular abre el menú Compartir. En la computadora muestra enlaces para guardar cada archivo:
 * Chrome bloquea las descargas que no salen de un toque directo (por ejemplo, varias seguidas),
 * así que cada archivo se guarda con su propio toque.
 */
export function AttachBox({ items, contactName }: { items: Item[]; contactName?: string }) {
  const s = useStore()
  const share = canShareFiles()
  const [busy, setBusy] = useState<'pdf' | 'fotos' | null>(null)
  const [pdf, setPdf] = useState<{ key: string; link: DownloadLink } | null>(null)
  if (!items.length) return null
  const key = items.map((i) => `${i.id}:${i.updatedAt}`).join('|') + s.settings.catalogFooter
  const readyPdf = pdf && pdf.key === key ? pdf.link : null
  const photoCount = items.reduce((n, i) => n + i.photos.length, 0)
  const withPhotos = items.filter((i) => i.photos.length)
  const label = items.length === 1 ? items[0].name : `${items.length} artículos`
  const cats = categoriesOf(items)
  const pdfTitle =
    items.length === 1
      ? items[0].name
      : cats.length === 1 && items.every((i) => i.category.trim())
        ? `Equipos de ${cats[0].toLowerCase()}`
        : s.settings.catalogTitle

  const makePdf = () => itemsPdf(items, { title: pdfTitle, footer: s.settings.catalogFooter }, `${slug(pdfTitle)}.pdf`)

  const sendPdf = async () => {
    setBusy('pdf')
    try {
      const file = await makePdf()
      if (share) await shareFiles([file], items.length === 1 ? itemCaption(items[0]) : pdfTitle)
      else {
        if (pdf) URL.revokeObjectURL(pdf.link.url)
        setPdf({ key, link: { name: file.name, url: URL.createObjectURL(file), pdf: true } })
      }
    } finally {
      setBusy(null)
    }
  }
  const sendPhotos = async () => {
    setBusy('fotos')
    try {
      await shareItems(items, s.toast)
    } finally {
      setBusy(null)
    }
  }

  const title = (
    <p className="attach-title">
      <Icon name="share" size={18} /> Adjuntar solo {items.length === 1 ? 'este artículo' : 'estos artículos'}
    </p>
  )

  if (share)
    return (
      <div className="attach">
        {title}
        <div className="row-btns left">
          <button type="button" className="btn ghost" disabled={!!busy} onClick={sendPdf}>
            <Icon name="book" size={18} /> {busy === 'pdf' ? 'Armando PDF…' : `Enviar PDF (${label})`}
          </button>
          {photoCount > 0 && (
            <button type="button" className="btn ghost" disabled={!!busy} onClick={sendPhotos}>
              <Icon name="image" size={18} /> Enviar {photoCount === 1 ? 'la foto' : `${photoCount} fotos`}
            </button>
          )}
        </div>
        <p className="hint">
          {contactName
            ? `Primero abrí el chat y mandá el mensaje. Después tocá un botón, elegí WhatsApp y el chat de ${contactName}.`
            : 'Tocá un botón y elegí WhatsApp y el chat. Las fotos van con el nombre y el precio.'}
        </p>
      </div>
    )

  return (
    <div className="attach">
      {title}
      <div className="attach-group">
        <span className="attach-label">PDF con {items.length === 1 ? 'este artículo' : `estos ${items.length} artículos`}</span>
        {readyPdf ? (
          <FileLinks files={[readyPdf]} />
        ) : (
          <div className="row-btns left">
            <button type="button" className="btn ghost" disabled={!!busy} onClick={sendPdf}>
              <Icon name="book" size={18} /> {busy === 'pdf' ? 'Armando PDF…' : `Armar PDF (${label})`}
            </button>
          </div>
        )}
      </div>
      {photoCount > 0 && (
        <div className="attach-group">
          <span className="attach-label">Fotos (tocá cada una para guardarla)</span>
          <FileLinks files={photoLinks(withPhotos)} photos />
        </div>
      )}
      <ol className="steps">
        <li>{contactName ? 'Abrí WhatsApp y mandá el mensaje.' : 'Abrí el chat en WhatsApp Web o en la app de WhatsApp.'}</li>
        <li>
          Guardá el PDF o las fotos con los botones de arriba. Quedan en <strong>Descargas</strong>.
        </li>
        <li>
          En el chat tocá <strong>+</strong> (o el clip), elegí <strong>Documento</strong> para el PDF o{' '}
          <strong>Fotos y videos</strong> para las fotos, y buscalos en <strong>Descargas</strong>. También podés arrastrarlos al
          chat.
        </li>
      </ol>
      {withPhotos.length > 0 && (
        <div className="copy-row">
          <span className="hint">O copiá una foto y pegala en el chat con Ctrl+V:</span>
          {withPhotos.map((i) => (
            <button
              key={i.id}
              type="button"
              className="chip"
              onClick={async () => {
                const ok = await copyPhoto(i.photos[0])
                s.toast(ok ? `Foto de ${i.name} copiada: pegala con Ctrl+V` : 'Este navegador no deja copiar la foto')
              }}
            >
              <Thumb src={i.photos[0]} size={24} /> {i.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export interface DownloadLink {
  name: string
  url: string // data URL o blob URL
  pdf?: boolean
}

export function photoLinks(items: Item[]): DownloadLink[] {
  return items.flatMap((i) =>
    i.photos.map((url, n) => ({ name: `${slug(i.name)}${i.photos.length > 1 ? `-${n + 1}` : ''}.jpg`, url })),
  )
}

/** Enlaces para guardar (y abrir, si es PDF) cada archivo con un toque. */
export function FileLinks({ files, photos }: { files: DownloadLink[]; photos?: boolean }) {
  const s = useStore()
  return (
    <div className={`file-links ${photos ? 'photos' : ''}`}>
      {files.map((f) => (
        <span key={f.name + f.url.length} className="file-link">
          <a
            className={photos ? 'chip' : 'btn primary'}
            href={f.url}
            download={f.name}
            onClick={() => s.toast(`Guardando ${f.name} en Descargas`)}
          >
            {photos ? <Thumb src={f.url} size={28} /> : <Icon name="save" size={18} />}
            {photos ? f.name : `Guardar ${f.name}`}
          </a>
          {f.pdf && (
            <a className="btn ghost" href={f.url} target="_blank" rel="noopener">
              Abrir PDF
            </a>
          )}
        </span>
      ))}
    </div>
  )
}

/** Fichas para marcar de una vez todos los artículos de una categoría. */
export function CategoryPicker({ items, onPick }: { items: Item[]; onPick: (ids: string[], cat: string) => void }) {
  const cats = categoriesOf(items)
  if (!cats.length) return null
  return (
    <div className="chips cat-chips" aria-label="Elegir por categoría">
      <span className="hint">Elegir:</span>
      {cats.map((c) => (
        <button
          key={c}
          type="button"
          className="chip"
          onClick={() => onPick(items.filter((i) => i.category.trim().toLowerCase() === c.toLowerCase()).map((i) => i.id), c)}
        >
          Solo {c}
        </button>
      ))}
      <button type="button" className="chip" onClick={() => onPick(items.map((i) => i.id), '')}>
        Todos
      </button>
      <button type="button" className="chip" onClick={() => onPick([], '')}>
        Ninguno
      </button>
    </div>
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
  const [category, setCategory] = useState(item?.category ?? '')
  const [qty, setQty] = useState(String(item ? item.quantity : 1))
  const qtyNum = qty.trim() === '' ? NaN : Number(qty)
  const qtyErr = !Number.isInteger(qtyNum) || qtyNum < 0 ? 'Escribí la cantidad con un número entero.' : null
  const cats = categoriesOf(s.items, true)
  const [photos, setPhotos] = useState<string[]>(item?.photos ?? [])
  const [loadingPhotos, setLoadingPhotos] = useState(0)
  const [tried, setTried] = useState(false)
  const priceNum = price.trim() === '' ? null : Number(price.replace(/[,\s]/g, ''))
  const priceErr = priceNum !== null && (isNaN(priceNum) || priceNum < 0) ? 'Escribí el precio solo con números.' : null
  const nameErr = name.trim() ? null : 'Escribí el nombre del artículo.'

  const save = async () => {
    setTried(true)
    if (nameErr || priceErr || qtyErr || loadingPhotos) return
    const saved = await s.saveItem({
      id: item?.id ?? uid(),
      name: name.trim(),
      price: priceNum,
      status,
      details: details.trim(),
      category: category.trim(),
      quantity: qtyNum,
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
        <div className="field">
          <label className="field-label" htmlFor="item-qty">
            Cantidad disponible
          </label>
          <div className="stepper">
            <button
              type="button"
              className="icon-btn"
              aria-label="Una menos"
              onClick={() => setQty(String(Math.max(0, (Number(qty) || 0) - 1)))}
            >
              −
            </button>
            <input
              id="item-qty"
              className="qty-input"
              inputMode="numeric"
              value={qty}
              onChange={(e) => {
                setQty(e.target.value.replace(/\D/g, ''))
                if (status === 'Vendido' && Number(e.target.value) > 0) setStatus('Disponible')
              }}
            />
            <button type="button" className="icon-btn" aria-label="Una más" onClick={() => {
              setQty(String((Number(qty) || 0) + 1))
              if (status === 'Vendido') setStatus('Disponible')
            }}>
              +
            </button>
          </div>
          <span className="hint">Si tenés varios iguales, poné cuántos. Cada «Venta concretada» descuenta; al llegar a 0 queda Vendido.</span>
          {tried && qtyErr && <span className="err">{qtyErr}</span>}
        </div>
        <div className="field">
          <label className="field-label" htmlFor="item-cat">
            Categoría (opcional)
          </label>
          <input
            id="item-cat"
            list="item-cats"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Ej. Laboratorio"
          />
          <datalist id="item-cats">
            {cats.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <div className="chips small">
            {cats.map((c) => (
              <button
                type="button"
                key={c}
                className={`chip ${category.trim().toLowerCase() === c.toLowerCase() ? 'on' : ''}`}
                onClick={() => setCategory(category.trim().toLowerCase() === c.toLowerCase() ? '' : c)}
              >
                {c}
              </button>
            ))}
          </div>
          <span className="hint">Sirve para mandar de una vez, por ejemplo, solo los equipos de laboratorio.</span>
        </div>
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
              <button
                type="button"
                key={st}
                className={`seg-btn ${status === st ? 'on' : ''}`}
                aria-pressed={status === st}
                onClick={() => {
                  setStatus(st)
                  if (st === 'Vendido') setQty('0')
                  else if (qty === '0') setQty('1')
                }}
              >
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
