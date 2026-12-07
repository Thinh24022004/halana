"use client";
import { Suspense } from 'react'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Building2, Users, Tag, Wallet, RefreshCw, LayoutDashboard, Ticket, ShoppingBag, ArrowRight } from 'lucide-react'
import RangeSelect from '@/components/admin/shared/range-select'
import { fetchAdminDashboardSummary } from '@/services/admin.service'
import type { AdminDashboardSummaryResponse } from '@/types/admin-api.types'
import { formatCurrency } from '@/lib/orders'
import { formatDate } from '@/lib/utils'

function AdminDashboardPageContent() {
  const searchParams = useSearchParams()
  const rangeParam = searchParams.get('range') || '30d'

  const rangeLabelMap: Record<string, string> = {
    '30d': 'Last 30 days',
    '90d': 'Last 90 days',
    '1y': 'Last 1 year',
  }

  const [data, setData] = useState<AdminDashboardSummaryResponse | null>(null)
  const [loading, setLoading] = useState(true)

  const queryKey = useMemo(() => rangeParam, [rangeParam])

  async function load() {
    setLoading(true)
    try {
      const res = await fetchAdminDashboardSummary({ range: rangeParam })
      setData(res)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey])

  const revenueInRange = data?.revenueInRange ?? 0
  const ordersCount = data?.ordersCount ?? 0
  const averageOrderValue = revenueInRange / Math.max(1, ordersCount)
  const pendingVouchersTop = data?.pendingVouchersTop ?? []

  const rangeLabel = rangeLabelMap[rangeParam] || rangeLabelMap['30d']

  // Revenue series: daily for 30/90 days, monthly for 1 year
  const revenueSeries = useMemo(() => {
    const rows = data?.revenueOrders ?? []
    const monthly = rangeParam === '1y'
    const buckets = new Map<string, number>()
    for (const r of rows) {
      const d = new Date(r.orderDate)
      if (Number.isNaN(d.getTime())) continue
      const key = monthly
        ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
        : d.toISOString().slice(0, 10)
      buckets.set(key, (buckets.get(key) ?? 0) + Number(r.totalAmount || 0))
    }
    return Array.from(buckets.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => {
        const d = monthly ? new Date(`${key}-01T00:00:00`) : new Date(`${key}T00:00:00`)
        const label = monthly
          ? d.toLocaleDateString('en-US', { month: 'short' })
          : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
        return { key, label, value }
      })
  }, [data, rangeParam])
  const maxRevenue = Math.max(1, ...revenueSeries.map((p) => p.value))

  const kpis = [
    { label: 'Active Enterprises', value: data?.activeEnterpriseCount, hint: 'All time', icon: Building2, tone: 'bg-orange-50 text-orange-500', href: '/admin/enterprises/list' },
    { label: 'Total Customers', value: data?.customerCount, hint: 'Registered', icon: Users, tone: 'bg-amber-50 text-amber-600', href: '/admin/customers' },
    { label: 'Total Categories', value: data?.categoriesCount, hint: 'Catalog size', icon: Tag, tone: 'bg-rose-50 text-rose-500', href: '/admin/categories' },
    { label: 'Pending Vouchers', value: data?.pendingVouchersCount, hint: 'Awaiting approval', icon: Ticket, tone: 'bg-green-50 text-green-600', href: '/admin/vouchers' },
  ]

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="relative overflow-hidden rounded-[1.4rem] bg-gradient-to-br from-orange-500 via-orange-500 to-amber-400 p-6 shadow-[0_18px_40px_-20px_rgba(249,115,22,0.8)] md:p-7">
        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{ backgroundImage: 'radial-gradient(rgba(255,255,255,0.7) 1px, transparent 1px)', backgroundSize: '20px 20px' }}
          aria-hidden
        />
        <div className="pointer-events-none absolute -right-10 -top-16 h-52 w-52 rounded-full border-[24px] border-white/10" aria-hidden />
        <div className="relative flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/20 text-white ring-1 ring-white/30">
              <LayoutDashboard className="h-7 w-7" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-white md:text-3xl">
                Admin <span className="text-yellow-100">Dashboard</span>
              </h1>
              <p className="mt-1 text-sm text-white/85">System overview and approvals</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="range" className="text-sm font-medium text-white/90">Range</label>
            <RangeSelect current={rangeParam} />
            <button
              type="button"
              onClick={load}
              className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-orange-600 shadow-sm transition hover:bg-orange-50 disabled:opacity-70"
              disabled={loading}
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Loading…' : 'Refresh'}
            </button>
          </div>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((k) => (
          <Link
            key={k.label}
            href={k.href}
            className="group rounded-[1.4rem] border border-gray-100 bg-white p-5 shadow-[0_10px_30px_-18px_rgba(15,23,42,0.3)] transition-all hover:-translate-y-0.5 hover:border-orange-300 hover:shadow-[0_18px_40px_-20px_rgba(249,115,22,0.5)]"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-gray-500">{k.label}</span>
              <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${k.tone}`}>
                <k.icon className="h-5 w-5" />
              </span>
            </div>
            <div className="mt-3 text-3xl font-extrabold text-gray-900">
              {k.value ?? (loading ? '…' : 0)}
            </div>
            <div className="mt-1 flex items-center justify-between text-xs text-gray-500">
              <span>{k.hint}</span>
              <ArrowRight className="h-4 w-4 text-orange-400 opacity-0 transition group-hover:translate-x-0.5 group-hover:opacity-100" />
            </div>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Revenue chart */}
        <div className="rounded-[1.4rem] border border-gray-100 bg-white p-6 shadow-[0_10px_30px_-18px_rgba(15,23,42,0.3)] lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-gray-500">Revenue · {rangeLabel}</div>
              <div className="mt-1 flex items-center gap-2 text-3xl font-extrabold text-gray-900">
                {formatCurrency(revenueInRange)}
                <span className="rounded-full bg-orange-50 px-2 py-0.5 text-xs font-semibold text-orange-600">Stripe</span>
              </div>
            </div>
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-50 text-orange-500">
              <Wallet className="h-5 w-5" />
            </span>
          </div>

          {revenueSeries.length === 0 ? (
            <div className="mt-6 flex h-48 items-center justify-center rounded-2xl border border-dashed border-gray-200 text-sm text-gray-400">
              {loading ? 'Loading revenue…' : 'No revenue in this range yet'}
            </div>
          ) : (
            <div className="mt-6">
              <div className="flex h-48 items-end gap-[3px]" role="img" aria-label={`Revenue per ${rangeParam === '1y' ? 'month' : 'day'}`}>
                {revenueSeries.map((p) => (
                  <div key={p.key} className="group relative flex h-full flex-1 items-end">
                    <div
                      className="w-full rounded-t-md bg-gradient-to-t from-orange-500 to-amber-300 transition-opacity group-hover:opacity-80"
                      style={{ height: `${Math.max(2, (p.value / maxRevenue) * 100)}%` }}
                    />
                    <div className="pointer-events-none absolute -top-9 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-gray-900 px-2 py-1 text-[11px] font-semibold text-white group-hover:block">
                      {p.label}: {formatCurrency(p.value)}
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex justify-between text-[11px] text-gray-400">
                <span>{revenueSeries[0]?.label}</span>
                <span>{revenueSeries[Math.floor(revenueSeries.length / 2)]?.label}</span>
                <span>{revenueSeries[revenueSeries.length - 1]?.label}</span>
              </div>
            </div>
          )}
        </div>

        {/* Orders */}
        <div className="flex flex-col gap-6">
          <div className="rounded-[1.4rem] border border-gray-100 bg-white p-6 shadow-[0_10px_30px_-18px_rgba(15,23,42,0.3)]">
            <div className="flex items-center justify-between">
              <div className="text-sm font-medium text-gray-500">Orders · {rangeLabel}</div>
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                <ShoppingBag className="h-5 w-5" />
              </span>
            </div>
            <div className="mt-1 text-3xl font-extrabold text-gray-900">{ordersCount}</div>
            <div className="mt-3 rounded-xl bg-orange-50/70 px-3 py-2 text-sm text-gray-600">
              Average order value{' '}
              <span className="float-right font-bold text-orange-600">{formatCurrency(averageOrderValue)}</span>
            </div>
            <Link href="/admin/orders" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-orange-600 hover:text-orange-700">
              View orders <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>

      {/* Pending vouchers */}
      <div className="rounded-[1.4rem] border border-gray-100 bg-white p-6 shadow-[0_10px_30px_-18px_rgba(15,23,42,0.3)]">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-gray-900">Pending voucher approvals</h3>
            <p className="mt-0.5 text-xs text-gray-500">Latest 3 submissions waiting for review</p>
          </div>
          <Link
            href="/admin/vouchers"
            className="inline-flex items-center gap-1 rounded-full bg-orange-500 px-4 py-2 text-sm font-semibold text-white shadow-[0_8px_16px_-8px_rgba(249,115,22,0.9)] transition hover:bg-orange-600"
          >
            View all <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-dashed border-gray-200 p-8 text-center text-sm text-gray-500">
            Loading vouchers...
          </div>
        ) : pendingVouchersTop.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-200 p-8 text-center text-sm text-gray-500">
            <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-orange-50 text-orange-500">
              <Ticket className="h-5 w-5" />
            </div>
            No vouchers awaiting approval. They will appear here once submitted.
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {pendingVouchersTop.map((v) => {
              const discountLabel = v.discountPercent != null
                ? `${v.discountPercent}%`
                : v.discountAmount != null
                  ? `${formatCurrency(v.discountAmount)}`
                  : '—'
              const usage = typeof v.maxUsage === 'number' && v.maxUsage > 0
                ? Math.min(100, Math.round((v.usedCount / v.maxUsage) * 100))
                : undefined
              const expired = v.expiryDate ? new Date(v.expiryDate) < new Date() : false
              return (
                <li key={v.id} className="flex flex-col rounded-2xl border border-orange-100 bg-gradient-to-br from-white to-orange-50/60 p-4 transition hover:border-orange-300">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Ticket className="h-4 w-4 shrink-0 text-orange-500" />
                        <span className="truncate font-bold text-gray-900">{v.code}</span>
                      </div>
                      <div className="mt-1 truncate text-xs text-gray-500">
                        {v.enterpriseName ? `${v.enterpriseName} • ` : ''}
                        Created {formatDate(String(v.createdAt)).split(',')[0]}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-orange-500 px-2.5 py-1 text-xs font-bold text-white">{discountLabel}</span>
                  </div>
                  {v.expiryDate && (
                    <span className={`mt-3 w-fit rounded-full px-2 py-0.5 text-[11px] font-semibold ${expired ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'}`}>
                      {expired ? 'Expired' : `Expires ${formatDate(String(v.expiryDate)).split(',')[0]}`}
                    </span>
                  )}
                  {typeof usage === 'number' && (
                    <div className="mt-3">
                      <div className="mb-1 flex items-center justify-between text-xs text-gray-500">
                        <span>Usage</span>
                        <span>{v.usedCount}/{v.maxUsage}</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-orange-100">
                        <div className="h-full rounded-full bg-orange-500" style={{ width: `${usage}%` }} />
                      </div>
                    </div>
                  )}
                  <Link
                    href={`/admin/vouchers?q=${encodeURIComponent(v.code)}`}
                    className="mt-4 inline-flex w-fit items-center gap-1 rounded-full border border-orange-200 bg-white px-3 py-1.5 text-sm font-semibold text-orange-600 transition hover:bg-orange-500 hover:text-white"
                  >
                    Review <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}

// useSearchParams() needs a Suspense boundary for static rendering (Next.js 15)
export default function AdminDashboardPage() {
  return (
    <Suspense fallback={null}>
      <AdminDashboardPageContent />
    </Suspense>
  )
}
