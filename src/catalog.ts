/* Catálogo: dibuja páginas (imágenes 1080×1350, buen tamaño para WhatsApp) y arma un PDF con ellas. */
import type { Item } from './data'
import { lempiras, shortDate, todayISO } from './util'

export const PER_PAGE = 4
const W = 1080
const H = 1350
const M = 48
const GAP = 28
const HEAD = 196
const FOOT = 92

const PINE = '#16302b'
const PINE3 = '#31594f'
const MINT = '#8fdcb0'
const TEXT = '#13201d'
const MUTED = '#5a6b65'
const GREEN = '#0f8446'
const DISPLAY = '"Bricolage Grotesque Variable", "Segoe UI", sans-serif'
const BODY = '"Onest Variable", "Segoe UI", Roboto, sans-serif'

export interface CatalogOptions {
  title: string
  footer: string
  dateLabel: string
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

/** Parte el texto en líneas que entren en `maxW`; si sobra, corta con «…». */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean)
  const lines: string[] = []
  let cur = ''
  for (let n = 0; n < words.length; n++) {
    const next = cur ? `${cur} ${words[n]}` : words[n]
    if (ctx.measureText(next).width <= maxW) {
      cur = next
      continue
    }
    if (cur) lines.push(cur)
    cur = words[n]
    if (lines.length === maxLines) {
      cur = ''
      break
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur)
  const used = lines.join(' ').split(' ').length
  if (used < words.length && lines.length) {
    let last = lines[lines.length - 1]
    while (last && ctx.measureText(last + '…').width > maxW) last = last.slice(0, -1).trimEnd()
    lines[lines.length - 1] = last + '…'
  }
  // una palabra sola más ancha que la línea
  return lines.map((l) => {
    let t = l
    while (t.length > 1 && ctx.measureText(t).width > maxW) t = t.slice(0, -2) + '…'
    return t
  })
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

async function drawCard(ctx: CanvasRenderingContext2D, item: Item, x: number, y: number, w: number, h: number) {
  ctx.save()
  roundRect(ctx, x, y, w, h, 26)
  ctx.fillStyle = '#ffffff'
  ctx.fill()
  ctx.strokeStyle = '#d5ddd8'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.clip()

  // Foto (completa, sin recortar, sobre un fondo claro)
  const ph = Math.round(h * 0.6)
  ctx.fillStyle = '#eef2ef'
  ctx.fillRect(x, y, w, ph)
  const img = item.photos[0] ? await loadImage(item.photos[0]) : null
  if (img) {
    const s = Math.min(w / img.naturalWidth, ph / img.naturalHeight)
    const dw = img.naturalWidth * s
    const dh = img.naturalHeight * s
    ctx.drawImage(img, x + (w - dw) / 2, y + (ph - dh) / 2, dw, dh)
  } else {
    ctx.fillStyle = '#9aaba4'
    ctx.font = `500 26px ${BODY}`
    ctx.textAlign = 'center'
    ctx.fillText('Sin foto', x + w / 2, y + ph / 2 + 9)
    ctx.textAlign = 'left'
  }
  if (item.status === 'Reservado') {
    ctx.font = `700 24px ${BODY}`
    const tw = ctx.measureText('RESERVADO').width + 36
    roundRect(ctx, x + 18, y + 18, tw, 46, 23)
    ctx.fillStyle = '#a85f00'
    ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.fillText('RESERVADO', x + 36, y + 50)
  }
  ctx.restore()

  // Texto
  const tx = x + 26
  const tw = w - 52
  let ty = y + ph + 50
  ctx.fillStyle = TEXT
  ctx.font = `650 31px ${DISPLAY}`
  for (const line of wrap(ctx, item.name, tw, 2)) {
    ctx.fillText(line, tx, ty)
    ty += 38
  }
  ty += 8
  ctx.fillStyle = item.price === null ? MUTED : GREEN
  ctx.font = `700 36px ${DISPLAY}`
  const priceText = item.price === null ? 'Precio a consultar' : lempiras(item.price)
  ctx.fillText(priceText, tx, ty)
  if (item.quantity > 1) {
    const pw = ctx.measureText(priceText).width
    ctx.fillStyle = MUTED
    ctx.font = `600 22px ${BODY}`
    ctx.fillText(`· ${item.quantity} disponibles`, tx + pw + 12, ty - 2)
  }
  ty += 38
  if (item.details.trim()) {
    ctx.fillStyle = MUTED
    ctx.font = `400 23px ${BODY}`
    const room = Math.max(0, Math.floor((y + h - 18 - ty) / 30) + 1)
    for (const line of wrap(ctx, item.details, tw, Math.min(3, room))) {
      ctx.fillText(line, tx, ty)
      ty += 30
    }
  }
}

async function ensureFonts() {
  try {
    await Promise.all([
      document.fonts.load(`650 31px ${DISPLAY}`, 'Áé'),
      document.fonts.load(`400 23px ${BODY}`, 'Áé'),
      document.fonts.load(`700 24px ${BODY}`, 'Áé'),
    ])
  } catch {
    /* si no cargan, se usa la letra del sistema */
  }
}

/** Devuelve una imagen JPEG (data URL) por página. */
export async function renderCatalog(items: Item[], opt: CatalogOptions): Promise<string[]> {
  await ensureFonts()
  const pages: string[] = []
  const total = Math.max(1, Math.ceil(items.length / PER_PAGE))
  for (let p = 0; p < total; p++) {
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#e6ebe7'
    ctx.fillRect(0, 0, W, H)

    // Encabezado
    ctx.fillStyle = PINE
    ctx.fillRect(0, 0, W, HEAD)
    ctx.fillStyle = MINT
    ctx.font = `600 26px ${BODY}`
    ctx.fillText(`CATÁLOGO · ${opt.dateLabel.toUpperCase()}`, M, 72)
    ctx.fillStyle = '#ffffff'
    ctx.font = `700 60px ${DISPLAY}`
    ctx.fillText(wrap(ctx, opt.title || 'Catálogo', W - 2 * M, 1)[0] ?? '', M, 144)

    // Tarjetas 2×2
    const cw = (W - 2 * M - GAP) / 2
    const top = HEAD + 36
    const ch = (H - top - FOOT - 8 - GAP) / 2
    const slice = items.slice(p * PER_PAGE, (p + 1) * PER_PAGE)
    for (let n = 0; n < slice.length; n++) {
      const col = n % 2
      const row = Math.floor(n / 2)
      await drawCard(ctx, slice[n], M + col * (cw + GAP), top + row * (ch + GAP), cw, ch)
    }

    // Pie
    ctx.fillStyle = PINE3
    ctx.font = `600 25px ${BODY}`
    const pageLabel = total > 1 ? `Página ${p + 1} de ${total}` : ''
    const pw = pageLabel ? ctx.measureText(pageLabel).width : 0
    ctx.fillText(wrap(ctx, opt.footer, W - 2 * M - pw - 30, 1)[0] ?? '', M, H - 40)
    if (pageLabel) {
      ctx.fillStyle = MUTED
      ctx.fillText(pageLabel, W - M - pw, H - 40)
    }
    pages.push(canvas.toDataURL('image/jpeg', 0.88))
  }
  return pages
}

/* ---------- PDF mínimo: una imagen JPEG por página ---------- */

function b64ToBytes(dataUrl: string): Uint8Array {
  const bin = atob(dataUrl.split(',')[1])
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export function pagesToPdf(pages: string[], title: string): Blob {
  const enc = new TextEncoder()
  const chunks: Uint8Array[] = []
  const offsets: number[] = []
  let len = 0
  const push = (c: Uint8Array | string) => {
    const b = typeof c === 'string' ? enc.encode(c) : c
    chunks.push(b)
    len += b.length
  }
  const obj = (n: number, body: string | (() => void)) => {
    offsets[n] = len
    push(`${n} 0 obj\n`)
    if (typeof body === 'string') push(body)
    else body()
    push('\nendobj\n')
  }
  // Tamaño de página en puntos (1080×1350 px a 0,5 pt por px)
  const PW = W / 2
  const PH = H / 2
  // Título en ASCII para no complicar la codificación
  const safeTitle = title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/[()\\]/g, '')

  push('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')
  const n = pages.length
  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')
  const infoId = 3 + n * 3
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>')
  obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${n} >>`)
  pages.forEach((p, i) => {
    const pageId = 3 + i * 3
    const contentId = pageId + 1
    const imgId = pageId + 2
    obj(
      pageId,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    )
    const content = `q ${PW} 0 0 ${PH} 0 0 cm /Im0 Do Q`
    obj(contentId, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`)
    const jpg = b64ToBytes(p)
    obj(imgId, () => {
      push(
        `<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`,
      )
      push(jpg)
      push('\nendstream')
    })
  })
  obj(infoId, `<< /Title (${safeTitle}) /Producer (Vende de Todo) >>`)
  const xref = len
  const size = infoId + 1
  let x = `xref\n0 ${size}\n0000000000 65535 f \n`
  for (let i = 1; i < size; i++) x += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  push(x)
  push(`trailer\n<< /Size ${size} /Root 1 0 R /Info ${infoId} 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(chunks as BlobPart[], { type: 'application/pdf' })
}

export function catalogDateLabel(): string {
  return `${shortDate(todayISO())} ${todayISO().slice(0, 4)}`
}

/** PDF solo con los artículos elegidos (para mandar a un cliente sin el catálogo completo). */
export async function itemsPdf(items: Item[], opt: Omit<CatalogOptions, 'dateLabel'>, fileName: string): Promise<File> {
  const pages = await renderCatalog(items, { ...opt, dateLabel: catalogDateLabel() })
  return new File([pagesToPdf(pages, opt.title)], fileName, { type: 'application/pdf' })
}
