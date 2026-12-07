/**
 * Side effects of order status changes, shared by customer / enterprise / admin endpoints.
 */
import type { Prisma } from '@prisma/client'
import { round2 } from './util'
import { settleOrderFees } from './fees'

type Tx = Prisma.TransactionClient

/** Allowed restaurant-side transitions. */
export const ENTERPRISE_TRANSITIONS: Record<string, string[]> = {
  Pending: ['Confirmed', 'Cancelled'],
  Confirmed: ['Preparing', 'Cancelled'],
  Preparing: ['ReadyForPickup', 'OutForDelivery'],
  ReadyForPickup: ['OutForDelivery'],
  OutForDelivery: ['Delivered'],
  Delivered: [],
  Completed: [],
  Cancelled: [],
  Refunded: [],
}

/** What the restaurant earns for an order: food after voucher discount (delivery fee goes to the courier). */
export function restaurantEarning(o: { Subtotal: number; VoucherDiscount: number }): number {
  return round2(Math.max(0, o.Subtotal - o.VoucherDiscount))
}

export async function notifyNewOrder(
  tx: Tx,
  o: { OrderID: string; EnterpriseID: string; TotalAmount: number },
  customerName: string,
  itemCount: number,
) {
  await tx.notification.create({
    data: {
      EnterpriseID: o.EnterpriseID,
      Type: 'ORDER_CREATED',
      Title: 'New order received',
      Body: `${customerName} placed an order of ${itemCount} item${itemCount === 1 ? '' : 's'} ($${o.TotalAmount.toFixed(2)})`,
      Data: JSON.stringify({ orderId: o.OrderID }),
    },
  })
}

/**
 * Cancel an order (customer, restaurant, admin or a failed online payment all go through here):
 *  - unpaid payment -> Failed, already-paid payment -> Refunded
 *  - the voucher use is given back
 *  - the dishes go back into stock
 * Returns false if the order was already cancelled (idempotent).
 */
export async function cancelOrderTx(tx: Tx, orderId: string, reason: string): Promise<boolean> {
  const o = await tx.order.findUnique({ where: { OrderID: orderId }, include: { orderDetails: true } })
  if (!o || o.Status === 'Cancelled') return false
  await tx.order.update({ where: { OrderID: orderId }, data: { Status: 'Cancelled', CancelledAt: new Date(), CancelReason: reason } })
  await tx.payment.updateMany({ where: { OrderID: orderId, PaymentStatus: 'Pending' }, data: { PaymentStatus: 'Failed' } })
  await tx.payment.updateMany({ where: { OrderID: orderId, PaymentStatus: 'Paid' }, data: { PaymentStatus: 'Refunded' } })
  if (o.VoucherID) {
    await tx.voucher.updateMany({ where: { VoucherID: o.VoucherID, UsedCount: { gt: 0 } }, data: { UsedCount: { decrement: 1 } } })
  }
  for (const d of o.orderDetails) {
    await tx.food.updateMany({ where: { FoodID: d.FoodID }, data: { Stock: { increment: d.Quantity } } })
  }
  return true
}

/** Delivered: cash is collected, the restaurant is credited once. */
export async function onDelivered(tx: Tx, orderId: string) {
  const o = await tx.order.update({
    where: { OrderID: orderId },
    data: { DeliveredAt: new Date() },
  })
  await tx.payment.updateMany({
    where: { OrderID: orderId, PaymentStatus: 'Pending' },
    data: { PaymentStatus: 'Paid', PaymentDate: new Date() },
  })
  const already = await tx.ledgerEntry.findFirst({
    where: { ReferenceType: 'Order', ReferenceID: orderId, TransactionType: 'OrderIncome' },
  })
  if (!already) {
    // Net of platform commission and payment transaction fee (see common/fees.ts)
    const net = await settleOrderFees(tx, orderId)
    const fresh = await tx.order.findUniqueOrThrow({ where: { OrderID: orderId } })
    await tx.ledgerEntry.create({
      data: {
        EnterpriseID: o.EnterpriseID,
        TransactionType: 'OrderIncome',
        Description: `Income from order #${orderId.slice(-6).toUpperCase()}`,
        ReferenceType: 'Order',
        ReferenceID: orderId,
        MoneyFlow: 'in',
        Amount: net,
        Metadata: JSON.stringify({
          gross: restaurantEarning(o),
          commission: fresh.CommissionAmount ?? 0,
          transactionFee: fresh.TransactionFeeAmount ?? 0,
        }),
      },
    })
  }
}

/** Refund approved: money goes back to the customer and out of the restaurant balance. */
export async function onRefunded(tx: Tx, orderId: string, amount: number, returnRequestId: string) {
  const o = await tx.order.findUniqueOrThrow({ where: { OrderID: orderId } })
  await tx.ledgerEntry.create({
    data: {
      EnterpriseID: o.EnterpriseID,
      TransactionType: 'Refund',
      Description: `Refund for order #${orderId.slice(-6).toUpperCase()}`,
      ReferenceType: 'ReturnRequest',
      ReferenceID: returnRequestId,
      MoneyFlow: 'out',
      Amount: round2(amount),
    },
  })
  await tx.payment.updateMany({ where: { OrderID: orderId, PaymentStatus: 'Paid' }, data: { PaymentStatus: 'Refunded' } })
}

/** Available balance = completed income - completed/pending money out. */
export async function enterpriseBalance(tx: Tx | Prisma.TransactionClient, enterpriseId: string): Promise<number> {
  const rows = await tx.ledgerEntry.groupBy({
    by: ['MoneyFlow'],
    where: { EnterpriseID: enterpriseId, Status: { in: ['Completed', 'Pending'] } },
    _sum: { Amount: true },
  })
  const inSum = rows.find((r) => r.MoneyFlow === 'in')?._sum.Amount ?? 0
  const outSum = rows.find((r) => r.MoneyFlow === 'out')?._sum.Amount ?? 0
  return round2(inSum - outSum)
}
