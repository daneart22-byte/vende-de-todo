/* Fotos: comprimir al cargarlas y compartirlas por WhatsApp. */

export const MAX_PHOTOS = 6
const MAX_SIDE = 1280
const QUALITY = 0.8

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('No se pudo leer la imagen.'))
    img.src = src
  })
}

/**
 * Achica la foto (lado mayor 1280 px) y la guarda como JPEG.
 * Una foto de 4 MB del celular queda en unos 150 a 300 KB.
 */
export async function compressPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await loadImage(url) // el navegador ya la gira según la orientación de la cámara
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
    const w = Math.round(img.naturalWidth * scale)
    const h = Math.round(img.naturalHeight * scale)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff' // fondo blanco para PNG con transparencia
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0, w, h)
    return canvas.toDataURL('image/jpeg', QUALITY)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Pide al navegador que no borre los datos si falta espacio (las fotos ocupan más). */
export function askPersistentStorage() {
  navigator.storage?.persist?.().catch(() => {})
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [head, b64] = dataUrl.split(',')
  const type = /data:([^;]+)/.exec(head)?.[1] ?? 'image/jpeg'
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type })
}

export function slug(s: string): string {
  return (
    s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'foto'
  )
}

export function toFiles(photos: string[], baseName: string): File[] {
  return photos.map((p, n) => {
    const blob = dataUrlToBlob(p)
    const ext = blob.type === 'image/png' ? 'png' : blob.type === 'application/pdf' ? 'pdf' : 'jpg'
    return new File([blob], `${slug(baseName)}${photos.length > 1 ? `-${n + 1}` : ''}.${ext}`, { type: blob.type })
  })
}

/**
 * ¿Conviene mandar archivos con el menú Compartir? Solo en celulares y tablets:
 * en la computadora (Windows) el menú existe, pero WhatsApp no siempre recibe las fotos,
 * así que ahí se descargan para adjuntarlas en WhatsApp Web.
 */
export function canShareFiles(): boolean {
  if (!window.matchMedia?.('(pointer: coarse)').matches) return false
  try {
    const probe = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'x.jpg', { type: 'image/jpeg' })
    return !!navigator.canShare?.({ files: [probe] })
  } catch {
    return false
  }
}

export type ShareResult = 'shared' | 'cancelled' | 'downloaded'

/**
 * Abre el menú Compartir del celular con las fotos y el texto (ahí se elige WhatsApp y el chat).
 * Si el navegador no puede compartir archivos (algunas computadoras), las descarga.
 */
export async function shareFiles(files: File[], text: string): Promise<ShareResult> {
  if (files.length && canShareFiles() && navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files, text })
      return 'shared'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled'
      // Algunos navegadores no aceptan texto junto con archivos: probamos solo con archivos.
      try {
        await navigator.share({ files })
        return 'shared'
      } catch (e2) {
        if ((e2 as Error).name === 'AbortError') return 'cancelled'
      }
    }
  }
  downloadFiles(files)
  return 'downloaded'
}

export function downloadFiles(files: File[]) {
  files.forEach((f, n) => {
    setTimeout(() => {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(f)
      a.download = f.name
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(a.href), 2000)
    }, n * 250) // de a una, para que el navegador no bloquee las descargas
  })
}

/** Copia una foto para pegarla con Ctrl+V en WhatsApp Web. */
export async function copyPhoto(dataUrl: string): Promise<boolean> {
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') return false
  try {
    const img = await loadImage(dataUrl)
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    canvas.getContext('2d')!.drawImage(img, 0, 0)
    const png = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error())), 'image/png'))
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
    return true
  } catch {
    return false
  }
}
