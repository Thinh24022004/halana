/** Admin RBAC + operations API (roles, staff, permissions, returns, bulk updates, payment channels). */
import { getServerApiBase, requestJson } from '@/lib/http'

const base = () => `${getServerApiBase().replace(/\/$/, '')}/admin`
const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
})

// ---------------------------------------------------------------------------
// Access control
// ---------------------------------------------------------------------------

export type PermissionModule = {
  key: string
  label: string
  description: string
  permissions: { key: string; label: string }[]
}

export type AdminRole = {
  id: string
  name: string
  description: string | null
  isSystem: boolean
  permissions: string[]
  memberCount: number
  createdAt: string
  updatedAt: string | null
}

export type AdminStaff = {
  id: string
  username: string
  email: string
  status: 'Active' | 'Inactive'
  roleId: string | null
  roleName: string
  fullAccess: boolean
  createdAt: string
}

export type MyPermissions = { fullAccess: boolean; roleName: string | null; permissions: string[] }

export const fetchPermissionCatalog = () => requestJson<{ modules: PermissionModule[] }>(`${base()}/permissions`)
export const fetchMyPermissions = () => requestJson<MyPermissions>(`${base()}/me/permissions`)
export const fetchRoles = () => requestJson<{ roles: AdminRole[] }>(`${base()}/roles`)
export const createRole = (body: { name: string; description?: string; permissions: string[] }) =>
  requestJson<{ success: boolean; id: string }>(`${base()}/roles`, json('POST', body))
export const updateRole = (id: string, body: Partial<{ name: string; description: string; permissions: string[] }>) =>
  requestJson<{ success: boolean }>(`${base()}/roles/${encodeURIComponent(id)}`, json('PATCH', body))
export const deleteRole = (id: string) => requestJson<{ success: boolean }>(`${base()}/roles/${encodeURIComponent(id)}`, json('DELETE'))
export const fetchStaff = () => requestJson<{ staff: AdminStaff[] }>(`${base()}/staff`)
export const createStaff = (body: { username: string; email: string; password: string; roleId: string }) =>
  requestJson<{ success: boolean; id: string }>(`${base()}/staff`, json('POST', body))
export const updateStaff = (id: string, body: Partial<{ roleId: string; status: 'Active' | 'Inactive' }>) =>
  requestJson<{ success: boolean }>(`${base()}/staff/${encodeURIComponent(id)}`, json('PATCH', body))

/** manage implies view */
export function can(p: MyPermissions | null, permission: string): boolean {
  if (!p) return false
  if (p.fullAccess || p.permissions.includes(permission)) return true
  return permission.endsWith('.view') && p.permissions.includes(permission.replace(/\.view$/, '.manage'))
}

// ---------------------------------------------------------------------------
// Returns & refunds
// ---------------------------------------------------------------------------

export type AdminReturnItem = {
  id: string
  orderId: string
  status: 'PendingReview' | 'Approved' | 'Rejected' | 'CancelledByCustomer' | 'Completed'
  reasonCode: string
  reasonText: string | null
  requestedSolution: string
  requestedAmount: number
  enterpriseNote: string | null
  evidenceImages: string[]
  requestedAt: string
  updatedAt: string
  ageHours: number
  customer: { name: string; email: string }
  enterprise: { id: string; name: string }
  order: { totalAmount: number; orderDate: string; deliveredAt: string | null; paymentMethod: string | null }
  items: { id: string; foodName: string; imageUrl: string | null; quantity: number; lineAmount: number }[]
}

export const fetchAdminReturns = (params: { status?: string; search?: string }) => {
  const qs = new URLSearchParams()
  if (params.status && params.status !== 'all') qs.set('status', params.status)
  if (params.search) qs.set('search', params.search)
  return requestJson<{ items: AdminReturnItem[]; summary: Record<string, { count: number; amount: number }> }>(
    `${base()}/returns${qs.toString() ? `?${qs}` : ''}`,
  )
}
export const decideAdminReturn = (id: string, status: 'Approved' | 'Rejected', note?: string) =>
  requestJson<{ success: boolean }>(`${base()}/returns/${encodeURIComponent(id)}/status`, json('PATCH', { status, note }))

// ---------------------------------------------------------------------------
// Bulk order status
// ---------------------------------------------------------------------------

export type BulkResult = {
  success: boolean
  dryRun: boolean
  updated: number
  skipped: number
  results: { orderId: string; from: string | null; ok: boolean; message: string }[]
}

export const fetchBulkRules = () => requestJson<{ transitions: Record<string, string[]>; maxOrders: number }>(`${base()}/orders/bulk-status/rules`)
export const bulkUpdateOrderStatus = (body: { orderIds: string[]; status: string; reason?: string; dryRun?: boolean }) =>
  requestJson<BulkResult>(`${base()}/orders/bulk-status`, json('POST', body))

// ---------------------------------------------------------------------------
// Payment channels
// ---------------------------------------------------------------------------

export type PaymentChannel = {
  code: 'Cash' | 'Stripe' | 'VNPay'
  displayName: string
  description: string
  enabled: boolean
  minOrderAmount: number
  sortOrder: number
  configured: boolean
  feePercent: number
  last30Days: { payments: number; paid: number; failed: number; volume: number }
}

export const fetchPaymentChannels = () => requestJson<{ channels: PaymentChannel[] }>(`${base()}/payment-channels`)
export const updatePaymentChannel = (code: string, body: Partial<Pick<PaymentChannel, 'enabled' | 'displayName' | 'description' | 'minOrderAmount' | 'sortOrder'>>) =>
  requestJson<{ success: boolean }>(`${base()}/payment-channels/${encodeURIComponent(code)}`, json('PATCH', body))
