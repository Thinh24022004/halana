'use client'
import React from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { RotateCcw, Search, Clock, CheckCircle2, XCircle, AlertTriangle, Store, User } from 'lucide-react'
import AdminPageHeader, { adminPrimaryButton } from '@/components/admin/shared/AdminPageHeader'
import {
  EmptyBlock, Field, LoadingBlock, Modal, Pill, adminCard, adminDangerButton, adminInput, adminSecondaryButton, errorMessage, fmtDate, fmtMoney,
} from '@/components/admin/shared/admin-ui'
import { useToast } from '@/contexts/toast-context'
import { useAdminPermissions } from '@/hooks/use-admin-permissions'
import { can, decideAdminReturn, fetchAdminReturns, type AdminReturnItem } from '@/services/admin-access.service'

const TABS = [
  { key: 'PendingReview', label: 'Awaiting decision' },
  { key: 'Approved', label: 'Approved' },
  { key: 'Rejected', label: 'Rejected' },
  { key: 'all', label: 'All' },
]
const REASONS: Record<string, string> = {
  missing_items: 'Missing items',
  wrong_item: 'Wrong item',
  quality_issue: 'Quality issue',
  damaged_spill: 'Damaged / spilled',
  late_delivery: 'Late delivery',
  other: 'Other',
}
const STATUS_TONE: Record<string, 'amber' | 'green' | 'red' | 'gray'> = {
  PendingReview: 'amber', Approved: 'green', Completed: 'green', Rejected: 'red', CancelledByCustomer: 'gray',
}
/** Restaurants are expected to answer within a day; older requests are flagged for the platform. */
const SLA_HOURS = 24

export default function AdminReturnsRefundsPage() {
  const { showToast } = useToast()
  const { perms } = useAdminPermissions()
  const canManage = can(perms, 'returns.manage')
  const [tab, setTab] = React.useState('PendingReview')
  const [search, setSearch] = React.useState('')
  const [query, setQuery] = React.useState('')
  const [data, setData] = React.useState<{ items: AdminReturnItem[]; summary: Record<string, { count: number; amount: number }> } | null>(null)
  const [selected, setSelected] = React.useState<AdminReturnItem | null>(null)
  const [decision, setDecision] = React.useState<{ status: 'Approved' | 'Rejected'; note: string } | null>(null)
  const [busy, setBusy] = React.useState(false)

  const load = React.useCallback(async () => {
    try {
      setData(await fetchAdminReturns({ status: tab, search: query }))
    } catch (e) {
      showToast(errorMessage(e, 'Failed to load return requests'), 'error')
      setData({ items: [], summary: {} })
    }
  }, [tab, query, showToast])
  React.useEffect(() => { void load() }, [load])

  const submitDecision = async () => {
    if (!selected || !decision) return
    setBusy(true)
    try {
      await decideAdminReturn(selected.id, decision.status, decision.note.trim() || undefined)
      showToast(decision.status === 'Approved' ? `Refund of ${fmtMoney(selected.requestedAmount)} approved` : 'Return request rejected', 'success')
      setDecision(null)
      setSelected(null)
      await load()
    } catch (e) {
      showToast(errorMessage(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  const pending = data?.summary.PendingReview
  const overdue = data?.items.filter((i) => i.status === 'PendingReview' && i.ageHours >= SLA_HOURS).length ?? 0

  return (
    <div className="space-y-6">
      <AdminPageHeader
        icon={<RotateCcw className="h-6 w-6" />}
        title="Returns &"
        highlight="Refunds"
        subtitle="Every return request across all restaurants. Step in when a restaurant has not answered or a customer disputes the outcome."
      />

      {/* Summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[
          { label: 'Awaiting decision', value: pending?.count ?? 0, sub: fmtMoney(pending?.amount ?? 0), icon: <Clock className="h-5 w-5" />, tone: 'bg-amber-50 text-amber-600' },
          { label: `Older than ${SLA_HOURS}h`, value: overdue, sub: 'restaurant has not answered', icon: <AlertTriangle className="h-5 w-5" />, tone: 'bg-red-50 text-red-500' },
          { label: 'Refunded', value: data?.summary.Approved?.count ?? 0, sub: fmtMoney(data?.summary.Approved?.amount ?? 0), icon: <CheckCircle2 className="h-5 w-5" />, tone: 'bg-green-50 text-green-600' },
        ].map((k) => (
          <div key={k.label} className={`${adminCard} flex items-center justify-between p-5`}>
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-gray-500">{k.label}</div>
              <div className="mt-1 text-3xl font-extrabold text-gray-900">{k.value}</div>
              <div className="text-xs text-gray-500">{k.sub}</div>
            </div>
            <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${k.tone}`}>{k.icon}</span>
          </div>
        ))}
      </div>

      <div className={`${adminCard} overflow-hidden`}>
        <div className="flex flex-col gap-3 border-b border-gray-100 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${tab === t.key ? 'bg-orange-500 text-white' : 'text-gray-600 hover:bg-orange-50 hover:text-orange-600'}`}
              >
                {t.label}
                {t.key === 'PendingReview' && pending?.count ? <span className="ml-1.5 rounded-full bg-white/25 px-1.5 text-xs">{pending.count}</span> : null}
              </button>
            ))}
          </div>
          <form className="relative w-full lg:w-80" onSubmit={(e) => { e.preventDefault(); setQuery(search.trim()) }}>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input className={`${adminInput} pl-9`} placeholder="Order ID, customer, restaurant…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </form>
        </div>

        {!data ? (
          <LoadingBlock label="Loading return requests…" />
        ) : data.items.length === 0 ? (
          <EmptyBlock icon={<RotateCcw className="h-7 w-7" />} title="No return requests here" text={tab === 'PendingReview' ? 'Nothing is waiting for a decision.' : 'Try another tab or search.'} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="bg-orange-50/50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-5 py-3">Request</th>
                  <th className="px-5 py-3">Customer / restaurant</th>
                  <th className="px-5 py-3">Reason</th>
                  <th className="px-5 py-3 text-right">Refund</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {data.items.map((r) => (
                  <tr key={r.id} className="hover:bg-orange-50/30">
                    <td className="px-5 py-3">
                      <div className="font-mono text-xs font-semibold text-orange-600">#{r.orderId.slice(-8).toUpperCase()}</div>
                      <div className="text-xs text-gray-500">{fmtDate(r.requestedAt)}</div>
                      {r.status === 'PendingReview' && r.ageHours >= SLA_HOURS ? <Pill tone="red">Waiting {r.ageHours}h</Pill> : null}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-1.5 font-semibold text-gray-900"><User className="h-3.5 w-3.5 text-gray-400" />{r.customer.name}</div>
                      <div className="flex items-center gap-1.5 text-xs text-gray-500"><Store className="h-3.5 w-3.5 text-gray-400" />{r.enterprise.name}</div>
                    </td>
                    <td className="px-5 py-3">
                      <div className="font-medium text-gray-800">{REASONS[r.reasonCode] ?? r.reasonCode}</div>
                      <div className="max-w-[260px] truncate text-xs text-gray-500">{r.reasonText || '—'}</div>
                    </td>
                    <td className="px-5 py-3 text-right font-bold text-gray-900">{fmtMoney(r.requestedAmount)}</td>
                    <td className="px-5 py-3"><Pill tone={STATUS_TONE[r.status] ?? 'gray'}>{r.status === 'PendingReview' ? 'Pending' : r.status}</Pill></td>
                    <td className="px-5 py-3 text-right">
                      <button type="button" className={adminSecondaryButton} onClick={() => setSelected(r)}>Review</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Detail */}
      <Modal
        open={!!selected && !decision}
        wide
        title={selected ? `Return for order #${selected.orderId.slice(-8).toUpperCase()}` : ''}
        onClose={() => setSelected(null)}
        footer={
          selected?.status === 'PendingReview' && canManage ? (
            <>
              <button type="button" className={adminDangerButton} onClick={() => setDecision({ status: 'Rejected', note: '' })}><XCircle className="h-4 w-4" /> Reject</button>
              <button type="button" className={adminPrimaryButton} onClick={() => setDecision({ status: 'Approved', note: '' })}><CheckCircle2 className="h-4 w-4" /> Approve refund</button>
            </>
          ) : (
            <Link href={`/admin/orders/${selected?.orderId ?? ''}`} className={adminSecondaryButton}>Open order</Link>
          )
        }
      >
        {selected ? (
          <div className="space-y-5 text-sm">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-2xl bg-orange-50/60 p-3"><div className="text-xs text-gray-500">Customer</div><div className="font-semibold">{selected.customer.name}</div><div className="text-xs text-gray-500">{selected.customer.email}</div></div>
              <div className="rounded-2xl bg-orange-50/60 p-3"><div className="text-xs text-gray-500">Restaurant</div><div className="font-semibold">{selected.enterprise.name}</div></div>
              <div className="rounded-2xl bg-orange-50/60 p-3"><div className="text-xs text-gray-500">Order</div><div className="font-semibold">{fmtMoney(selected.order.totalAmount)} · {selected.order.paymentMethod ?? '—'}</div><div className="text-xs text-gray-500">Delivered {fmtDate(selected.order.deliveredAt)}</div></div>
            </div>
            <div>
              <div className="mb-1 font-semibold text-gray-900">{REASONS[selected.reasonCode] ?? selected.reasonCode} · wants {selected.requestedSolution === 'RefundOnly' ? 'a refund' : selected.requestedSolution}</div>
              <p className="rounded-2xl border border-gray-100 p-3 text-gray-700">{selected.reasonText || 'No details given.'}</p>
            </div>
            <div>
              <div className="mb-2 font-semibold text-gray-900">Items</div>
              <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-100">
                {selected.items.map((i) => (
                  <li key={i.id} className="flex items-center gap-3 p-3">
                    <div className="relative h-10 w-10 overflow-hidden rounded-lg bg-orange-50">
                      {i.imageUrl ? <Image src={i.imageUrl} alt={i.foodName} fill sizes="40px" className="object-cover" /> : null}
                    </div>
                    <div className="flex-1">{i.foodName} <span className="text-gray-500">× {i.quantity}</span></div>
                    <div className="font-semibold">{fmtMoney(i.lineAmount)}</div>
                  </li>
                ))}
                <li className="flex justify-between bg-orange-50/50 p-3 font-bold"><span>Requested refund</span><span className="text-orange-600">{fmtMoney(selected.requestedAmount)}</span></li>
              </ul>
            </div>
            {selected.evidenceImages.length ? (
              <div>
                <div className="mb-2 font-semibold text-gray-900">Customer photos</div>
                <div className="flex gap-2">
                  {selected.evidenceImages.map((src) => (
                    <a key={src} href={src} target="_blank" rel="noopener noreferrer" className="relative h-20 w-20 overflow-hidden rounded-xl ring-1 ring-gray-200">
                      <Image src={src} alt="Evidence" fill sizes="80px" className="object-cover" />
                    </a>
                  ))}
                </div>
              </div>
            ) : null}
            {selected.enterpriseNote ? (
              <div className="rounded-2xl bg-gray-50 p-3 text-gray-700"><b>Response:</b> {selected.enterpriseNote}</div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      {/* Decision */}
      <Modal
        open={!!decision}
        title={decision?.status === 'Approved' ? 'Approve refund' : 'Reject return request'}
        onClose={() => setDecision(null)}
        footer={
          <>
            <button type="button" className={adminSecondaryButton} onClick={() => setDecision(null)}>Back</button>
            <button
              type="button"
              className={decision?.status === 'Approved' ? adminPrimaryButton : adminDangerButton}
              disabled={busy || (decision?.status === 'Rejected' && !decision.note.trim())}
              onClick={() => void submitDecision()}
            >
              {busy ? 'Saving…' : decision?.status === 'Approved' ? `Refund ${fmtMoney(selected?.requestedAmount ?? 0)}` : 'Reject request'}
            </button>
          </>
        }
      >
        {decision && selected ? (
          <div className="space-y-4 text-sm text-gray-700">
            {decision.status === 'Approved' ? (
              <p>The customer is refunded <b>{fmtMoney(selected.requestedAmount)}</b>, deducted from <b>{selected.enterprise.name}</b>&apos;s balance. The restaurant and customer will see this was a platform decision.</p>
            ) : (
              <p>The customer will see your reason. The restaurant&apos;s balance is not affected.</p>
            )}
            <Field label={decision.status === 'Approved' ? 'Note (optional)' : 'Reason shown to the customer'}>
              <textarea className={`${adminInput} min-h-[90px]`} value={decision.note} maxLength={500} onChange={(e) => setDecision({ ...decision, note: e.target.value })} />
            </Field>
          </div>
        ) : null}
      </Modal>
    </div>
  )
}
