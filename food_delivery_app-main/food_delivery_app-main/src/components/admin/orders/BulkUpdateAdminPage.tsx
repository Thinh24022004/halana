'use client'
import React from 'react'
import { Layers, Filter, Eye, Play, CheckCircle2, XCircle, RefreshCw } from 'lucide-react'
import AdminPageHeader, { adminPrimaryButton } from '@/components/admin/shared/AdminPageHeader'
import {
  EmptyBlock, Field, LoadingBlock, Modal, Pill, adminCard, adminInput, adminSecondaryButton, errorMessage, fmtDate, fmtMoney,
} from '@/components/admin/shared/admin-ui'
import { useToast } from '@/contexts/toast-context'
import { useAdminPermissions } from '@/hooks/use-admin-permissions'
import { listAdminOrders } from '@/services/admin-order.service'
import { listAdminEnterprises } from '@/services/admin.service'
import { bulkUpdateOrderStatus, can, fetchBulkRules, type BulkResult } from '@/services/admin-access.service'
import type { AdminOrderListItem } from '@/types/admin-api.types'

const STATUS_LABEL: Record<string, string> = {
  Pending: 'Pending', Confirmed: 'Confirmed', Preparing: 'Preparing', ReadyForPickup: 'Ready for pickup',
  OutForDelivery: 'Out for delivery', Delivered: 'Delivered', Completed: 'Completed', Cancelled: 'Cancelled', Refunded: 'Refunded',
}
const TONE: Record<string, 'amber' | 'orange' | 'green' | 'red' | 'gray' | 'violet'> = {
  Pending: 'amber', Confirmed: 'orange', Preparing: 'violet', ReadyForPickup: 'violet', OutForDelivery: 'orange',
  Delivered: 'green', Completed: 'green', Cancelled: 'red', Refunded: 'gray',
}

export default function BulkUpdateAdminPage() {
  const { showToast } = useToast()
  const { perms } = useAdminPermissions()
  const canManage = can(perms, 'orders.manage')

  const [rules, setRules] = React.useState<Record<string, string[]>>({})
  const [maxOrders, setMaxOrders] = React.useState(200)
  const [enterprises, setEnterprises] = React.useState<{ id: string; name: string }[]>([])
  const [filters, setFilters] = React.useState({ status: 'Delivered', enterpriseId: '', fromDate: '', toDate: '' })
  const [orders, setOrders] = React.useState<AdminOrderListItem[] | null>(null)
  const [selected, setSelected] = React.useState<Set<string>>(new Set())
  const [target, setTarget] = React.useState('Completed')
  const [reason, setReason] = React.useState('')
  const [preview, setPreview] = React.useState<BulkResult | null>(null)
  const [result, setResult] = React.useState<BulkResult | null>(null)
  const [busy, setBusy] = React.useState(false)

  React.useEffect(() => {
    fetchBulkRules().then((r) => { setRules(r.transitions); setMaxOrders(r.maxOrders) }).catch(() => undefined)
    listAdminEnterprises({ status: 'all', search: '' })
      .then((r) => setEnterprises(r.items.map((e) => ({ id: e.EnterpriseID, name: e.EnterpriseName }))))
      .catch(() => undefined)
  }, [])

  const search = React.useCallback(async () => {
    setOrders(null)
    setSelected(new Set())
    setPreview(null)
    try {
      const res = await listAdminOrders({
        status: filters.status || undefined,
        enterpriseId: filters.enterpriseId || undefined,
        fromDate: filters.fromDate || undefined,
        toDate: filters.toDate || undefined,
        limit: maxOrders,
      })
      setOrders(res.items)
    } catch (e) {
      showToast(errorMessage(e, 'Failed to load orders'), 'error')
      setOrders([])
    }
  }, [filters, maxOrders, showToast])
  React.useEffect(() => { void search() }, [search])

  const eligibleFrom = rules[target] ?? []
  const isEligible = (o: AdminOrderListItem) => eligibleFrom.includes(o.Status)
  const eligibleIds = (orders ?? []).filter(isEligible).map((o) => o.OrderID)
  const selectedIds = [...selected]
  const selectedTotal = (orders ?? []).filter((o) => selected.has(o.OrderID)).reduce((s, o) => s + o.TotalAmount, 0)
  const needsReason = target === 'Cancelled'

  const toggleAll = () => setSelected(selected.size === eligibleIds.length ? new Set() : new Set(eligibleIds))
  const toggleOne = (id: string) => {
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelected(next)
  }

  const run = async (dryRun: boolean) => {
    setBusy(true)
    try {
      const res = await bulkUpdateOrderStatus({ orderIds: selectedIds, status: target, reason: needsReason ? reason.trim() : undefined, dryRun })
      if (dryRun) setPreview(res)
      else {
        setPreview(null)
        setResult(res)
        showToast(`${res.updated} order${res.updated === 1 ? '' : 's'} updated${res.skipped ? `, ${res.skipped} skipped` : ''}`, res.updated ? 'success' : 'warning')
        await search()
      }
    } catch (e) {
      showToast(errorMessage(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader
        icon={<Layers className="h-6 w-6" />}
        title="Bulk"
        highlight="Update"
        subtitle="Move many orders to a new status at once, e.g. close out delivered orders or cancel orders after a restaurant outage."
      />

      {/* Step 1: find orders */}
      <div className={`${adminCard} p-5`}>
        <div className="mb-3 flex items-center gap-2 font-bold text-gray-900"><Filter className="h-4 w-4 text-orange-500" /> 1. Find orders</div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
          <Field label="Current status">
            <select className={adminInput} value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
              <option value="">Any status</option>
              {Object.keys(STATUS_LABEL).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
          </Field>
          <Field label="Restaurant">
            <select className={adminInput} value={filters.enterpriseId} onChange={(e) => setFilters({ ...filters, enterpriseId: e.target.value })}>
              <option value="">All restaurants</option>
              {enterprises.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </Field>
          <Field label="From"><input type="date" className={adminInput} value={filters.fromDate} onChange={(e) => setFilters({ ...filters, fromDate: e.target.value })} /></Field>
          <Field label="To"><input type="date" className={adminInput} value={filters.toDate} onChange={(e) => setFilters({ ...filters, toDate: e.target.value })} /></Field>
          <div className="flex items-end">
            <button type="button" className={`${adminSecondaryButton} w-full justify-center`} onClick={() => void search()}><RefreshCw className="h-4 w-4" /> Refresh</button>
          </div>
        </div>
      </div>

      {/* Step 2: choose action */}
      <div className={`${adminCard} p-5`}>
        <div className="mb-3 font-bold text-gray-900">2. Choose the new status</div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <Field label="Move selected orders to" hint={eligibleFrom.length ? `Allowed from: ${eligibleFrom.map((s) => STATUS_LABEL[s]).join(', ')}` : undefined}>
            <select className={adminInput} value={target} onChange={(e) => { setTarget(e.target.value); setSelected(new Set()); setPreview(null) }}>
              {Object.keys(rules).map((s) => <option key={s} value={s}>{STATUS_LABEL[s] ?? s}</option>)}
            </select>
          </Field>
          {needsReason ? (
            <div className="md:col-span-2">
              <Field label="Cancellation reason (shown to customers)">
                <input className={adminInput} value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Restaurant closed due to a power outage" />
              </Field>
            </div>
          ) : null}
        </div>
        {target === 'Cancelled' ? (
          <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">Cancelled online payments are marked <b>Refunded</b> and vouchers are given back. Make sure refunds are issued in the payment provider&apos;s dashboard.</p>
        ) : target === 'Delivered' ? (
          <p className="mt-3 rounded-xl bg-orange-50 px-3 py-2 text-xs text-orange-800">Delivered orders mark cash as collected and credit each restaurant (minus platform fees).</p>
        ) : null}
      </div>

      {/* Step 3: select + run */}
      <div className={`${adminCard} overflow-hidden`}>
        <div className="flex flex-col gap-3 border-b border-gray-100 px-5 py-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="font-bold text-gray-900">3. Select orders</div>
            <div className="text-xs text-gray-500">{selected.size} selected · {fmtMoney(selectedTotal)} · {eligibleIds.length} of {orders?.length ?? 0} eligible</div>
          </div>
          {canManage ? (
            <div className="flex gap-2">
              <button type="button" className={adminSecondaryButton} disabled={!selected.size || busy || (needsReason && !reason.trim())} onClick={() => void run(true)}>
                <Eye className="h-4 w-4" /> Preview
              </button>
              <button type="button" className={adminPrimaryButton} disabled={!preview || busy} onClick={() => void run(false)} title={!preview ? 'Preview first' : undefined}>
                <Play className="h-4 w-4" /> Apply to {preview?.updated ?? 0} order{preview?.updated === 1 ? '' : 's'}
              </button>
            </div>
          ) : <Pill tone="gray">View only</Pill>}
        </div>

        {preview ? (
          <div className="border-b border-gray-100 bg-orange-50/50 px-5 py-3 text-sm">
            Preview: <b className="text-green-700">{preview.updated} will change</b>
            {preview.skipped ? <>, <b className="text-red-600">{preview.skipped} will be skipped</b></> : null}. Nothing has been saved yet.
          </div>
        ) : null}

        {orders === null ? (
          <LoadingBlock label="Loading orders…" />
        ) : orders.length === 0 ? (
          <EmptyBlock icon={<Layers className="h-7 w-7" />} title="No orders match these filters" />
        ) : (
          <div className="max-h-[520px] overflow-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="sticky top-0 z-10 bg-orange-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="w-10 px-5 py-3">
                    <input type="checkbox" className="h-4 w-4 accent-orange-500" aria-label="Select all eligible" checked={!!eligibleIds.length && selected.size === eligibleIds.length} disabled={!eligibleIds.length || !canManage} onChange={toggleAll} />
                  </th>
                  <th className="px-5 py-3">Order</th>
                  <th className="px-5 py-3">Customer</th>
                  <th className="px-5 py-3">Restaurant</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Total</th>
                  <th className="px-5 py-3">Preview</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {orders.map((o) => {
                  const ok = isEligible(o)
                  const p = preview?.results.find((x) => x.orderId === o.OrderID)
                  return (
                    <tr key={o.OrderID} className={ok ? 'hover:bg-orange-50/30' : 'bg-gray-50/60 text-gray-400'}>
                      <td className="px-5 py-2.5">
                        <input type="checkbox" className="h-4 w-4 accent-orange-500" aria-label={`Select ${o.OrderID}`} checked={selected.has(o.OrderID)} disabled={!ok || !canManage} onChange={() => toggleOne(o.OrderID)} />
                      </td>
                      <td className="px-5 py-2.5">
                        <div className="font-mono text-xs font-semibold text-orange-600">#{o.OrderID.slice(-8).toUpperCase()}</div>
                        <div className="text-xs text-gray-500">{fmtDate(o.OrderDate)}</div>
                      </td>
                      <td className="px-5 py-2.5">{o.customer.FullName}</td>
                      <td className="px-5 py-2.5">{o.sellers.join(', ')}</td>
                      <td className="px-5 py-2.5"><Pill tone={TONE[o.Status] ?? 'gray'}>{STATUS_LABEL[o.Status] ?? o.Status}</Pill></td>
                      <td className="px-5 py-2.5 text-right font-semibold">{fmtMoney(o.TotalAmount)}</td>
                      <td className="px-5 py-2.5 text-xs">
                        {p ? <span className={p.ok ? 'text-green-700' : 'text-red-600'}>{p.message}</span> : !ok ? `Can't move to ${STATUS_LABEL[target]}` : ''}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Result */}
      <Modal open={!!result} wide title="Bulk update finished" onClose={() => setResult(null)} footer={<button type="button" className={adminPrimaryButton} onClick={() => setResult(null)}>Done</button>}>
        {result ? (
          <div className="space-y-3 text-sm">
            <div className="flex gap-3">
              <Pill tone="green"><CheckCircle2 className="mr-1 h-3 w-3" />{result.updated} updated</Pill>
              {result.skipped ? <Pill tone="red"><XCircle className="mr-1 h-3 w-3" />{result.skipped} skipped</Pill> : null}
            </div>
            <ul className="max-h-[50vh] divide-y divide-gray-100 overflow-auto rounded-2xl border border-gray-100">
              {result.results.map((r) => (
                <li key={r.orderId} className="flex items-center justify-between gap-3 px-4 py-2">
                  <span className="font-mono text-xs">#{r.orderId.slice(-8).toUpperCase()}</span>
                  <span className={r.ok ? 'text-green-700' : 'text-red-600'}>{r.message}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Modal>
    </div>
  )
}
