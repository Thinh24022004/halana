'use client'
/**
 * Keeps the user's Settings in effect on every page:
 *  - applies theme / font size / language (and follows the OS when theme = auto)
 *  - pulls the saved settings from the server after sign-in
 *  - push notifications: while signed in as a customer, watches order statuses and shows a
 *    browser notification when one changes (Settings → Push Notifications + Order Updates)
 */
import { useEffect, useRef } from 'react'
import { getServerApiBase, requestJson } from '@/lib/http'
import { getCurrentUserFromToken, isAuthenticated } from '@/lib/auth-helpers'
import { setStoredLocale } from '@/lib/i18n'
import {
  applyPreferences,
  DEFAULT_PREFERENCES,
  PREFERENCES_EVENT,
  readCachedPreferences,
  setCachedPreferences,
  type UserPreferences,
} from '@/lib/preferences'

const POLL_MS = 30_000
const STATUS_TEXT: Record<string, string> = {
  Confirmed: 'was confirmed by the restaurant',
  Preparing: 'is being prepared',
  ReadyForPickup: 'is ready for pickup',
  OutForDelivery: 'is on its way',
  Delivered: 'was delivered — enjoy!',
  Cancelled: 'was cancelled',
  Refunded: 'was refunded',
}
const STATUS_TEXT_VI: Record<string, string> = {
  Confirmed: 'đã được nhà hàng xác nhận',
  Preparing: 'đang được chuẩn bị',
  ReadyForPickup: 'đã sẵn sàng để lấy',
  OutForDelivery: 'đang được giao',
  Delivered: 'đã giao — chúc ngon miệng!',
  Cancelled: 'đã bị huỷ',
  Refunded: 'đã được hoàn tiền',
}

export async function fetchServerPreferences(): Promise<UserPreferences | null> {
  try {
    const r = await requestJson<{ settings: Partial<UserPreferences> }>(`${getServerApiBase()}/settings`, { method: 'GET' })
    return { ...DEFAULT_PREFERENCES, ...r.settings }
  } catch {
    return null
  }
}

export default function PreferencesProvider() {
  const statuses = useRef<Map<string, string> | null>(null)

  // Apply cached prefs, then sync from the server whenever the signed-in user changes
  useEffect(() => {
    applyPreferences(readCachedPreferences())

    const sync = async () => {
      if (!isAuthenticated()) return
      const server = await fetchServerPreferences()
      if (server) {
        setStoredLocale(server.language)
        setCachedPreferences(server)
      }
    }
    void sync()

    const onAuth = (e: Event) => {
      const token = (e as CustomEvent<{ token?: string | null }>).detail?.token
      statuses.current = null
      if (token) void sync()
    }
    window.addEventListener('authTokenChanged', onAuth)

    // Theme "auto" follows the operating system
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    const onScheme = () => applyPreferences(readCachedPreferences())
    mq?.addEventListener?.('change', onScheme)
    return () => {
      window.removeEventListener('authTokenChanged', onAuth)
      mq?.removeEventListener?.('change', onScheme)
    }
  }, [])

  // Browser notifications for order status changes
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null

    const poll = async () => {
      const prefs = readCachedPreferences()
      const user = getCurrentUserFromToken()
      if (!prefs.pushNotifications || !prefs.orderUpdates || user?.role?.toLowerCase() !== 'customer') return
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
      try {
        const r = await requestJson<{ orders: Array<{ id: string; status: string; restaurantName: string }> }>(
          `${getServerApiBase()}/orders?limit=20`,
          { method: 'GET' },
        )
        const next = new Map(r.orders.map((o) => [o.id, o.status]))
        const prev = statuses.current
        statuses.current = next
        if (!prev) return // first look: remember, don't notify
        for (const o of r.orders) {
          const before = prev.get(o.id)
          if (before && before !== o.status) {
            const vi = prefs.language === 'vi'
            const what = (vi ? STATUS_TEXT_VI : STATUS_TEXT)[o.status] ?? o.status
            const n = new Notification(vi ? `Đơn hàng từ ${o.restaurantName}` : `Order from ${o.restaurantName}`, {
              body: vi ? `Đơn #${o.id.slice(0, 8).toUpperCase()} ${what}` : `Order #${o.id.slice(0, 8).toUpperCase()} ${what}`,
              icon: '/images/logo.png',
              tag: `order-${o.id}`,
            })
            n.onclick = () => {
              window.focus()
              window.location.href = `/orders/${o.id}`
            }
          }
        }
      } catch {
        /* offline or signed out: try again next tick */
      }
    }

    const restart = () => {
      if (timer) clearInterval(timer)
      statuses.current = null
      void poll()
      timer = setInterval(poll, POLL_MS)
    }
    restart()
    window.addEventListener(PREFERENCES_EVENT, restart)
    return () => {
      if (timer) clearInterval(timer)
      window.removeEventListener(PREFERENCES_EVENT, restart)
    }
  }, [])

  return null
}
