import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common'
import { FilesInterceptor } from '@nestjs/platform-express'
import { imageUploadOptions, publicFileUrl } from '../common/uploads'
import type { Prisma } from '@prisma/client'
import { PrismaService } from '../prisma.service'
import { Auth, AuthUser, CurrentUser } from '../common/auth'
import { ORDER_INCLUDE, serializeOrder } from '../common/mappers'
import { round2, toInt } from '../common/util'
import { CheckoutBody, placeOrders } from '../common/checkout'
import { cancelOrderTx } from '../common/order-lifecycle'

/** Frontend sends lowercase / snake_case statuses; DB stores PascalCase. */
const STATUS_FROM_QUERY: Record<string, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  preparing: 'Preparing',
  out_for_delivery: 'OutForDelivery',
  outfordelivery: 'OutForDelivery',
  delivered: 'Delivered',
  completed: 'Completed',
  cancelled: 'Cancelled',
  canceled: 'Cancelled',
  refunded: 'Refunded',
}

const CANCELLABLE = ['Pending', 'Confirmed']

@Controller('orders')
@Auth('Customer')
export class OrdersController {
  constructor(private readonly prisma: PrismaService) {}

  private async customerFor(user: AuthUser) {
    return this.prisma.customer.upsert({
      where: { AccountID: user.accountId },
      create: { AccountID: user.accountId, FullName: user.username },
      update: {},
    })
  }

  @Get()
  async list(@CurrentUser() user: AuthUser, @Query() q: Record<string, string>) {
    const page = toInt(q.page, 1)
    const limit = toInt(q.limit, 10, { max: 100 })
    const statusKey = (q.status ?? '').toLowerCase()
    const status = STATUS_FROM_QUERY[statusKey]
    const where: Prisma.OrderWhereInput = {
      customer: { AccountID: user.accountId },
      ...(status ? { Status: status } : {}),
      ...(q.startDate || q.endDate
        ? {
            OrderDate: {
              ...(q.startDate ? { gte: new Date(q.startDate) } : {}),
              ...(q.endDate ? { lte: new Date(`${q.endDate}T23:59:59.999`) } : {}),
            },
          }
        : {}),
    }
    const [rows, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        include: ORDER_INCLUDE,
        orderBy: { OrderDate: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.order.count({ where }),
    ])
    return { orders: rows.map(serializeOrder), total, page, limit }
  }

  @Get('track/:id')
  async track(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const o = await this.prisma.order.findFirst({
      where: { OrderID: id, customer: { AccountID: user.accountId } },
      include: { enterprise: true },
    })
    if (!o) throw new NotFoundException('Order not found')
    return { status: o.Status, estimatedDeliveryTime: o.enterprise.DeliveryTime }
  }

  @Get(':id')
  async detail(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const o = await this.prisma.order.findFirst({
      where: { OrderID: id, customer: { AccountID: user.accountId } },
      include: ORDER_INCLUDE,
    })
    if (!o) throw new NotFoundException('Order not found')
    return serializeOrder(o)
  }

  /** Cash-on-delivery checkout (see common/checkout.ts). */
  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() body: CheckoutBody) {
    const placed = await placeOrders(this.prisma, user, body, 'Cash')
    return { success: true, orderId: placed.orderIds[0], orderIds: placed.orderIds }
  }

  /** Customer cancellation (only before the restaurant starts preparing). */
  @Delete(':id')
  async cancel(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const o = await this.prisma.order.findFirst({
      where: { OrderID: id, customer: { AccountID: user.accountId } },
      include: { orderDetails: true },
    })
    if (!o) throw new NotFoundException('Order not found')
    if (!CANCELLABLE.includes(o.Status)) {
      throw new BadRequestException('This order can no longer be cancelled')
    }
    // Payment failed/refunded, voucher use returned, stock restored
    await this.prisma.$transaction((tx) => cancelOrderTx(tx, id, 'Cancelled by customer'))
    return { success: true, message: 'Order cancelled' }
  }

  // -------------------------------------------------------------------------
  // Return / refund requests (customer side)
  // -------------------------------------------------------------------------

  private serializeReturn(r: Prisma.ReturnRequestGetPayload<{ include: { items: { include: { orderDetail: { include: { food: true } } } } } }>) {
    return {
      id: r.ReturnRequestID,
      orderId: r.OrderID,
      status: r.Status,
      reasonCode: r.ReasonCode,
      reasonText: r.ReasonText,
      requestedSolution: r.RequestedSolution,
      requestedAmount: r.RequestedAmount,
      requestedAt: r.CreatedAt,
      updatedAt: r.UpdatedAt,
      enterpriseResponseNote: r.EnterpriseNote,
      items: r.items.map((i) => ({
        id: i.ItemID,
        orderDetailId: i.OrderDetailID,
        foodId: i.orderDetail.FoodID,
        foodName: i.orderDetail.food.DishName,
        imageUrl: i.orderDetail.food.ImageURL,
        quantity: i.Quantity,
        lineAmount: i.LineAmount,
      })),
    }
  }

  @Get(':id/returns')
  async getReturn(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const o = await this.prisma.order.findFirst({ where: { OrderID: id, customer: { AccountID: user.accountId } } })
    if (!o) throw new NotFoundException('Order not found')
    const r = await this.prisma.returnRequest.findFirst({
      where: { OrderID: id },
      include: { items: { include: { orderDetail: { include: { food: true } } } } },
      orderBy: { CreatedAt: 'desc' },
    })
    return { success: true, returnRequest: r ? this.serializeReturn(r) : null }
  }

  /** JSON or multipart (items as a JSON string + evidenceImages files). */
  @Post(':id/returns')
  @UseInterceptors(FilesInterceptor('evidenceImages', 3, imageUploadOptions))
  async createReturn(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { items?: unknown; reasonCode?: string; reasonText?: string; requestedSolution?: string; metadata?: unknown },
    @UploadedFiles() files: Express.Multer.File[] = [],
  ) {
    const o = await this.prisma.order.findFirst({
      where: { OrderID: id, customer: { AccountID: user.accountId } },
      include: { orderDetails: true },
    })
    if (!o) throw new NotFoundException('Order not found')
    if (!['Delivered', 'Completed'].includes(o.Status)) {
      throw new BadRequestException('Returns can only be requested for delivered orders')
    }
    const deliveredAt = o.DeliveredAt ?? o.UpdatedAt
    if (Date.now() - deliveredAt.getTime() > RETURN_WINDOW_MS) {
      throw new BadRequestException('The return window for this order has closed (3 days after delivery)')
    }
    const open = await this.prisma.returnRequest.count({
      where: { OrderID: id, Status: { in: ['PendingReview', 'Approved', 'Completed'] } },
    })
    if (open) throw new BadRequestException('A return request already exists for this order')
    if (!RETURN_REASONS.includes(body.reasonCode ?? '')) throw new BadRequestException('Invalid reason')

    let items: Array<{ orderDetailId?: string; quantity?: number }> = []
    try {
      items = typeof body.items === 'string' ? JSON.parse(body.items) : (body.items as typeof items) ?? []
    } catch {
      throw new BadRequestException('items must be a JSON array')
    }
    if (!Array.isArray(items) || !items.length) throw new BadRequestException('Select at least one item')

    const lines = items.map((it) => {
      const d = o.orderDetails.find((x) => x.OrderDetailID === it.orderDetailId)
      const qty = Math.floor(Number(it.quantity))
      if (!d) throw new BadRequestException('Item does not belong to this order')
      if (!(qty >= 1 && qty <= d.Quantity)) throw new BadRequestException('Invalid quantity for a returned item')
      return { OrderDetailID: d.OrderDetailID, Quantity: qty, LineAmount: round2(d.UnitPrice * qty) }
    })
    // Refund never exceeds what the customer paid for the food
    const amount = Math.min(round2(lines.reduce((s, l) => s + l.LineAmount, 0)), round2(o.Subtotal - o.VoucherDiscount))
    const solution = ['RefundOnly', 'Replace', 'StoreCredit'].includes(body.requestedSolution ?? '') ? body.requestedSolution! : 'RefundOnly'

    const customer = await this.customerFor(user)
    const r = await this.prisma.returnRequest.create({
      data: {
        OrderID: id,
        CustomerID: customer.CustomerID,
        EnterpriseID: o.EnterpriseID,
        ReasonCode: body.reasonCode!,
        ReasonText: body.reasonText?.toString().trim() || null,
        RequestedSolution: solution,
        RequestedAmount: amount,
        Metadata: JSON.stringify({ evidenceImages: files.map(publicFileUrl) }),
        items: { create: lines },
      },
    })
    return {
      success: true,
      returnRequest: { id: r.ReturnRequestID, orderId: id, status: r.Status, requestedAmount: amount, requestedAt: r.CreatedAt },
    }
  }
}

const RETURN_WINDOW_MS = 3 * 24 * 60 * 60 * 1000
const RETURN_REASONS = ['missing_items', 'wrong_item', 'quality_issue', 'damaged_spill', 'late_delivery', 'other']
