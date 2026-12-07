/** Payment channel settings (enabled at checkout, display name, minimum order). Stored in AppSetting. */
import { BadRequestException } from '@nestjs/common'
import type { Prisma } from '@prisma/client'

type Db = Prisma.TransactionClient

export const CHANNEL_CODES = ['Cash', 'Stripe', 'VNPay'] as const
export type ChannelCode = (typeof CHANNEL_CODES)[number]

export interface ChannelSettings {
  code: ChannelCode
  displayName: string
  description: string
  enabled: boolean
  minOrderAmount: number
  sortOrder: number
}

const KEY = 'payment_channels'

const DEFAULTS: Record<ChannelCode, ChannelSettings> = {
  Cash: { code: 'Cash', displayName: 'Cash on Delivery', description: 'Pay when the order arrives', enabled: true, minOrderAmount: 0, sortOrder: 1 },
  Stripe: { code: 'Stripe', displayName: 'Stripe Payment', description: 'Secure card checkout via Stripe', enabled: true, minOrderAmount: 0.5, sortOrder: 2 },
  VNPay: { code: 'VNPay', displayName: 'VNPAY', description: 'Pay via the VNPAY gateway', enabled: true, minOrderAmount: 0.5, sortOrder: 3 },
}

/** Whether the server has the credentials the channel needs. */
export function channelConfigured(code: ChannelCode): boolean {
  if (code === 'Stripe') return !!process.env.STRIPE_SECRET_KEY
  if (code === 'VNPay') return !!(process.env.VNPAY_TMN_CODE && process.env.VNPAY_HASH_SECRET)
  return true
}

export async function getChannels(db: Db): Promise<ChannelSettings[]> {
  const row = await db.appSetting.findUnique({ where: { Key: KEY } })
  let saved: Partial<Record<ChannelCode, Partial<ChannelSettings>>> = {}
  try {
    saved = row ? JSON.parse(row.Value) : {}
  } catch {
    saved = {}
  }
  return CHANNEL_CODES.map((c) => ({ ...DEFAULTS[c], ...(saved[c] ?? {}), code: c })).sort((a, b) => a.sortOrder - b.sortOrder)
}

export async function saveChannel(db: Db, code: ChannelCode, patch: Partial<ChannelSettings>) {
  const all = await getChannels(db)
  const map = Object.fromEntries(all.map((c) => [c.code, c])) as Record<ChannelCode, ChannelSettings>
  map[code] = { ...map[code], ...patch, code }
  const value = JSON.stringify(map)
  await db.appSetting.upsert({ where: { Key: KEY }, create: { Key: KEY, Value: value }, update: { Value: value } })
  return map[code]
}

/** Reject checkout with a disabled channel or below its minimum order amount. */
export async function assertChannelUsable(db: Db, code: ChannelCode, total: number) {
  const ch = (await getChannels(db)).find((c) => c.code === code)!
  if (!ch.enabled) throw new BadRequestException(`${ch.displayName} is currently unavailable. Please choose another payment method`)
  if (total < ch.minOrderAmount) throw new BadRequestException(`${ch.displayName} requires an order of at least $${ch.minOrderAmount.toFixed(2)}`)
}
