/**
 * Per-account preferences (stored as JSON in Account.Settings) and the notifications that honour them.
 *
 * - language / timezone / theme / fontSize : applied by the frontend
 * - emailNotifications + orderUpdates      : order status emails
 * - emailNotifications + promotions        : "new voucher" emails
 * - emailNotifications + marketing         : "new restaurant on HanalaFood" emails
 * - pushNotifications (+ orderUpdates)     : browser notifications (frontend)
 * - profileVisibility = private            : name hidden on public reviews
 * - dataSharing = false                    : searches are not used for trending
 * - twoFactorAuth                          : email code required at sign-in (set via /settings/2fa/*)
 */
import { PrismaService } from '../prisma.service'
import { escapeHtml, layout, sendMail } from './mailer'

export const DEFAULT_SETTINGS = {
  language: 'en' as 'en' | 'vi',
  timezone: 'Asia/Ho_Chi_Minh',
  emailNotifications: true,
  pushNotifications: false,
  orderUpdates: true,
  promotions: false,
  marketing: false,
  profileVisibility: 'public' as 'public' | 'private',
  dataSharing: true,
  twoFactorAuth: false,
  theme: 'light' as 'light' | 'dark' | 'auto',
  fontSize: 'medium' as 'small' | 'medium' | 'large',
}
export type UserSettings = typeof DEFAULT_SETTINGS

export const TIMEZONES = ['Asia/Ho_Chi_Minh', 'Asia/Bangkok', 'Asia/Singapore', 'Asia/Tokyo', 'Asia/Seoul', 'Europe/London', 'America/New_York', 'UTC']

const ENUMS: Partial<Record<keyof UserSettings, readonly string[]>> = {
  language: ['en', 'vi'],
  timezone: TIMEZONES,
  profileVisibility: ['public', 'private'],
  theme: ['light', 'dark', 'auto'],
  fontSize: ['small', 'medium', 'large'],
}
const BOOLEANS: Array<keyof UserSettings> = ['emailNotifications', 'pushNotifications', 'orderUpdates', 'promotions', 'marketing', 'dataSharing']

export function parseSettings(raw: string | null | undefined): UserSettings {
  let stored: Record<string, unknown> = {}
  try {
    stored = JSON.parse(raw || '{}')
  } catch {
    stored = {}
  }
  const s: UserSettings = { ...DEFAULT_SETTINGS }
  for (const [k, allowed] of Object.entries(ENUMS)) {
    const v = stored[k]
    if (typeof v === 'string' && allowed!.includes(v)) (s as Record<string, unknown>)[k] = v
  }
  if (stored.profileVisibility === 'friends') s.profileVisibility = 'private' // legacy value
  for (const k of [...BOOLEANS, 'twoFactorAuth' as const]) {
    if (typeof stored[k] === 'boolean') (s as Record<string, unknown>)[k] = stored[k]
  }
  return s
}

/** Validate a client update. Unknown keys and twoFactorAuth (needs its own verified flow) are ignored. */
export function sanitizeUpdate(body: Record<string, unknown>): { patch: Partial<UserSettings>; errors: string[] } {
  const patch: Record<string, unknown> = {}
  const errors: string[] = []
  for (const [k, allowed] of Object.entries(ENUMS)) {
    if (body[k] === undefined) continue
    if (typeof body[k] === 'string' && allowed!.includes(body[k] as string)) patch[k] = body[k]
    else errors.push(`${k} must be one of: ${allowed!.join(', ')}`)
  }
  for (const k of BOOLEANS) {
    if (body[k] === undefined) continue
    if (typeof body[k] === 'boolean') patch[k] = body[k]
    else errors.push(`${k} must be true or false`)
  }
  return { patch: patch as Partial<UserSettings>, errors }
}

export async function getSettings(prisma: PrismaService, accountId: string): Promise<UserSettings> {
  const a = await prisma.account.findUnique({ where: { AccountID: accountId }, select: { Settings: true } })
  return parseSettings(a?.Settings)
}

export async function saveSettings(prisma: PrismaService, accountId: string, patch: Partial<UserSettings>): Promise<UserSettings> {
  const next = { ...(await getSettings(prisma, accountId)), ...patch }
  await prisma.account.update({ where: { AccountID: accountId }, data: { Settings: JSON.stringify(next) } })
  return next
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

const STATUS_TEXT: Record<string, string> = {
  Confirmed: 'has been confirmed by the restaurant',
  Preparing: 'is being prepared',
  ReadyForPickup: 'is ready and waiting for the rider',
  OutForDelivery: 'is on its way to you',
  Delivered: 'has been delivered. Enjoy your meal!',
  Cancelled: 'was cancelled',
}

function formatTime(d: Date, timezone: string) {
  try {
    return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: timezone }).format(d)
  } catch {
    return d.toISOString()
  }
}

/** Email the customer about an order status change, if they opted in. Never throws. */
export async function notifyOrderStatus(prisma: PrismaService, orderId: string, status: string, reason?: string | null) {
  try {
    const o = await prisma.order.findUnique({
      where: { OrderID: orderId },
      include: { customer: { include: { account: true } }, enterprise: true },
    })
    const account = o?.customer?.account
    if (!o || !account || account.Status !== 'Active') return
    const s = parseSettings(account.Settings)
    if (!s.emailNotifications || !s.orderUpdates) return
    const what = STATUS_TEXT[status] ?? `is now ${status}`
    const shortId = o.OrderID.slice(0, 8).toUpperCase()
    await sendMail({
      to: account.Email,
      subject: `Order #${shortId} ${status === 'Delivered' ? 'delivered' : status === 'Cancelled' ? 'cancelled' : 'update'}`,
      html: layout(
        `Your order ${what}`,
        `<p>Your order <b>#${shortId}</b> from <b>${escapeHtml(o.enterprise.EnterpriseName)}</b> ${escapeHtml(what)}.</p>` +
          (status === 'Cancelled' && reason ? `<p>Reason: ${escapeHtml(reason)}</p>` : '') +
          `<p style="color:#64748b;font-size:13px">${escapeHtml(formatTime(new Date(), s.timezone))} · You can turn these emails off in Settings → Notifications.</p>`,
      ),
      text: `Your order #${shortId} ${what}.`,
    })
  } catch (e) {
    console.warn('[notify] order status email failed:', (e as Error).message)
  }
}

/** Email every active customer who opted in to `topic`. Runs in the background; never throws. */
export function notifyCustomers(prisma: PrismaService, topic: 'promotions' | 'marketing', subject: string, title: string, bodyHtml: string) {
  void (async () => {
    try {
      const accounts = await prisma.account.findMany({ where: { Role: 'Customer', Status: 'Active' }, select: { Email: true, Settings: true } })
      const footer = `<p style="color:#64748b;font-size:13px">You receive this because "${topic === 'promotions' ? 'Promotions' : 'Marketing'}" is on in your Settings. Turn it off there at any time.</p>`
      for (const a of accounts) {
        const s = parseSettings(a.Settings)
        if (!s.emailNotifications || !s[topic]) continue
        await sendMail({ to: a.Email, subject, html: layout(title, bodyHtml + footer) }).catch(() => undefined)
      }
    } catch (e) {
      console.warn(`[notify] ${topic} emails failed:`, (e as Error).message)
    }
  })()
}

/** "Nguyen Van An" -> "N. A." ; used when a reviewer's profile is private. */
export function privateName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return 'Anonymous'
  const initials = (parts.length > 1 ? [parts[0], parts[parts.length - 1]] : [parts[0]]).map((p) => `${p[0].toUpperCase()}.`)
  return `${initials.join(' ')} (private)`
}

/** Promotions opt-in: a voucher became usable. */
export function announceVoucher(
  prisma: PrismaService,
  v: { Code: string; DiscountPercent: number | null; DiscountAmount: number | null; MinOrderValue: number | null; ExpiryDate: Date | null },
  restaurantName?: string | null,
) {
  const off = v.DiscountPercent != null ? `${v.DiscountPercent}% off` : `$${v.DiscountAmount ?? 0} off`
  const where = restaurantName ? ` at <b>${escapeHtml(restaurantName)}</b>` : ''
  const min = v.MinOrderValue ? `<p>Minimum order: $${v.MinOrderValue}</p>` : ''
  const until = v.ExpiryDate ? `<p>Valid until ${escapeHtml(v.ExpiryDate.toISOString().slice(0, 10))}</p>` : ''
  notifyCustomers(
    prisma,
    'promotions',
    `New voucher: ${off} with ${v.Code}`,
    `${off} for you`,
    `<p>Use code <b style="font-size:18px;letter-spacing:2px">${escapeHtml(v.Code)}</b> to get ${off}${where}.</p>${min}${until}`,
  )
}

/** Marketing opt-in: a new restaurant opened on the platform. */
export function announceRestaurant(prisma: PrismaService, e: { EnterpriseID: string; EnterpriseName: string; Description?: string | null }, appUrl: string) {
  notifyCustomers(
    prisma,
    'marketing',
    `New on HanalaFood: ${e.EnterpriseName}`,
    `${e.EnterpriseName} just joined HanalaFood`,
    `<p><b>${escapeHtml(e.EnterpriseName)}</b> is now delivering on HanalaFood.</p>` +
      (e.Description ? `<p>${escapeHtml(e.Description)}</p>` : '') +
      `<p><a href="${appUrl}/restaurants/${encodeURIComponent(e.EnterpriseID)}">See the menu</a></p>`,
  )
}
