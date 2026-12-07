import { useMemo, useState } from 'react'
import { useStore } from './store'
import { Icon, ItemTag, Sheet, Thumb } from './ui'
import { lempiras, todayISO } from './util'
import { catalogDateLabel, renderCatalog, pagesToPdf, PER_PAGE } from './catalog'
import { CategoryPicker, FileLinks } from './sheets'
import { canShareFiles, shareFiles, slug, toFiles } from './photos'

export function CatalogSheet({ onClose }: { onClose: () => void }) {
  const s = useStore()
  const options = useMemo(
    () => s.items.filter((i) => i.status !== 'Vendido').sort((a, b) => a.name.localeCompare(b.name)),
    [s.items],
  )
  const [sel, setSel] = useState<string[]>(() => options.filter((i) => i.status === 'Disponible').map((i) => i.id))
  const [title, setTitle] = useState(s.settings.catalogTitle)
  const [footer, setFooter] = useState(s.settings.catalogFooter)
  const [pages, setPagesRaw] = useState<string[] | null>(null)
  const [pdfUrl, setPdfUrl] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const share = canShareFiles()

  const chosen = options.filter((i) => sel.includes(i.id))
  const noPhoto = chosen.filter((i) => !i.photos.length).length
  const pageCount = Math.ceil(chosen.length / PER_PAGE)

  const dateLabel = catalogDateLabel()
  const pdfName = `${slug(title || 'catalogo')}-${todayISO()}.pdf`
  const setPages = (p: string[] | null) => {
    if (pdfUrl) URL.revokeObjectURL(pdfUrl)
    setPdfUrl(p ? URL.createObjectURL(pagesToPdf(p, title)) : null)
    setPagesRaw(p)
  }
  const fileBase = `${slug(title || 'catalogo')}-${todayISO()}`

  const build = async () => {
    if (pages) return pages
    setBusy(true)
    try {
      if (title !== s.settings.catalogTitle || footer !== s.settings.catalogFooter)
        await s.saveSettings({ catalogTitle: title, catalogFooter: footer })
      const p = await renderCatalog(chosen, { title: title.trim(), footer: footer.trim(), dateLabel })
      setPages(p)
      return p
    } finally {
      setBusy(false)
    }
  }

  const pdfFile = (p: string[]) => new File([pagesToPdf(p, title)], pdfName, { type: 'application/pdf' })
  const imageFiles = (p: string[]) => toFiles(p, fileBase)
  const text = `${title.trim() || 'Catálogo'}${footer.trim() ? `\n${footer.trim()}` : ''}`


  return (
    <Sheet
      title="Catálogo para enviar"
      onClose={onClose}
      footer={
        <div className="catalog-foot">
          {!pages ? (
            <button className="btn primary big" disabled={!chosen.length || busy} onClick={build}>
              <Icon name="book" /> {busy ? 'Armando catálogo…' : `Armar catálogo (${chosen.length} artículo${chosen.length === 1 ? '' : 's'})`}
            </button>
          ) : !share ? (
            <FileLinks files={pdfUrl ? [{ name: pdfName, url: pdfUrl, pdf: true }] : []} />
          ) : (
            <>
              <div className="row-btns">
                <button className="btn wa" onClick={async () => await shareFiles(imageFiles(pages), text)}>
                  <Icon name="share" /> Enviar como fotos
                </button>
                <button className="btn ghost" onClick={async () => await shareFiles([pdfFile(pages)], text)}>
                  <Icon name="share" /> Enviar como PDF
                </button>
              </div>
              {pdfUrl && (
                <a className="link-btn" href={pdfUrl} download={pdfName}>
                  <Icon name="save" size={16} /> Guardar el PDF en el teléfono
                </a>
              )}
            </>
          )}
        </div>
      }
    >
      {pages ? (
        <>
          <p className="muted small">
            {pages.length === 1 ? 'Así queda tu catálogo.' : `Así queda tu catálogo, en ${pages.length} páginas.`}{' '}
            {share
              ? 'Al tocar Enviar, elegí WhatsApp y el chat o el estado.'
              : 'Tocá «Guardar» abajo: queda en Descargas. En el chat de WhatsApp tocá + (o el clip) → Documento y elegilo, o arrastralo al chat.'}
          </p>
          <div className="catalog-preview">
            {pages.map((p, n) => (
              <img key={n} src={p} alt={`Página ${n + 1} del catálogo`} />
            ))}
          </div>
          {!share && (
            <div className="attach-group">
              <span className="attach-label">¿Lo preferís como fotos? Tocá cada página para guardarla</span>
              <FileLinks
                photos
                files={pages.map((url, n) => ({ name: `${slug(title || 'catalogo')}-${n + 1}.jpg`, url }))}
              />
            </div>
          )}
          <button className="link-btn" onClick={() => setPages(null)}>
            <Icon name="edit" size={16} /> Cambiar artículos o textos
          </button>
        </>
      ) : (
        <>
          <p className="muted small">
            Se arma con la foto de portada, el nombre, el precio y los detalles de cada artículo. Los vendidos no salen. Cada vez
            que cambies un precio o vendas algo, armalo de nuevo y queda al día.
          </p>
          <label className="field">
            <span className="field-label">Título</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Equipos a la venta" />
          </label>
          <label className="field">
            <span className="field-label">Pie de página</span>
            <input value={footer} onChange={(e) => setFooter(e.target.value)} placeholder="Ej. tu nombre y tu WhatsApp (opcional)" />
          </label>

          <fieldset className="pick">
            <legend>
              Artículos ({chosen.length} de {options.length}
              {pageCount > 1 ? `, ${pageCount} páginas` : ''})
            </legend>
            {options.length === 0 && <p className="muted">No tenés artículos disponibles.</p>}
            <CategoryPicker
              items={options}
              onPick={(ids, c) => {
                setSel(ids)
                if (c && (title === s.settings.catalogTitle || /^Equipos de /.test(title))) setTitle(`Equipos de ${c.toLowerCase()}`)
              }}
            />
            {options.length > 1 && !options.some((i) => i.category) && (
              <button
                type="button"
                className="link-btn"
                onClick={() => setSel(sel.length === options.length ? [] : options.map((i) => i.id))}
              >
                {sel.length === options.length ? 'Quitar todos' : 'Elegir todos'}
              </button>
            )}
            {options.map((i) => (
              <label key={i.id} className={`pick-row ${sel.includes(i.id) ? 'on' : ''}`}>
                <input
                  type="checkbox"
                  checked={sel.includes(i.id)}
                  onChange={() => setSel(sel.includes(i.id) ? sel.filter((x) => x !== i.id) : [...sel, i.id])}
                />
                <Thumb src={i.photos[0]} size={44} />
                <span className="pick-name">
                  {i.name}
                  {i.category && <span className="pick-cat">{i.category}</span>}
                </span>
                <span className="pick-meta">{lempiras(i.price)}</span>
                {i.status !== 'Disponible' && <ItemTag status={i.status} />}
              </label>
            ))}
          </fieldset>
          {noPhoto > 0 && (
            <p className="hint">
              {noPhoto === 1 ? '1 artículo elegido no tiene foto' : `${noPhoto} artículos elegidos no tienen foto`}: sale con el
              recuadro «Sin foto».
            </p>
          )}
        </>
      )}
    </Sheet>
  )
}
