/**
 * User preferences (Settings page). Cached in localStorage so they apply instantly on every page
 * (even before sign-in finishes); the server copy (GET/PUT /api/settings) is the source of truth.
 */
export type Language = 'en' | 'vi'
export type Theme = 'light' | 'dark' | 'auto'
export type FontSize = 'small' | 'medium' | 'large'

export interface UserPreferences {
  language: Language
  timezone: string
  emailNotifications: boolean
  pushNotifications: boolean
  orderUpdates: boolean
  promotions: boolean
  marketing: boolean
  profileVisibility: 'public' | 'private'
  dataSharing: boolean
  twoFactorAuth: boolean
  theme: Theme
  fontSize: FontSize
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  language: 'en',
  timezone: 'Asia/Ho_Chi_Minh',
  emailNotifications: true,
  pushNotifications: false,
  orderUpdates: true,
  promotions: false,
  marketing: false,
  profileVisibility: 'public',
  dataSharing: true,
  twoFactorAuth: false,
  theme: 'light',
  fontSize: 'medium',
}

export const TIMEZONES: Array<{ value: string; label: string }> = [
  { value: 'Asia/Ho_Chi_Minh', label: 'Ho Chi Minh City (UTC+7)' },
  { value: 'Asia/Bangkok', label: 'Bangkok (UTC+7)' },
  { value: 'Asia/Singapore', label: 'Singapore (UTC+8)' },
  { value: 'Asia/Tokyo', label: 'Tokyo (UTC+9)' },
  { value: 'Asia/Seoul', label: 'Seoul (UTC+9)' },
  { value: 'Europe/London', label: 'London (UTC+0/+1)' },
  { value: 'America/New_York', label: 'New York (UTC−5/−4)' },
  { value: 'UTC', label: 'UTC (UTC+0)' },
]

const STORAGE_KEY = 'hanala:preferences'
export const PREFERENCES_EVENT = 'hanala:preferences-changed'
const FONT_PX: Record<FontSize, number> = { small: 14, medium: 16, large: 18 }

export function readCachedPreferences(): UserPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFERENCES
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    return raw ? { ...DEFAULT_PREFERENCES, ...JSON.parse(raw) } : DEFAULT_PREFERENCES
  } catch {
    return DEFAULT_PREFERENCES
  }
}

export function isDarkTheme(theme: Theme): boolean {
  if (theme === 'dark') return true
  if (theme === 'auto' && typeof window !== 'undefined') return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
  return false
}

/** Apply the visual preferences to <html>. */
export function applyPreferences(p: UserPreferences) {
  if (typeof document === 'undefined') return
  const html = document.documentElement
  html.lang = p.language
  html.classList.toggle('hf-dark', isDarkTheme(p.theme))
  html.style.fontSize = `${FONT_PX[p.fontSize] ?? 16}px`
}

/** Save to the local cache, apply, and notify listeners (header, date formatting…). */
export function setCachedPreferences(p: UserPreferences) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(p))
  } catch {
    /* storage unavailable: still apply for this page view */
  }
  applyPreferences(p)
  window.dispatchEvent(new CustomEvent(PREFERENCES_EVENT, { detail: p }))
}

export function currentTimeZone(): string {
  return readCachedPreferences().timezone || DEFAULT_PREFERENCES.timezone
}

/**
 * Runs before React hydrates (inline <script> in the root layout) so the chosen theme / font size
 * are applied without a flash. Keep it dependency-free.
 */
export const PREFERENCES_BOOT_SCRIPT = `(function(){try{var p=JSON.parse(localStorage.getItem('${STORAGE_KEY}')||'{}');var h=document.documentElement;if(p.language)h.lang=p.language;var d=p.theme==='dark'||(p.theme==='auto'&&window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d)h.classList.add('hf-dark');var f={small:14,medium:16,large:18}[p.fontSize];if(f)h.style.fontSize=f+'px'}catch(e){}})()`
