import { useEffect, useState } from 'react'
import { Icon } from './ui'
import type { Contact, Item } from './data'
import { waLink } from './util'

/* ---------- Avisos del celular (sin servidor) ---------- */

type PeriodicReg = ServiceWorkerRegistration & {
  periodicSync?: { register: (tag: string, o: { minInterval: number }) => Promise<void> }
}
type Status = 'unsupported' | 'off' | 'denied' | 'on' | 'on-no-sync'

const DAY = 24 * 60 * 60 * 1000

async function registerSync(): Promise<boolean> {
  try {
    const reg = (await navigator.serviceWorker.ready) as PeriodicReg
    if (!reg.periodicSync) return false
    const perm = await navigator.permissions
      .query({ name: 'periodic-background-sync' as PermissionName })
      .catch(() => null)
    if (perm && perm.state !== 'granted') return false // Chrome solo lo permite con la app instalada
    await reg.periodicSync.register('recordatorios', { minInterval: DAY / 2 })
    return true
  } catch {
    return false
  }
}

async function currentStatus(): Promise<Status> {
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !import.meta.env.PROD) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  if (Notification.permission !== 'granted') return 'off'
  return (await registerSync()) ? 'on' : 'on-no-sync'
}

export function RemindersSetup() {
  const [status, setStatus] = useState<Status | null>(null)
  useEffect(() => {
    let alive = true
    currentStatus().then((st) => alive && setStatus(st))
    return () => {
      alive = false
    }
  }, [])

  if (!status || status === 'unsupported') return null

  const enable = async () => {
    const perm = await Notification.requestPermission()
    if (perm !== 'granted') return setStatus(perm === 'denied' ? 'denied' : 'off')
    const reg = await navigator.serviceWorker.ready
    await reg.showNotification('Avisos activados', {
      body: 'Los días que tengas que volver a escribirle a alguien, te va a llegar un aviso como este.',
      icon: `${import.meta.env.BASE_URL}icon-192.png`,
      tag: 'prueba-avisos',
    })
    reg.active?.postMessage('probar-avisos') // si ya hay seguimientos para hoy, avisa ahora
    setStatus((await registerSync()) ? 'on' : 'on-no-sync')
  }

  return (
    <div className={`reminders-box ${status}`}>
      <Icon name="bell" size={20} />
      {status === 'off' && (
        <>
          <span>Recibí un aviso en el celular los días que tengas que volver a escribirle a alguien.</span>
          <button className="btn primary small" onClick={enable}>
            Activar avisos
          </button>
        </>
      )}
      {status === 'on' && <span>Avisos activados: un aviso por día cuando tengas seguimientos pendientes.</span>}
      {status === 'on-no-sync' && (
        <span>
          Avisos permitidos, pero para que lleguen solos tenés que <strong>instalar la app</strong>: en Chrome, menú ⋮ →{' '}
          <strong>Agregar a la pantalla principal</strong> o <strong>Instalar app</strong>, y abrila desde ese ícono.
        </span>
      )}
      {status === 'denied' && (
        <span>
          Los avisos están bloqueados. Para activarlos, tocá el candado junto a la dirección → <strong>Notificaciones</strong> →{' '}
          <strong>Permitir</strong>.
        </span>
      )}
    </div>
  )
}

/* ---------- Google Calendar: aviso a la hora exacta ---------- */

const ymd = (iso: string) => iso.replace(/-/g, '')

/** Evento de 15 minutos a las 9:00 del día del recordatorio, con el enlace al chat de WhatsApp. */
export function calendarLink(date: string, contact: Contact, items: Item[]): string {
  const names = items.map((i) => i.name).join(', ')
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `Escribirle a ${contact.name}${names ? ` (${names})` : ''}`,
    dates: `${ymd(date)}T090000/${ymd(date)}T091500`,
    ctz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Tegucigalpa',
    details: `Seguimiento de Vende de Todo.\nAbrir el chat: ${waLink(contact.phone, '')}`,
  })
  return `https://calendar.google.com/calendar/render?${params}`
}
