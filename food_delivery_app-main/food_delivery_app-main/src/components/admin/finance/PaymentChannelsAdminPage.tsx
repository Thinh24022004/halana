'use client'
import React from 'react'
import { CreditCard, Banknote, Landmark, CheckCircle2, AlertTriangle, Save } from 'lucide-react'
import AdminPageHeader, { adminPrimaryButton } from '@/components/admin/shared/AdminPageHeader'
import { Field, LoadingBlock, Pill, Toggle, adminCard, adminInput, errorMessage, fmtMoney } from '@/components/admin/shared/admin-ui'
import { useToast } from '@/contexts/toast-context'
import { useAdminPermissions } from '@/hooks/use-admin-permissions'
import { can, fetchPaymentChannels, updatePaymentChannel, type PaymentChannel } from '@/services/admin-access.service'

const ICONS: Record<string, React.ReactNode> = {
  Cash: <Banknote className="h-6 w-6" />,
  Stripe: <CreditCard className="h-6 w-6" />,
  VNPay: <Landmark className="h-6 w-6" />,
}
const SETUP_HINT: Record<string, string> = {
  Stripe: 'Set STRIPE_SECRET_KEY on the backend to enable card payments.',
  VNPay: 'Set VNPAY_TMN_CODE and VNPAY_HASH_SECRET on the backend to enable VNPay.',
}

export default function PaymentChannelsAdminPage() {
  const { showToast } = useToast()
  const { perms } = useAdminPermissions()
  const canManage = can(perms, 'finance.manage')
  const [channels, setChannels] = React.useState<PaymentChannel[]>([])
  const [edits, setEdits] = React.useState<Record<string, { displayName: string; description: string; minOrderAmount: string }>>({})
  const [loading, setLoading] = React.useState(true)
  const [busy, setBusy] = React.useState<string | null>(null)

  const load = React.useCallback(async () => {
    try {
      const { channels } = await fetchPaymentChannels()
      setChannels(channels)
      setEdits(Object.fromEntries(channels.map((c) => [c.code, { displayName: c.displayName, description: c.description, minOrderAmount: String(c.minOrderAmount) }])))
    } catch (e) {
      showToast(errorMessage(e, 'Failed to load payment channels'), 'error')
    } finally {
      setLoading(false)
    }
  }, [showToast])
  React.useEffect(() => { void load() }, [load])

  const patch = async (code: string, body: Parameters<typeof updatePaymentChannel>[1], done: string) => {
    setBusy(code)
    try {
      await updatePaymentChannel(code, body)
      showToast(done, 'success')
      await load()
    } catch (e) {
      showToast(errorMessage(e), 'error')
    } finally {
      setBusy(null)
    }
  }

  if (loading) return <LoadingBlock label="Loading payment channels…" />

  const live = channels.filter((c) => c.enabled && c.configured).length

  return (
    <div className="space-y-6">
      <AdminPageHeader
        icon={<CreditCard className="h-6 w-6" />}
        title="Payment"
        highlight="Channels"
        subtitle="Choose which payment methods customers see at checkout. Disabled channels are also refused by the server."
        actions={<Pill tone={live ? 'green' : 'red'}>{live} channel{live === 1 ? '' : 's'} live at checkout</Pill>}
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        {channels.map((c) => {
          const e = edits[c.code]
          const dirty = e && (e.displayName !== c.displayName || e.description !== c.description || Number(e.minOrderAmount) !== c.minOrderAmount)
          const successRate = c.last30Days.payments ? Math.round((c.last30Days.paid / c.last30Days.payments) * 100) : null
          return (
            <div key={c.code} className={`${adminCard} flex flex-col p-6 ${c.enabled && c.configured ? 'ring-1 ring-orange-200' : ''}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className={`flex h-12 w-12 items-center justify-center rounded-2xl ${c.enabled ? 'bg-orange-500 text-white' : 'bg-gray-100 text-gray-400'}`}>{ICONS[c.code]}</span>
                  <div>
                    <div className="text-lg font-bold text-gray-900">{c.code === 'Cash' ? 'Cash on delivery' : c.code}</div>
                    <div className="mt-0.5 flex flex-wrap gap-1.5">
                      {c.configured ? <Pill tone="green"><CheckCircle2 className="mr-1 h-3 w-3" />Configured</Pill> : <Pill tone="amber"><AlertTriangle className="mr-1 h-3 w-3" />Not configured</Pill>}
                      <Pill tone={c.enabled ? (c.configured ? 'orange' : 'gray') : 'gray'}>{c.enabled ? (c.configured ? 'Live' : 'Hidden (no keys)') : 'Disabled'}</Pill>
                    </div>
                  </div>
                </div>
                <Toggle
                  label={`Enable ${c.code}`}
                  checked={c.enabled}
                  disabled={!canManage || busy === c.code || (!c.enabled && !c.configured)}
                  onChange={(v) => void patch(c.code, { enabled: v }, `${c.displayName} ${v ? 'enabled' : 'disabled'}`)}
                />
              </div>

              {!c.configured && SETUP_HINT[c.code] ? (
                <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">{SETUP_HINT[c.code]}</p>
              ) : null}

              <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-orange-50/60 p-3 text-center">
                <div>
                  <div className="text-lg font-extrabold text-gray-900">{c.last30Days.payments}</div>
                  <div className="text-[11px] text-gray-500">payments (30d)</div>
                </div>
                <div>
                  <div className="text-lg font-extrabold text-gray-900">{successRate === null ? '—' : `${successRate}%`}</div>
                  <div className="text-[11px] text-gray-500">success rate</div>
                </div>
                <div>
                  <div className="text-lg font-extrabold text-orange-600">{fmtMoney(c.last30Days.volume)}</div>
                  <div className="text-[11px] text-gray-500">paid volume</div>
                </div>
              </div>
              <div className="mt-2 text-xs text-gray-500">Transaction fee: <b className="text-gray-700">{c.feePercent}%</b> (set on the Transaction Fees page)</div>

              {e ? (
                <div className="mt-4 space-y-3">
                  <Field label="Name shown at checkout">
                    <input className={adminInput} value={e.displayName} maxLength={40} disabled={!canManage} onChange={(ev) => setEdits({ ...edits, [c.code]: { ...e, displayName: ev.target.value } })} />
                  </Field>
                  <Field label="Description">
                    <input className={adminInput} value={e.description} maxLength={120} disabled={!canManage} onChange={(ev) => setEdits({ ...edits, [c.code]: { ...e, description: ev.target.value } })} />
                  </Field>
                  <Field label="Minimum order (USD)" hint="Orders with a food total below this cannot use this channel.">
                    <input type="number" min={0} step={0.5} className={adminInput} value={e.minOrderAmount} disabled={!canManage} onChange={(ev) => setEdits({ ...edits, [c.code]: { ...e, minOrderAmount: ev.target.value } })} />
                  </Field>
                </div>
              ) : null}

              {canManage ? (
                <div className="mt-auto pt-4">
                  <button
                    type="button"
                    className={`${adminPrimaryButton} w-full justify-center`}
                    disabled={!dirty || busy === c.code}
                    onClick={() => void patch(c.code, { displayName: e.displayName, description: e.description, minOrderAmount: Number(e.minOrderAmount) }, `${e.displayName} saved`)}
                  >
                    <Save className="h-4 w-4" /> Save changes
                  </button>
                </div>
              ) : null}
            </div>
          )
        })}
      </div>
    </div>
  )
}
