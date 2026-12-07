/** Admin operations: returns & refunds oversight, bulk order status updates, payment channels. */
import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common'
import { PrismaService } from '../prisma.service'
import { Auth, AuthUser, CurrentUser } from '../common/auth'
import { cancelOrderTx, onDelivered, onRefunded } from '../common/order-lifecycle'
import { CHANNEL_CODES, ChannelCode, channelConfigured, getChannels, saveChannel } from '../common/payment-channels'
import { matchesAll, round2 } from '../common/util'
import { parseImages } from '../common/mappers'

function parseJson(text: string): Record<string, unknown> {
  try {
    const v = JSON.parse(text || '{}')
    return v && typeof v === 'object' ? v : {}
  } catch {
    return {}
  }
}

// ---------------------------------------------------------------------------
// Returns & refunds (all restaurants)
// ---------------------------------------------------------------------------

@Controller('admin/returns')
@Auth('Admin')
export class AdminReturnsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@Query() q: Record<string, string>) {
    const rows = await this.prisma.returnRequest.findMany({
      where: {
        ...(q.status && q.status !== 'all' ? { Status: q.status } : {}),
        ...(q.enterpriseId ? { EnterpriseID: q.enterpriseId } : {}),
      },
      include: {
        customer: { include: { account: true } },
        enterprise: true,
        order: { include: { payments: { orderBy: { CreatedAt: 'desc' } } } },
        items: { include: { orderDetail: { include: { food: true } } } },
      },
      orderBy: { CreatedAt: 'desc' },
    })
    const all = await this.prisma.returnRequest.groupBy({ by: ['Status'], _count: { _all: true }, _sum: { RequestedAmount: true } })
    const items = rows
      .filter((r) => matchesAll(q.search, r.OrderID, r.customer.FullName, r.customer.account.Email, r.enterprise.EnterpriseName, r.ReasonText))
      .map((r) => ({
        id: r.ReturnRequestID,
        orderId: r.OrderID,
        status: r.Status,
        reasonCode: r.ReasonCode,
        reasonText: r.ReasonText,
        requestedSolution: r.RequestedSolution,
        requestedAmount: r.RequestedAmount,
        enterpriseNote: r.EnterpriseNote,
        evidenceImages: parseImages(JSON.stringify(parseJson(r.Metadata).evidenceImages ?? [])),
        requestedAt: r.CreatedAt,
        updatedAt: r.UpdatedAt,
        ageHours: Math.floor((Date.now() - r.CreatedAt.getTime()) / 3600000),
        customer: { name: r.customer.FullName || r.customer.account.Username, email: r.customer.account.Email },
        enterprise: { id: r.EnterpriseID, name: r.enterprise.EnterpriseName },
        order: {
          totalAmount: r.order.TotalAmount,
          orderDate: r.order.OrderDate,
          deliveredAt: r.order.DeliveredAt,
          paymentMethod: r.order.payments[0]?.PaymentMethod ?? null,
        },
        items: r.items.map((i) => ({ id: i.ItemID, foodName: i.orderDetail.food.DishName, imageUrl: i.orderDetail.food.ImageURL, quantity: i.Quantity, lineAmount: i.LineAmount })),
      }))
    return {
      items,
      summary: Object.fromEntries(all.map((s) => [s.Status, { count: s._count._all, amount: round2(s._sum.RequestedAmount ?? 0) }])),
    }
  }

  /** Admin decision (e.g. a restaurant is not responding, or a dispute). */
  @Patch(':id/status')
  async decide(@Param('id') id: string, @Body() b: { status?: string; note?: string }) {
    const r = await this.prisma.returnRequest.findUnique({ where: { ReturnRequestID: id } })
    if (!r) throw new NotFoundException('Return request not found')
    if (b.status !== 'Approved' && b.status !== 'Rejected') throw new BadRequestException('status must be Approved or Rejected')
    if (r.Status !== 'PendingReview') throw new BadRequestException(`This request is already ${r.Status}`)
    if (b.status === 'Rejected' && !b.note?.trim()) throw new BadRequestException('Please give the customer a reason for rejecting')
    await this.prisma.$transaction(async (tx) => {
      await tx.returnRequest.update({
        where: { ReturnRequestID: id },
        data: { Status: b.status, EnterpriseNote: `[Platform decision] ${b.note?.trim() || 'Approved by HanalaFood support'}` },
      })
      if (b.status === 'Approved') {
        await onRefunded(tx, r.OrderID, r.RequestedAmount, id)
        const order = await tx.order.findUniqueOrThrow({ where: { OrderID: r.OrderID } })
        if (r.RequestedAmount >= order.Subtotal - order.VoucherDiscount - 0.001) {
          await tx.order.update({ where: { OrderID: r.OrderID }, data: { Status: 'Refunded' } })
        }
      }
    })
    return { success: true }
  }
}

// ---------------------------------------------------------------------------
// Bulk order status
// ---------------------------------------------------------------------------

/** Which statuses an admin may move an order to, from where. */
export const ADMIN_BULK_TRANSITIONS: Record<string, string[]> = {
  Confirmed: ['Pending'],
  Preparing: ['Confirmed'],
  OutForDelivery: ['Preparing', 'ReadyForPickup'],
  Delivered: ['OutForDelivery', 'ReadyForPickup'],
  Completed: ['Delivered'],
  Cancelled: ['Pending', 'Confirmed', 'Preparing'],
}

@Controller('admin/orders')
@Auth('Admin')
export class AdminBulkOrdersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('bulk-status/rules')
  rules() {
    return { transitions: ADMIN_BULK_TRANSITIONS, maxOrders: 200 }
  }

  /** dryRun=true only reports what would happen. */
  @Post('bulk-status')
  async bulk(@CurrentUser() user: AuthUser, @Body() b: { orderIds?: string[]; status?: string; reason?: string; dryRun?: boolean }) {
    const target = b.status ?? ''
    const allowedFrom = ADMIN_BULK_TRANSITIONS[target]
    if (!allowedFrom) throw new BadRequestException(`status must be one of ${Object.keys(ADMIN_BULK_TRANSITIONS).join(', ')}`)
    const ids = [...new Set((b.orderIds ?? []).filter((x) => typeof x === 'string'))]
    if (!ids.length) throw new BadRequestException('Select at least one order')
    if (ids.length > 200) throw new BadRequestException('At most 200 orders per batch')
    if (target === 'Cancelled' && !b.reason?.trim()) throw new BadRequestException('A cancellation reason is required')

    const orders = await this.prisma.order.findMany({ where: { OrderID: { in: ids } }, include: { payments: { orderBy: { CreatedAt: 'desc' } } } })
    const byId = new Map(orders.map((o) => [o.OrderID, o]))
    const results: Array<{ orderId: string; from: string | null; ok: boolean; message: string }> = []

    for (const id of ids) {
      const o = byId.get(id)
      if (!o) { results.push({ orderId: id, from: null, ok: false, message: 'Order not found' }); continue }
      if (o.Status === target) { results.push({ orderId: id, from: o.Status, ok: false, message: `Already ${target}` }); continue }
      if (!allowedFrom.includes(o.Status)) {
        results.push({ orderId: id, from: o.Status, ok: false, message: `Cannot move from ${o.Status} to ${target}` })
        continue
      }
      if (b.dryRun) { results.push({ orderId: id, from: o.Status, ok: true, message: `Will move ${o.Status} → ${target}` }); continue }
      try {
        await this.prisma.$transaction(async (tx) => {
          if (target === 'Cancelled') {
            // Payment failed/refunded, voucher use returned, stock restored
            await cancelOrderTx(tx, id, `${b.reason!.trim()} (by admin ${user.username})`)
          } else {
            await tx.order.update({ where: { OrderID: id }, data: { Status: target } })
          }
          if (target === 'Delivered') await onDelivered(tx, id)
        })
        const refunded = target === 'Cancelled' && o.payments[0]?.PaymentStatus === 'Paid'
        results.push({ orderId: id, from: o.Status, ok: true, message: refunded ? `${o.Status} → ${target} (online payment marked for refund)` : `${o.Status} → ${target}` })
      } catch (e) {
        results.push({ orderId: id, from: o.Status, ok: false, message: (e as Error).message })
      }
    }
    return {
      success: true,
      dryRun: !!b.dryRun,
      updated: results.filter((r) => r.ok).length,
      skipped: results.filter((r) => !r.ok).length,
      results,
    }
  }
}

// ---------------------------------------------------------------------------
// Payment channels
// ---------------------------------------------------------------------------

async function channelStats(prisma: PrismaService) {
  const since = new Date(Date.now() - 30 * 86400000)
  const rows = await prisma.payment.groupBy({
    by: ['PaymentMethod', 'PaymentStatus'],
    where: { CreatedAt: { gte: since } },
    _count: { _all: true },
  })
  const paidAmount = await prisma.order.findMany({
    where: { OrderDate: { gte: since }, payments: { some: { PaymentStatus: 'Paid' } } },
    select: { TotalAmount: true, payments: { select: { PaymentMethod: true }, take: 1, orderBy: { CreatedAt: 'desc' } } },
  })
  const stats: Record<string, { payments: number; paid: number; failed: number; volume: number }> = {}
  for (const c of CHANNEL_CODES) stats[c] = { payments: 0, paid: 0, failed: 0, volume: 0 }
  for (const r of rows) {
    const s = stats[r.PaymentMethod]
    if (!s) continue
    s.payments += r._count._all
    if (r.PaymentStatus === 'Paid') s.paid += r._count._all
    if (r.PaymentStatus === 'Failed') s.failed += r._count._all
  }
  for (const o of paidAmount) {
    const m = o.payments[0]?.PaymentMethod
    if (m && stats[m]) stats[m].volume = round2(stats[m].volume + o.TotalAmount)
  }
  return stats
}

@Controller('admin/payment-channels')
@Auth('Admin')
export class AdminPaymentChannelsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list() {
    const [channels, stats, fees] = await Promise.all([
      getChannels(this.prisma),
      channelStats(this.prisma),
      this.prisma.feeRule.findMany({ where: { Kind: 'TransactionChannel', IsActive: true } }),
    ])
    const globalFee = (await this.prisma.feeRule.findFirst({ where: { Kind: 'TransactionGlobal', IsActive: true } }))?.Percent ?? 0
    return {
      channels: channels.map((c) => ({
        ...c,
        configured: channelConfigured(c.code),
        feePercent: c.code === 'Cash' ? 0 : fees.find((f) => f.PaymentMethod === c.code)?.Percent ?? globalFee,
        last30Days: stats[c.code],
      })),
    }
  }

  @Patch(':code')
  async update(@Param('code') code: string, @Body() b: { enabled?: boolean; displayName?: string; description?: string; minOrderAmount?: number; sortOrder?: number }) {
    if (!CHANNEL_CODES.includes(code as ChannelCode)) throw new NotFoundException('Unknown payment channel')
    const patch: Record<string, unknown> = {}
    if (typeof b.enabled === 'boolean') {
      if (b.enabled && !channelConfigured(code as ChannelCode)) {
        throw new BadRequestException(`${code} cannot be enabled until its API keys are set on the server`)
      }
      patch.enabled = b.enabled
    }
    if (b.displayName !== undefined) {
      if (!b.displayName.trim()) throw new BadRequestException('Display name is required')
      patch.displayName = b.displayName.trim().slice(0, 40)
    }
    if (b.description !== undefined) patch.description = b.description.trim().slice(0, 120)
    if (b.minOrderAmount !== undefined) {
      const v = Number(b.minOrderAmount)
      if (!Number.isFinite(v) || v < 0 || v > 1000) throw new BadRequestException('Minimum order must be between 0 and 1000')
      patch.minOrderAmount = round2(v)
    }
    if (b.sortOrder !== undefined) patch.sortOrder = Math.max(1, Math.min(9, Math.floor(Number(b.sortOrder))))
    if (patch.enabled === false) {
      const enabledOthers = (await getChannels(this.prisma)).filter((c) => c.enabled && c.code !== code)
      if (!enabledOthers.length) throw new BadRequestException('At least one payment channel must stay enabled')
    }
    return { success: true, channel: await saveChannel(this.prisma, code as ChannelCode, patch) }
  }
}

/** Public: channels the checkout should offer. */
@Controller('payment-channels')
export class PublicPaymentChannelsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list() {
    const channels = await getChannels(this.prisma)
    return {
      channels: channels
        .filter((c) => c.enabled)
        .map((c) => ({ code: c.code, displayName: c.displayName, description: c.description, minOrderAmount: c.minOrderAmount, available: channelConfigured(c.code) })),
    }
  }
}

