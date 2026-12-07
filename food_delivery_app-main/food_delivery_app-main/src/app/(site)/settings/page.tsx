'use client'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft, Globe, Bell, Shield, Palette, Moon, Sun, Monitor, CheckCircle2, Loader2, AlertCircle,
  Settings as SettingsIcon, KeyRound, X, RotateCcw, BellRing,
} from 'lucide-react'
import { AuthGuard } from '@/components/auth/auth-guard'
import { DropdownSelect } from '@/components/ui/dropdown-select'
import { getServerApiBase, requestJson } from '@/lib/http'
import { setStoredLocale } from '@/lib/i18n'
import { useT } from '@/lib/ui-i18n'
import {
  DEFAULT_PREFERENCES,
  readCachedPreferences,
  setCachedPreferences,
  TIMEZONES,
  type UserPreferences,
} from '@/lib/preferences'
import { fetchServerPreferences } from '@/components/providers/PreferencesProvider'

type SaveState = 'idle' | 'saving' | 'saved' | 'error'
const api = (path: string) => `${getServerApiBase()}/settings${path}`

/* ---------- small building blocks ---------- */

function Toggle({ checked, onChange, disabled, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition focus:outline-none focus-visible:ring-4 focus-visible:ring-orange-200 disabled:cursor-not-allowed disabled:opacity-40 ${checked ? 'bg-orange-500' : 'bg-gray-300'}`}
    >
      <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-6' : 'translate-x-1'}`} />
    </button>
  )
}

function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: Array<{ value: T; label: string; icon?: React.ReactNode }>; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex w-full rounded-xl bg-gray-100 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition ${value === o.value ? 'bg-white text-orange-600 shadow' : 'text-gray-600 hover:text-gray-900'}`}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  )
}

function Row({ title, desc, children, note }: { title: string; desc: string; children: React.ReactNode; note?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-transparent p-4 transition hover:border-gray-200 hover:bg-gray-50/60">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="font-semibold text-gray-900">{title}</p>
          <p className="mt-0.5 text-sm text-gray-600">{desc}</p>
        </div>
        {children}
      </div>
      {note ? <div className="mt-2">{note}</div> : null}
    </div>
  )
}

function Section({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white shadow-sm">
      <h2 className="flex items-center gap-3 border-b border-gray-100 px-6 py-4 text-lg font-bold text-gray-900">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-orange-50 text-orange-600">{icon}</span>
        {title}
      </h2>
      <div className="space-y-2 p-4 sm:p-5">{children}</div>
    </section>
  )
}

/* ---------- page ---------- */

export default function SettingsPage() {
  const router = useRouter()
  const { t } = useT()
  const [settings, setSettings] = useState<UserPreferences>(DEFAULT_PREFERENCES)
  const [loading, setLoading] = useState(true)
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [maskedEmail, setMaskedEmail] = useState('')
  const [pushNote, setPushNote] = useState<string | null>(null)
  const [twoFaOpen, setTwoFaOpen] = useState<'enable' | 'disable' | null>(null)
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    setSettings(readCachedPreferences())
    void (async () => {
      const server = await fetchServerPreferences()
      if (server) {
        setSettings(server)
        setCachedPreferences(server)
      }
      try {
        const r = await requestJson<{ email?: string }>(api(''), { method: 'GET' })
        setMaskedEmail(r.email ?? '')
      } catch {
        /* shown again when 2FA dialog opens */
      }
      setLoading(false)
    })()
  }, [])

  /** Apply instantly, then save to the server. */
  const update = useCallback(async (patch: Partial<UserPreferences>) => {
    const next = { ...settings, ...patch }
    setSettings(next)
    setCachedPreferences(next)
    if (patch.language) setStoredLocale(patch.language) // pages using the older translation system follow too
    setSaveState('saving')
    try {
      const r = await requestJson<{ settings: UserPreferences }>(api(''), { method: 'PUT', body: JSON.stringify(patch) })
      setCachedPreferences({ ...next, ...r.settings })
      setSaveState('saved')
      if (savedTimer.current) clearTimeout(savedTimer.current)
      savedTimer.current = setTimeout(() => setSaveState('idle'), 2500)
    } catch {
      setSaveState('error')
    }
  }, [settings])

  const togglePush = async (on: boolean) => {
    setPushNote(null)
    if (!on) return update({ pushNotifications: false })
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      setPushNote(t("This browser doesn't support notifications."))
      return
    }
    const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission
    if (permission !== 'granted') {
      setPushNote(t('Your browser blocked notifications. Allow them in the address bar (🔒) and try again.'))
      return
    }
    await update({ pushNotifications: true })
  }

  const testPush = () => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    new Notification(t('Notifications are working!'), { body: t('You will see order updates like this one.'), icon: '/images/logo.png' })
  }

  const resetDefaults = () => {
    const { twoFactorAuth: _keep, ...rest } = DEFAULT_PREFERENCES
    void _keep
    setPushNote(null)
    void update(rest)
  }

  const emailOff = !settings.emailNotifications

  if (loading) {
    return (
      <AuthGuard>
        <div className="flex min-h-[60vh] items-center justify-center">
          <div className="text-center">
            <Loader2 className="mx-auto mb-3 h-8 w-8 animate-spin text-orange-500" />
            <p className="text-gray-600">{t('Loading settings...')}</p>
          </div>
        </div>
      </AuthGuard>
    )
  }

  return (
    <AuthGuard>
      <div className="min-h-screen bg-[#fffaf5]">
        <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
          {/* Header */}
          <button
            type="button"
            onClick={() => router.back()}
            className="mb-6 inline-flex items-center gap-2 rounded-full border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-700 shadow-sm hover:border-orange-300 hover:text-orange-600"
          >
            <ArrowLeft className="h-4 w-4" /> {t('Back')}
          </button>
          <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-500 text-white shadow-lg shadow-orange-200">
                <SettingsIcon className="h-6 w-6" />
              </span>
              <div>
                <h1 className="text-3xl font-extrabold tracking-tight text-gray-900">{t('Settings')}</h1>
                <p className="text-gray-600">{t('Manage your preferences and account settings')}</p>
              </div>
            </div>
            <div aria-live="polite" className="text-sm font-semibold">
              {saveState === 'saving' ? (
                <span className="inline-flex items-center gap-1.5 text-gray-500"><Loader2 className="h-4 w-4 animate-spin" /> {t('Saving…')}</span>
              ) : saveState === 'saved' ? (
                <span className="inline-flex items-center gap-1.5 text-green-600"><CheckCircle2 className="h-4 w-4" /> {t('Saved')}</span>
              ) : saveState === 'error' ? (
                <span className="inline-flex items-center gap-1.5 text-red-600"><AlertCircle className="h-4 w-4" /> {t('Could not save. Check your connection and try again.')}</span>
              ) : (
                <span className="text-gray-400">{t('All changes are saved automatically.')}</span>
              )}
            </div>
          </div>

          <div className="space-y-6">
            {/* Language & Region */}
            <Section icon={<Globe className="h-5 w-5" />} title={t('Language & Region')}>
              <div className="grid gap-5 p-4 md:grid-cols-2">
                <div className="space-y-2">
                  <p className="font-semibold text-gray-900">{t('Language')}</p>
                  <Segmented
                    label={t('Language')}
                    value={settings.language}
                    onChange={(v) => void update({ language: v })}
                    options={[
                      { value: 'en', label: '🇺🇸 English' },
                      { value: 'vi', label: '🇻🇳 Tiếng Việt' },
                    ]}
                  />
                  <p className="text-xs text-gray-500">{t('Menus and the Settings page switch language immediately.')}</p>
                </div>
                <div className="space-y-2">
                  <p className="font-semibold text-gray-900">{t('Timezone')}</p>
                  <DropdownSelect
                    value={settings.timezone}
                    onChange={(v) => void update({ timezone: v })}
                    options={TIMEZONES}
                    className="w-full"
                    menuClassName="min-w-[18rem]"
                    usePortal
                    aria-label={t('Timezone')}
                  />
                  <p className="text-xs text-gray-500">{t('Order times are shown in this timezone.')}</p>
                </div>
              </div>
            </Section>

            {/* Notifications */}
            <Section icon={<Bell className="h-5 w-5" />} title={t('Notifications')}>
              <Row title={t('Email Notifications')} desc={t('Master switch for every email below')}>
                <Toggle label={t('Email Notifications')} checked={settings.emailNotifications} onChange={(v) => void update({ emailNotifications: v })} />
              </Row>
              <Row
                title={t('Push Notifications')}
                desc={t('Browser pop-ups when your order status changes')}
                note={
                  pushNote ? (
                    <p className="flex items-start gap-1.5 text-sm text-red-600"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{pushNote}</p>
                  ) : settings.pushNotifications ? (
                    <button type="button" onClick={testPush} className="inline-flex items-center gap-1.5 text-sm font-semibold text-orange-600 hover:underline">
                      <BellRing className="h-4 w-4" /> {t('Send test notification')}
                    </button>
                  ) : null
                }
              >
                <Toggle label={t('Push Notifications')} checked={settings.pushNotifications} onChange={(v) => void togglePush(v)} />
              </Row>
              <Row title={t('Order Updates')} desc={t('Confirmed, preparing, on the way, delivered or cancelled')}>
                <Toggle label={t('Order Updates')} checked={settings.orderUpdates} onChange={(v) => void update({ orderUpdates: v })} />
              </Row>
              <Row title={t('Promotions')} desc={t('Email me when a new voucher is available')} note={emailOff ? <p className="text-xs text-amber-700">{t('Turn on Email Notifications to receive these.')}</p> : null}>
                <Toggle label={t('Promotions')} checked={settings.promotions} disabled={emailOff} onChange={(v) => void update({ promotions: v })} />
              </Row>
              <Row title={t('Marketing')} desc={t('Email me when new restaurants join HanalaFood')} note={emailOff ? <p className="text-xs text-amber-700">{t('Turn on Email Notifications to receive these.')}</p> : null}>
                <Toggle label={t('Marketing')} checked={settings.marketing} disabled={emailOff} onChange={(v) => void update({ marketing: v })} />
              </Row>
            </Section>

            {/* Privacy & Security */}
            <Section icon={<Shield className="h-5 w-5" />} title={t('Privacy & Security')}>
              <div className="space-y-2 p-4">
                <p className="font-semibold text-gray-900">{t('Profile Visibility')}</p>
                <Segmented
                  label={t('Profile Visibility')}
                  value={settings.profileVisibility}
                  onChange={(v) => void update({ profileVisibility: v })}
                  options={[
                    { value: 'public', label: t('Public') },
                    { value: 'private', label: t('Private') },
                  ]}
                />
                <p className="text-xs text-gray-500">
                  {settings.profileVisibility === 'private'
                    ? t('Only your initials are shown on your reviews; your avatar is hidden.')
                    : t('Your name is shown on your reviews.')}
                </p>
              </div>
              <Row title={t('Data Sharing')} desc={t('Use my searches to improve "Trending now" suggestions')}>
                <Toggle label={t('Data Sharing')} checked={settings.dataSharing} onChange={(v) => void update({ dataSharing: v })} />
              </Row>
              <Row title={t('Two-Factor Authentication')} desc={t('Ask for a code sent to your email every time you sign in')}>
                <Toggle label={t('Two-Factor Authentication')} checked={settings.twoFactorAuth} onChange={(v) => setTwoFaOpen(v ? 'enable' : 'disable')} />
              </Row>
            </Section>

            {/* Appearance */}
            <Section icon={<Palette className="h-5 w-5" />} title={t('Appearance')}>
              <div className="grid gap-5 p-4 md:grid-cols-2">
                <div className="space-y-2">
                  <p className="font-semibold text-gray-900">{t('Theme')}</p>
                  <Segmented
                    label={t('Theme')}
                    value={settings.theme}
                    onChange={(v) => void update({ theme: v })}
                    options={[
                      { value: 'light', label: t('Light'), icon: <Sun className="h-4 w-4" /> },
                      { value: 'dark', label: t('Dark'), icon: <Moon className="h-4 w-4" /> },
                      { value: 'auto', label: t('Auto'), icon: <Monitor className="h-4 w-4" /> },
                    ]}
                  />
                </div>
                <div className="space-y-2">
                  <p className="font-semibold text-gray-900">{t('Font Size')}</p>
                  <Segmented
                    label={t('Font Size')}
                    value={settings.fontSize}
                    onChange={(v) => void update({ fontSize: v })}
                    options={[
                      { value: 'small', label: t('Small') },
                      { value: 'medium', label: t('Medium') },
                      { value: 'large', label: t('Large') },
                    ]}
                  />
                </div>
              </div>
            </Section>

            <div className="flex justify-end border-t border-gray-200 pt-6">
              <button
                type="button"
                onClick={resetDefaults}
                className="inline-flex items-center gap-2 rounded-full border border-gray-300 bg-white px-5 py-2.5 text-sm font-semibold text-gray-700 hover:border-orange-300 hover:text-orange-600"
              >
                <RotateCcw className="h-4 w-4" /> {t('Reset to Defaults')}
              </button>
            </div>
          </div>
        </div>
      </div>

      {twoFaOpen ? (
        <TwoFactorDialog
          mode={twoFaOpen}
          maskedEmail={maskedEmail}
          onClose={() => setTwoFaOpen(null)}
          onDone={(s) => {
            const next = { ...settings, ...s }
            setSettings(next)
            setCachedPreferences(next)
            setTwoFaOpen(null)
          }}
        />
      ) : null}
    </AuthGuard>
  )
}

/* ---------- 2FA dialog ---------- */

function TwoFactorDialog({ mode, maskedEmail, onClose, onDone }: { mode: 'enable' | 'disable'; maskedEmail: string; onClose: () => void; onDone: (s: UserPreferences) => void }) {
  const { t } = useT()
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [sending, setSending] = useState(mode === 'enable')
  const [email, setEmail] = useState(maskedEmail)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const sentOnce = useRef(false)

  const sendCode = useCallback(async () => {
    setSending(true)
    setError(null)
    try {
      const r = await requestJson<{ email: string }>(api('/2fa/send-code'), { method: 'POST' })
      setEmail(r.email)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the code')
    } finally {
      setSending(false)
    }
  }, [])

  useEffect(() => {
    if (mode === 'enable' && !sentOnce.current) {
      sentOnce.current = true
      void sendCode()
    }
  }, [mode, sendCode])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (mode === 'enable' && !/^\d{6}$/.test(value)) return setError(t('Enter the 6-digit code'))
    if (mode === 'disable' && !value) return setError(t('Current password'))
    setBusy(true)
    setError(null)
    try {
      const r = await requestJson<{ settings: UserPreferences }>(api(mode === 'enable' ? '/2fa/enable' : '/2fa/disable'), {
        method: 'POST',
        body: JSON.stringify(mode === 'enable' ? { code: value } : { password: value }),
      })
      setDone(mode === 'enable' ? t('Two-factor authentication is on.') : t('Two-factor authentication is off.'))
      setTimeout(() => onDone({ ...DEFAULT_PREFERENCES, ...r.settings }), 900)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="twofa-title">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-50 text-orange-600"><KeyRound className="h-5 w-5" /></span>
            <h3 id="twofa-title" className="text-lg font-bold text-gray-900">
              {mode === 'enable' ? t('Turn on two-factor authentication') : t('Turn off two-factor authentication')}
            </h3>
          </div>
          <button type="button" onClick={onClose} aria-label={t('Cancel')} className="rounded-full p-1 text-gray-400 hover:bg-gray-100"><X className="h-5 w-5" /></button>
        </div>

        {done ? (
          <p className="flex items-center gap-2 rounded-xl bg-green-50 px-4 py-3 font-semibold text-green-700"><CheckCircle2 className="h-5 w-5" />{done}</p>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            {mode === 'enable' ? (
              <>
                <p className="text-sm text-gray-600">
                  {sending ? t('Sending code…') : <>{t('We sent a 6-digit code to')} <b className="text-gray-900">{email}</b>. {t('Enter it below to confirm.')}</>}
                </p>
                <label htmlFor="twofa-input" className="block text-sm font-semibold text-gray-800">{t('Verification code')}</label>
                <input
                  id="twofa-input"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  maxLength={6}
                  value={value}
                  onChange={(e) => setValue(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="w-full rounded-xl border border-gray-300 px-4 py-3 text-center text-2xl tracking-[0.5em] outline-none focus:border-orange-400 focus:ring-4 focus:ring-orange-100"
                  placeholder="000000"
                />
              </>
            ) : (
              <>
                <p className="text-sm text-gray-600">{t('Enter your current password to turn it off.')}</p>
                <label htmlFor="twofa-input" className="block text-sm font-semibold text-gray-800">{t('Current password')}</label>
                <input
                  id="twofa-input"
                  type="password"
                  autoComplete="current-password"
                  autoFocus
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  className="w-full rounded-xl border border-gray-300 px-4 py-3 outline-none focus:border-orange-400 focus:ring-4 focus:ring-orange-100"
                />
              </>
            )}
            {error ? <p className="flex items-start gap-1.5 text-sm text-red-600"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</p> : null}
            <div className="flex items-center justify-between gap-3 pt-2">
              {mode === 'enable' ? (
                <button type="button" onClick={() => void sendCode()} disabled={sending} className="text-sm font-semibold text-orange-600 hover:underline disabled:opacity-50">
                  {t('Resend code')}
                </button>
              ) : <span />}
              <div className="flex gap-2">
                <button type="button" onClick={onClose} className="rounded-full border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">{t('Cancel')}</button>
                <button type="submit" disabled={busy || sending} className="inline-flex items-center gap-2 rounded-full bg-orange-500 px-5 py-2 text-sm font-bold text-white hover:bg-orange-600 disabled:opacity-50">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {mode === 'enable' ? t('Confirm') : t('Turn off')}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
