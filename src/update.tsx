import { useEffect, useState } from 'react'
import { Icon } from './ui'

const EVERY = 30 * 60 * 1000 // revisar cada media hora mientras la app está abierta

/** ¿Hay en internet una versión más nueva que la que está abierta? */
async function newerVersion(): Promise<boolean> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!res.ok) return false
    const { version } = (await res.json()) as { version?: string }
    return typeof version === 'string' && version !== __BUILD_ID__
  } catch {
    return false // sin internet: no pasa nada
  }
}

/**
 * Aviso «Hay una versión nueva». Revisa al abrir la app, al volver a ella y cada media hora.
 * Actualizar solo recarga la página: los datos están guardados en el teléfono y no se pierden.
 */
export function UpdateBanner() {
  const [available, setAvailable] = useState(false)
  const [updating, setUpdating] = useState(false)

  useEffect(() => {
    // Solo en la app publicada (no en la versión de un solo archivo ni mientras se programa).
    if (!import.meta.env.PROD || !location.protocol.startsWith('http')) return
    let alive = true
    const check = async () => {
      if (document.visibilityState === 'visible' && (await newerVersion()) && alive) setAvailable(true)
    }
    check()
    const timer = setInterval(check, EVERY)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('online', check)
    return () => {
      alive = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('online', check)
    }
  }, [])

  if (!available) return null

  const update = async () => {
    setUpdating(true)
    try {
      // Que el service worker baje la versión nueva antes de recargar.
      const reg = await navigator.serviceWorker?.getRegistration()
      await reg?.update()
    } catch {
      /* recargamos igual */
    }
    location.reload()
  }

  return (
    <div className="update-banner" role="status">
      <span className="update-text">
        <strong>Hay una versión nueva de la app.</strong> Tus contactos y artículos no se tocan.
      </span>
      <span className="update-actions">
        <button className="btn update-btn" onClick={update} disabled={updating}>
          <Icon name="upload" size={18} /> {updating ? 'Actualizando…' : 'Actualizar'}
        </button>
        <button className="icon-btn on-dark" aria-label="Después" onClick={() => setAvailable(false)}>
          <Icon name="close" size={18} />
        </button>
      </span>
    </div>
  )
}
