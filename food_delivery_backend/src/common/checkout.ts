/**
 * Shared checkout: turns the client's cart payload into orders (one per restaurant).
 * Used by cash-on-delivery (POST /orders) and online payments (Stripe, VNPay).
 * Prices always come from the database, never from the client.
 */
import { BadRequestException } from '@nestjs/common'
import { PrismaService } from '../prisma.service'
import { AuthUser } from './auth'
import { config } from './config'
import { cancelOrderTx, notifyNewOrder } from './order-lifecycle'
import { round2 } from './util'
import { assertChannelUsable } from './payment-channels'
import { addressProblem, assertPhone, check } from './validation'
import { isOpenAt } from './search-engine'

/** Same cap as the cart (cart.controller MAX_QTY). */
export const MAX_QTY_PER_DISH = 99

export interface CheckoutBody {
  cartItems?: Array<{ menuItem?: { id?: string }; foodId?: string; quantity?: number; specialInstructions?: string }>
  deliveryInfo?: { phone?: string; address?: string; lat?: number; lng?: number; name?: string }
  voucherCode?: string
  note?: string
}

export type PaymentMethod = 'Cash' | 'Stripe' | 'VNPay'

export interface PlacedOrders {
  orderIds: string[]
  total: number
  /** For payment providers' line items */
  lines: Array<{ name: string; unitPrice: number; quantity: number }>
  deliveryFeeTotal: number
  discountTotal: number
}

export async function placeOrders(
  prisma: PrismaService,
  user: AuthUser,
  body: CheckoutBody,
  method: PaymentMethod,
  transactionId?: string,
): Promise<PlacedOrders> {
  const rawPhone = (body.deliveryInfo?.phone ?? '').trim()
  const address = (body.deliveryInfo?.address ?? '').trim()
  if (!rawPhone) throw new BadRequestException('Phone number is required')
  if (!address) throw new BadRequestException('Delivery address is required')
  // Same rules as the profile form: a real Vietnamese number, a real address of sane length
  const phone = assertPhone(rawPhone, 'phone')
  check(addressProblem(address), 'address')

  if (!Array.isArray(body.cartItems)) throw new BadRequestException('Your cart is empty')
  if (body.cartItems.length > 200) throw new BadRequestException('Too many items in one order')
  const wanted = new Map<string, { quantity: number; note?: string }>()
  for (const item of body.cartItems) {
    const foodId = item?.menuItem?.id ?? item?.foodId
    const qty = Math.floor(Number(item?.quantity))
    if (!foodId || !Number.isFinite(qty) || qty < 1) continue
    const prev = wanted.get(foodId)
    const note = typeof item.specialInstructions === 'string' ? item.specialInstructions.slice(0, 300) : undefined
    wanted.set(foodId, { quantity: (prev?.quantity ?? 0) + qty, note: note || prev?.note })
  }
  if (!wanted.size) throw new BadRequestException('Your cart is empty')
  for (const w of wanted.values()) {
    if (w.quantity > MAX_QTY_PER_DISH) throw new BadRequestException(`You can order at most ${MAX_QTY_PER_DISH} of the same dish`)
  }

  const foods = await prisma.food.findMany({
    where: { FoodID: { in: [...wanted.keys()] } },
    include: { enterprise: { include: { account: true } } },
  })
  if (foods.length !== wanted.size) throw new BadRequestException('Some dishes no longer exist')
  for (const f of foods) {
    if (!f.IsAvailable) throw new BadRequestException(`"${f.DishName}" is not available right now`)
    const e = f.enterprise
    if (e.IsDeleted || !e.IsOpen || e.account.Status !== 'Active') {
      throw new BadRequestException(`${e.EnterpriseName} is not accepting orders right now`)
    }
    // Opening hours (Vietnam time, overnight hours supported) — same rule as "Open now" in search
    if (!isOpenAt(e.OpenHours, e.CloseHours)) {
      throw new BadRequestException(`${e.EnterpriseName} is closed now (open ${e.OpenHours}–${e.CloseHours})`)
    }
    const qty = wanted.get(f.FoodID)!.quantity
    if (f.Stock < qty) {
      throw new BadRequestException(f.Stock > 0 ? `Only ${f.Stock} "${f.DishName}" left` : `"${f.DishName}" is sold out`)
    }
  }

  const groups = new Map<string, typeof foods>()
  for (const f of foods) groups.set(f.EnterpriseID, [...(groups.get(f.EnterpriseID) ?? []), f])

  // Admin can disable a payment channel or set a minimum order (Payment Channels page)
  const foodTotal = round2(foods.reduce((s, f) => s + f.Price * wanted.get(f.FoodID)!.quantity, 0))
  await assertChannelUsable(prisma, method, foodTotal)

  // Platform voucher -> first order; restaurant voucher -> that restaurant's order
  let voucher: Awaited<ReturnType<typeof prisma.voucher.findFirst>> = null
  if (body.voucherCode?.trim()) {
    voucher = await prisma.voucher.findFirst({
      where: {
        Code: body.voucherCode.trim().toUpperCase(),
        Status: 'Approved',
        OR: [{ ExpiryDate: null }, { ExpiryDate: { gt: new Date() } }],
      },
    })
    if (!voucher || (voucher.MaxUsage != null && voucher.UsedCount >= voucher.MaxUsage)) {
      throw new BadRequestException('Voucher is invalid or expired')
    }
    if (voucher.EnterpriseID && !groups.has(voucher.EnterpriseID)) {
      throw new BadRequestException('This voucher does not apply to the restaurants in your cart')
    }
  }

  const customer = await prisma.customer.upsert({
    where: { AccountID: user.accountId },
    create: { AccountID: user.accountId, FullName: user.username },
    update: {},
  })
  const isCash = method === 'Cash'
  const result: PlacedOrders = { orderIds: [], total: 0, lines: [], deliveryFeeTotal: 0, discountTotal: 0 }
  let voucherUsed = false

  await prisma.$transaction(async (tx) => {
    // Reserve stock atomically: the conditional update fails if someone else bought the last ones meanwhile
    for (const f of foods) {
      const qty = wanted.get(f.FoodID)!.quantity
      const { count } = await tx.food.updateMany({ where: { FoodID: f.FoodID, Stock: { gte: qty } }, data: { Stock: { decrement: qty } } })
      if (!count) throw new BadRequestException(`"${f.DishName}" just sold out. Please update your cart`)
    }
    for (const [enterpriseId, lines] of groups) {
      const subtotal = round2(lines.reduce((s, f) => s + f.Price * wanted.get(f.FoodID)!.quantity, 0))
      let discount = 0
      const applies = !!voucher && !voucherUsed && (voucher.EnterpriseID ? voucher.EnterpriseID === enterpriseId : true)
      if (voucher && applies) {
        if (voucher.MinOrderValue != null && subtotal < voucher.MinOrderValue) {
          throw new BadRequestException(`Voucher requires a minimum order of $${voucher.MinOrderValue}`)
        }
        discount = voucher.DiscountPercent != null
          ? round2((subtotal * voucher.DiscountPercent) / 100)
          : Math.min(subtotal, voucher.DiscountAmount ?? 0)
        voucherUsed = true
      }
      const total = round2(Math.max(0, subtotal + config.deliveryFee - discount))
      const order = await tx.order.create({
        data: {
          CustomerID: customer.CustomerID,
          EnterpriseID: enterpriseId,
          Subtotal: subtotal,
          DeliveryFee: config.deliveryFee,
          VoucherDiscount: discount,
          TotalAmount: total,
          VoucherID: applies && voucher ? voucher.VoucherID : null,
          RecipientName: body.deliveryInfo?.name ?? customer.FullName,
          RecipientPhone: phone,
          DeliveryAddress: address,
          DeliveryNote: body.note ?? null,
          orderDetails: {
            create: lines.map((f) => {
              const { quantity, note } = wanted.get(f.FoodID)!
              return { FoodID: f.FoodID, Quantity: quantity, UnitPrice: f.Price, SubTotal: round2(f.Price * quantity), Note: note ?? null }
            }),
          },
          payments: { create: { PaymentMethod: method, PaymentStatus: 'Pending', TransactionID: transactionId ?? null } },
        },
      })
      result.orderIds.push(order.OrderID)
      result.total = round2(result.total + total)
      result.deliveryFeeTotal = round2(result.deliveryFeeTotal + config.deliveryFee)
      result.discountTotal = round2(result.discountTotal + discount)
      for (const f of lines) result.lines.push({ name: f.DishName, unitPrice: f.Price, quantity: wanted.get(f.FoodID)!.quantity })
      // Online payments notify the restaurant only once paid (see markOrdersPaid)
      if (isCash) {
        const itemCount = lines.reduce((n, f) => n + wanted.get(f.FoodID)!.quantity, 0)
        await notifyNewOrder(tx, order, customer.FullName || user.username, itemCount)
      }
    }
    if (voucher && voucherUsed) {
      // Atomic "use one": two simultaneous checkouts cannot both take the last use of a voucher
      const { count } = await tx.voucher.updateMany({
        where: {
          VoucherID: voucher.VoucherID,
          ...(voucher.MaxUsage != null ? { UsedCount: { lt: voucher.MaxUsage } } : {}),
        },
        data: { UsedCount: { increment: 1 } },
      })
      if (!count) throw new BadRequestException('Voucher is invalid or expired')
    }
    await tx.customer.update({
      where: { CustomerID: customer.CustomerID },
      data: {
        PhoneNumber: customer.PhoneNumber ?? phone,
        Address: customer.Address ?? address,
        Latitude: customer.Latitude ?? body.deliveryInfo?.lat ?? null,
        Longitude: customer.Longitude ?? body.deliveryInfo?.lng ?? null,
      },
    })
    if (isCash) {
      await tx.cartItem.deleteMany({ where: { OwnerKey: `acc:${user.accountId}`, FoodID: { in: [...wanted.keys()] } } })
    }
  })
  return result
}

/** Online payment confirmed: mark paid, notify restaurants, clear the purchased dishes from the cart. Idempotent. */
export async function markOrdersPaid(prisma: PrismaService, orderIds: string[], transactionId: string | null) {
  const orders = await prisma.order.findMany({
    where: { OrderID: { in: orderIds } },
    include: { payments: true, orderDetails: true, customer: { include: { account: true } } },
  })
  await prisma.$transaction(async (tx) => {
    for (const o of orders) {
      const pending = o.payments.find((p) => p.PaymentStatus === 'Pending')
      if (!pending) continue // already processed
      await tx.payment.update({
        where: { PaymentID: pending.PaymentID },
        data: { PaymentStatus: 'Paid', PaymentDate: new Date(), TransactionID: transactionId ?? pending.TransactionID },
      })
      const itemCount = o.orderDetails.reduce((n, d) => n + d.Quantity, 0)
      await notifyNewOrder(tx, o, o.customer.FullName || o.customer.account.Username, itemCount)
      await tx.cartItem.deleteMany({
        where: { OwnerKey: `acc:${o.customer.AccountID}`, FoodID: { in: o.orderDetails.map((d) => d.FoodID) } },
      })
    }
  })
}

/** Online payment failed/abandoned: cancel the unpaid orders and give the voucher use back. Idempotent. */
export async function markOrdersFailed(prisma: PrismaService, orderIds: string[], reason: string) {
  const orders = await prisma.order.findMany({ where: { OrderID: { in: orderIds }, Status: 'Pending' }, include: { payments: true } })
  await prisma.$transaction(async (tx) => {
    for (const o of orders) {
      if (!o.payments.some((p) => p.PaymentStatus === 'Pending')) continue
      await cancelOrderTx(tx, o.OrderID, reason)
    }
  })
}
