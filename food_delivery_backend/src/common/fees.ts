/** Platform fee rules: which commission / transaction fee applies right now. */
import type { Prisma } from '@prisma/client'
import { round2 } from './util'

type Db = Prisma.TransactionClient

export function ruleStatus(r: { IsActive: boolean; EffectiveFrom: Date; EffectiveTo: Date | null }, now = new Date()): string {
  if (!r.IsActive) return 'Inactive'
  if (r.EffectiveTo && r.EffectiveTo < now) return 'Expired'
  if (r.EffectiveFrom > now) return 'Pending'
  return 'Active'
}

/** Rules in force now for a kind, newest first. */
async function activeRules(db: Db, kind: string, extra: Prisma.FeeRuleWhereInput = {}) {
  const now = new Date()
  return db.feeRule.findMany({
    where: {
      Kind: kind,
      IsActive: true,
      EffectiveFrom: { lte: now },
      OR: [{ EffectiveTo: null }, { EffectiveTo: { gt: now } }],
      ...extra,
    },
    orderBy: { EffectiveFrom: 'desc' },
  })
}

export async function globalCommissionPercent(db: Db): Promise<number> {
  return (await activeRules(db, 'CommissionGlobal'))[0]?.Percent ?? 0
}

/** Commission % per food category (category rule overrides the global rule). */
export async function commissionPercentFor(db: Db, categoryIds: string[]): Promise<Map<string, number>> {
  const global = await globalCommissionPercent(db)
  const rules = await activeRules(db, 'CommissionCategory', { FoodCategoryID: { in: categoryIds } })
  const map = new Map<string, number>()
  for (const id of categoryIds) map.set(id, rules.find((r) => r.FoodCategoryID === id)?.Percent ?? global)
  return map
}

/** Transaction fee % for a payment method (channel rule overrides the global rule; cash is free). */
export async function transactionPercentFor(db: Db, method: string): Promise<number> {
  if (method === 'Cash') return 0
  const channel = (await activeRules(db, 'TransactionChannel', { PaymentMethod: method }))[0]
  if (channel) return channel.Percent
  return (await activeRules(db, 'TransactionGlobal'))[0]?.Percent ?? 0
}

/**
 * Settle platform fees on an order (called when it is delivered).
 * Returns the restaurant's net earning.
 */
export async function settleOrderFees(db: Db, orderId: string): Promise<number> {
  const o = await db.order.findUniqueOrThrow({
    where: { OrderID: orderId },
    include: { orderDetails: { include: { food: true } }, payments: { orderBy: { CreatedAt: 'desc' } } },
  })
  const rates = await commissionPercentFor(db, [...new Set(o.orderDetails.map((d) => d.food.FoodCategoryID))])
  // Voucher discount is shared across lines proportionally before commission
  const discountRatio = o.Subtotal > 0 ? Math.max(0, o.Subtotal - o.VoucherDiscount) / o.Subtotal : 0
  let commission = 0
  for (const d of o.orderDetails) {
    const pct = rates.get(d.food.FoodCategoryID) ?? 0
    const line = round2(d.SubTotal * discountRatio * (pct / 100))
    commission += line
    await db.orderDetail.update({
      where: { OrderDetailID: d.OrderDetailID },
      data: { AppliedCommissionPercent: pct, CommissionLineAmount: line },
    })
  }
  commission = round2(commission)
  const method = o.payments[0]?.PaymentMethod ?? 'Cash'
  const txFee = round2(o.TotalAmount * ((await transactionPercentFor(db, method)) / 100))
  await db.order.update({ where: { OrderID: orderId }, data: { CommissionAmount: commission, TransactionFeeAmount: txFee } })
  return round2(Math.max(0, o.Subtotal - o.VoucherDiscount - commission - txFee))
}
