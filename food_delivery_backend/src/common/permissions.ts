/**
 * Admin role-based access control.
 * Each admin module has a "view" (read) and "manage" (write) permission; manage implies view.
 * Permissions are derived from the request path, so every /api/admin/* route is covered.
 */
import type { Request } from 'express'
import { PrismaService } from '../prisma.service'

export const PERMISSION_MODULES = [
  { key: 'dashboard', label: 'Dashboard', description: 'Platform overview and KPIs', manage: false },
  { key: 'orders', label: 'Orders', description: 'Order list, details and bulk status updates' },
  { key: 'returns', label: 'Returns & refunds', description: 'Review and decide return / refund requests' },
  { key: 'customers', label: 'Customers', description: 'Customer accounts, lock and unlock' },
  { key: 'enterprises', label: 'Enterprises', description: 'Restaurant accounts and profiles' },
  { key: 'invitations', label: 'Enterprise invitations', description: 'Invite restaurants, email template' },
  { key: 'categories', label: 'Categories', description: 'Food categories' },
  { key: 'vouchers', label: 'Vouchers', description: 'Create vouchers, approve restaurant vouchers' },
  { key: 'reviews', label: 'Reviews', description: 'Hide or show customer reviews' },
  { key: 'support', label: 'Support', description: 'Support tickets: claim, reply, close' },
  { key: 'finance', label: 'Finance settings', description: 'Commission, transaction fees, payment channels' },
  { key: 'audit', label: 'Audit logs', description: 'Read and export the audit trail', manage: false },
  { key: 'access', label: 'Access control', description: 'Roles, permissions and admin staff accounts' },
] as const

export type ModuleKey = (typeof PERMISSION_MODULES)[number]['key']

export const ALL_PERMISSIONS: string[] = PERMISSION_MODULES.flatMap((m) =>
  'manage' in m && m.manage === false ? [`${m.key}.view`] : [`${m.key}.view`, `${m.key}.manage`],
)

/** /api/admin/<segment>/... -> module */
const SEGMENT_TO_MODULE: Record<string, ModuleKey> = {
  dashboard: 'dashboard',
  orders: 'orders',
  returns: 'returns',
  customers: 'customers',
  enterprises: 'enterprises',
  'enterprise-invitations': 'invitations',
  vouchers: 'vouchers',
  reviews: 'reviews',
  support: 'support',
  finance: 'finance',
  'payment-channels': 'finance',
  'audit-logs': 'audit',
  roles: 'access',
  staff: 'access',
  permissions: 'access',
}

/** Permission a request needs, or null when any admin may call it (own profile, own permissions). */
export function requiredPermission(req: Request): string | null {
  const path = req.path
  const write = req.method !== 'GET'
  if (path.startsWith('/api/categories')) return write ? 'categories.manage' : null
  const m = /^\/api\/admin\/([^/]+)/.exec(path)
  if (!m) return null
  if (m[1] === 'profile' || m[1] === 'me') return null
  const module = SEGMENT_TO_MODULE[m[1]]
  if (!module) return 'access.manage' // unknown admin area: most restrictive
  return `${module}.${write ? 'manage' : 'view'}`
}

export function parsePermissions(json: string | null | undefined): string[] {
  try {
    const v = JSON.parse(json || '[]')
    return Array.isArray(v) ? v.filter((p): p is string => ALL_PERMISSIONS.includes(p)) : []
  } catch {
    return []
  }
}

/** null = full access (no role assigned, or a system role). */
export async function adminPermissions(prisma: PrismaService, accountId: string): Promise<{ full: boolean; permissions: string[]; roleName: string | null }> {
  const a = await prisma.account.findUnique({ where: { AccountID: accountId }, include: { adminRole: true } })
  const role = a?.adminRole
  if (!role || role.IsSystem) return { full: true, permissions: ALL_PERMISSIONS, roleName: role?.Name ?? 'Super Admin' }
  return { full: false, permissions: parsePermissions(role.Permissions), roleName: role.Name }
}

export function hasPermission(granted: string[], needed: string): boolean {
  if (granted.includes(needed)) return true
  // manage implies view
  return needed.endsWith('.view') && granted.includes(needed.replace(/\.view$/, '.manage'))
}
