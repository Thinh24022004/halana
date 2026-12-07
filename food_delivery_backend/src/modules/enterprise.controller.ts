/**
 * Enterprise (restaurant owner) portal: /api/enterprise/*
 * Every endpoint is scoped to the signed-in enterprise's own restaurant.
 */
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UnauthorizedException,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import type { Prisma } from '@prisma/client'
import bcrypt from 'bcryptjs'
import { PrismaService } from '../prisma.service'
import { Auth, AuthUser, CurrentUser } from '../common/auth'
import { imageUploadOptions, publicFileUrl } from '../common/uploads'
import { addressProblem, assertEmail, assertPhone, assertUploadedImage, check, hoursProblem, shopNameProblem } from '../common/validation'
import { config } from '../common/config'
import {
  cancelOrderTx,
  ENTERPRISE_TRANSITIONS,
  enterpriseBalance,
  onDelivered,
  onRefunded,
  restaurantEarning,
} from '../common/order-lifecycle'
import { matchesAll, round2, toInt } from '../common/util'
import { parseImages } from '../common/mappers'
import { notifyOrderStatus } from '../common/user-settings'

function parseJson(text: string | null | undefined): Record<string, unknown> {
  try {
    const v = JSON.parse(text || '{}')
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch {
    return {}
  }
}

const HH_MM = /^([01]\d|2[0-3]):[0-5]\d$/
/** Sanity limits for menu items (prices are in USD; real dishes are a few dollars). */
const MAX_DISH_PRICE = 1000
const MAX_STOCK = 100_000

@Injectable()
export class EnterpriseContext {
  constructor(private readonly prisma: PrismaService) {}

  /** The signed-in user's restaurant (404 if the account has none). */
  async of(user: AuthUser) {
    const e = await this.prisma.enterprise.findUnique({ where: { AccountID: user.accountId } })
    if (!e || e.IsDeleted) throw new NotFoundException('Enterprise profile not found')
    return e
  }
}

const ORDER_LIST_INCLUDE = {
  customer: { include: { account: true } },
  orderDetails: { include: { food: true } },
  payments: { orderBy: { CreatedAt: 'desc' } },
  returnRequests: { orderBy: { CreatedAt: 'desc' }, take: 1 },
} satisfies Prisma.OrderInclude

type OrderListRow = Prisma.OrderGetPayload<{ include: typeof ORDER_LIST_INCLUDE }>

function serializeEnterpriseOrder(o: OrderListRow) {
  const payment = o.payments[0]
  const latestReturn = o.returnRequests[0]
  const metadata = {
    ...parseJson(o.Metadata),
    deliveryMethod: o.DeliveryMethod,
    checkout: { subtotal: o.Subtotal, deliveryFee: o.DeliveryFee, voucherDiscount: o.VoucherDiscount },
    ...(latestReturn ? { returnRequestId: latestReturn.ReturnRequestID, returnStatus: latestReturn.Status } : {}),
    refundPending: latestReturn?.Status === 'PendingReview',
  }
  return {
    id: o.OrderID,
    customerName: o.RecipientName || o.customer.FullName || o.customer.account.Username,
    customerUsername: o.customer.account.Username,
    totalAmount: o.TotalAmount,
    status: o.Status,
    createdAt: o.OrderDate,
    items: o.orderDetails.reduce((n, d) => n + d.Quantity, 0),
    deliveryAddress: o.DeliveryAddress,
    phoneNumber: o.RecipientPhone,
    customerAddress: o.customer.Address,
    metadata,
    orderDetails: o.orderDetails.map((d) => ({
      dishName: d.food.DishName,
      foodId: d.FoodID,
      quantity: d.Quantity,
      subTotal: d.SubTotal,
      imageUrl: d.food.ImageURL,
    })),
    estimatedDeliveryTime: null,
    paymentId: payment?.PaymentID ?? null,
    paymentStatus: payment?.PaymentStatus ?? null,
    paymentMethod: payment?.PaymentMethod ?? null,
  }
}

@Controller('enterprise')
@Auth('Enterprise')
export class EnterpriseController {
  constructor(private readonly prisma: PrismaService, private readonly ctx: EnterpriseContext) {}

  // -------------------------------------------------------------------------
  // Profile
  // -------------------------------------------------------------------------

  @Get('profile')
  async profile(@CurrentUser() user: AuthUser, @Query('include') include?: string) {
    const e = await this.ctx.of(user)
    const parts = new Set((include ?? '').split(',').map((s) => s.trim()))
    const full = await this.prisma.enterprise.findUniqueOrThrow({
      where: { EnterpriseID: e.EnterpriseID },
      include: {
        account: true,
        ...(parts.has('foods') ? { foods: { include: { foodCategory: true }, orderBy: { CreatedAt: 'desc' } } } : {}),
        ...(parts.has('menus') ? { menus: { orderBy: { CreatedAt: 'asc' } } } : {}),
        ...(parts.has('vouchers') ? { vouchers: { orderBy: { CreatedAt: 'desc' } } } : {}),
      },
    })
    const { PasswordHash: _ph, ...account } = full.account
    return { enterprise: { ...full, account } }
  }

  @Put('profile')
  async updateProfile(
    @CurrentUser() user: AuthUser,
    @Body()
    b: {
      EnterpriseName?: string; Address?: string; PhoneNumber?: string; Email?: string
      Description?: string; OpenHours?: string; CloseHours?: string; AvatarURL?: string
    },
  ) {
    const e = await this.ctx.of(user)
    // Same rules as the profile form (common/validation.ts)
    if (b.EnterpriseName !== undefined) check(shopNameProblem(String(b.EnterpriseName)), 'EnterpriseName')
    const phone = b.PhoneNumber !== undefined ? assertPhone(b.PhoneNumber, 'PhoneNumber') : undefined
    if (b.Address !== undefined) check(addressProblem(String(b.Address)), 'Address')
    if (b.Description !== undefined && String(b.Description).trim().length > 500) {
      throw new BadRequestException({ message: 'Description must be at most 500 characters', field: 'Description' })
    }
    if (b.OpenHours !== undefined || b.CloseHours !== undefined) {
      check(hoursProblem(b.OpenHours ?? e.OpenHours, b.CloseHours ?? e.CloseHours), 'OpenHours')
    }
    // Only images uploaded to this server, or https links
    if (b.AvatarURL) {
      const url = String(b.AvatarURL)
      if (!url.startsWith(`${config.publicUrl}/uploads/`) && !/^https:\/\/[^\s"'<>]+$/i.test(url)) {
        throw new BadRequestException({ message: 'Avatar must be an uploaded image', field: 'AvatarURL' })
      }
    }
    const email = b.Email !== undefined && b.Email !== '' ? assertEmail(b.Email, 'Email') : undefined
    if (email) {
      const clash = await this.prisma.account.findUnique({ where: { Email: email } })
      if (clash && clash.AccountID !== user.accountId) throw new ConflictException({ message: 'This email is already used by another account', field: 'Email' })
    }
    await this.prisma.$transaction([
      this.prisma.enterprise.update({
        where: { EnterpriseID: e.EnterpriseID },
        data: {
          ...(b.EnterpriseName !== undefined ? { EnterpriseName: String(b.EnterpriseName).trim().replace(/\s+/g, ' ') } : {}),
          ...(b.Address !== undefined ? { Address: String(b.Address).trim() } : {}),
          ...(phone !== undefined ? { PhoneNumber: phone } : {}),
          ...(b.Description !== undefined ? { Description: String(b.Description).trim() } : {}),
          ...(b.OpenHours ? { OpenHours: b.OpenHours } : {}),
          ...(b.CloseHours ? { CloseHours: b.CloseHours } : {}),
          ...(b.AvatarURL !== undefined ? { AvatarURL: b.AvatarURL || null } : {}),
        },
      }),
      this.prisma.account.update({
        where: { AccountID: user.accountId },
        data: {
          ...(email ? { Email: email } : {}),
          ...(b.AvatarURL !== undefined ? { Avatar: b.AvatarURL || null } : {}),
        },
      }),
    ])
    return { success: true }
  }

  // -------------------------------------------------------------------------
  // Dashboard
  // -------------------------------------------------------------------------

  @Get('dashboard/stats')
  async stats(@CurrentUser() user: AuthUser) {
    const e = await this.ctx.of(user)
    const now = Date.now()
    const DAY = 24 * 60 * 60 * 1000
    const [orders, totalProducts, rating] = await Promise.all([
      this.prisma.order.findMany({
        where: { EnterpriseID: e.EnterpriseID },
        select: { Status: true, Subtotal: true, VoucherDiscount: true, OrderDate: true, CustomerID: true },
      }),
      this.prisma.food.count({ where: { EnterpriseID: e.EnterpriseID } }),
      this.prisma.review.aggregate({
        where: { EnterpriseID: e.EnterpriseID, IsHidden: false, Rating: { not: null } },
        _avg: { Rating: true },
      }),
    ])
    const earned = orders.filter((o) => ['Delivered', 'Completed'].includes(o.Status))
    const inWindow = (o: { OrderDate: Date }, from: number, to: number) =>
      o.OrderDate.getTime() >= now - from * DAY && o.OrderDate.getTime() < now - to * DAY
    const growth = (cur: number, prev: number) => (prev > 0 ? Math.round(((cur - prev) / prev) * 1000) / 10 : cur > 0 ? 100 : 0)
    const revenue = (list: typeof earned) => list.reduce((s, o) => s + restaurantEarning(o), 0)
    return {
      totalOrders: orders.length,
      totalRevenue: round2(revenue(earned)),
      totalCustomers: new Set(orders.map((o) => o.CustomerID)).size,
      totalProducts,
      pendingOrders: orders.filter((o) => o.Status === 'Pending').length,
      completedOrders: earned.length,
      averageRating: Math.round((rating._avg.Rating ?? 0) * 10) / 10,
      revenueGrowth: growth(revenue(earned.filter((o) => inWindow(o, 30, 0))), revenue(earned.filter((o) => inWindow(o, 60, 30)))),
      orderGrowth: growth(orders.filter((o) => inWindow(o, 30, 0)).length, orders.filter((o) => inWindow(o, 60, 30)).length),
    }
  }

  // -------------------------------------------------------------------------
  // Orders
  // -------------------------------------------------------------------------

  @Get('orders/recent')
  async recentOrders(@CurrentUser() user: AuthUser) {
    const e = await this.ctx.of(user)
    const rows = await this.prisma.order.findMany({
      where: { EnterpriseID: e.EnterpriseID },
      include: ORDER_LIST_INCLUDE,
      orderBy: { OrderDate: 'desc' },
      take: 5,
    })
    return { orders: rows.map(serializeEnterpriseOrder) }
  }

  @Get('orders')
  async orders(@CurrentUser() user: AuthUser, @Query() q: Record<string, string>) {
    const e = await this.ctx.of(user)
    const rows = await this.prisma.order.findMany({
      where: { EnterpriseID: e.EnterpriseID },
      include: ORDER_LIST_INCLUDE,
      orderBy: { OrderDate: 'desc' },
    })
    const search = (q.search ?? '').trim()
    const field = q.searchField ?? ''
    const orders = rows.map(serializeEnterpriseOrder).filter((o) => {
      if (!search) return true
      if (field === 'orderId') return matchesAll(search, o.id)
      if (field === 'buyer' || field === 'customer') return matchesAll(search, o.customerName, o.customerUsername, o.phoneNumber)
      if (field === 'product') return o.orderDetails.some((d) => matchesAll(search, d.dishName))
      return matchesAll(search, o.id, o.customerName, ...o.orderDetails.map((d) => d.dishName))
    })
    return { orders }
  }

  private async ownOrder(user: AuthUser, orderId: string) {
    const e = await this.ctx.of(user)
    const o = await this.prisma.order.findFirst({ where: { OrderID: orderId, EnterpriseID: e.EnterpriseID } })
    if (!o) throw new NotFoundException('Order not found')
    return o
  }

  @Get('orders/:id')
  async order(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.ownOrder(user, id)
    const o = await this.prisma.order.findUniqueOrThrow({
      where: { OrderID: id },
      include: { ...ORDER_LIST_INCLUDE, voucher: true },
    })
    return {
      success: true,
      order: {
        orderId: o.OrderID,
        status: o.Status,
        totalAmount: o.TotalAmount,
        orderDate: o.OrderDate,
        deliveryAddress: o.DeliveryAddress,
        deliveryNote: o.DeliveryNote ?? '',
        estimatedDeliveryTime: null,
        deliveredAt: o.DeliveredAt,
        commissionAmount: null,
        metadata: serializeEnterpriseOrder(o).metadata,
        customer: {
          fullName: o.RecipientName || o.customer.FullName,
          username: o.customer.account.Username,
          email: o.customer.account.Email,
          phoneNumber: o.RecipientPhone || o.customer.PhoneNumber,
          address: o.customer.Address,
        },
        orderDetails: o.orderDetails.map((d) => ({
          orderDetailId: d.OrderDetailID,
          foodId: d.FoodID,
          dishName: d.food.DishName,
          unitPrice: d.UnitPrice,
          quantity: d.Quantity,
          subTotal: d.SubTotal,
          imageUrl: d.food.ImageURL,
        })),
        payments: o.payments.map((p) => ({
          paymentId: p.PaymentID,
          status: p.PaymentStatus,
          method: p.PaymentMethod,
          paymentDate: p.PaymentDate ?? p.CreatedAt,
          transactionId: p.TransactionID,
        })),
      },
    }
  }

  @Patch('orders/:id/status')
  async setStatus(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() b: { status?: string; reason?: string }) {
    const o = await this.ownOrder(user, id)
    const next = b.status ?? ''
    if (next === o.Status) return { success: true, orderId: id, status: o.Status, unchanged: true }
    const allowed = ENTERPRISE_TRANSITIONS[o.Status] ?? []
    if (!allowed.includes(next)) {
      throw new BadRequestException(`Cannot change an order from ${o.Status} to ${next || '(empty)'}`)
    }
    await this.prisma.$transaction(async (tx) => {
      if (next === 'Cancelled') {
        // Payment failed/refunded, voucher use returned, stock restored
        await cancelOrderTx(tx, id, b.reason?.trim().slice(0, 300) || 'Cancelled by restaurant')
      } else {
        await tx.order.update({ where: { OrderID: id }, data: { Status: next } })
      }
      if (next === 'Delivered') await onDelivered(tx, id)
    })
    // Email the customer if they opted in (Settings → Notifications)
    void notifyOrderStatus(this.prisma, id, next, next === 'Cancelled' ? b.reason?.trim() || 'Cancelled by restaurant' : null)
    return { success: true, orderId: id, status: next }
  }

  @Patch('orders/:id/delivery-method')
  async deliveryMethod(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() b: { deliveryMethod?: string }) {
    await this.ownOrder(user, id)
    if (b.deliveryMethod !== 'SelfDelivery' && b.deliveryMethod !== 'ThirdParty') {
      throw new BadRequestException('deliveryMethod must be SelfDelivery or ThirdParty')
    }
    await this.prisma.order.update({ where: { OrderID: id }, data: { DeliveryMethod: b.deliveryMethod } })
    return { success: true, orderId: id, deliveryMethod: b.deliveryMethod }
  }

  /** Restaurants may only remove orders that never went through (cancelled). */
  @Delete('orders/:id')
  async deleteOrder(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const o = await this.ownOrder(user, id)
    if (o.Status !== 'Cancelled') throw new BadRequestException('Only cancelled orders can be deleted')
    await this.prisma.order.delete({ where: { OrderID: id } })
    return { success: true }
  }

  // -------------------------------------------------------------------------
  // Menu: categories, dishes, images, menu groups
  // -------------------------------------------------------------------------

  @Get('category')
  async categories() {
    const categories = await this.prisma.foodCategory.findMany({ orderBy: { CategoryName: 'asc' } })
    return { categories: categories.map((c) => ({ CategoryID: c.CategoryID, CategoryName: c.CategoryName, Description: c.Description })) }
  }

  private validateFood(
    b: { DishName?: string; Description?: string; Price?: number; Stock?: number; FoodCategoryID?: string },
    partial: boolean,
  ) {
    if (!partial || b.DishName !== undefined) {
      const name = typeof b.DishName === 'string' ? b.DishName.trim() : ''
      if (!name) throw new BadRequestException({ message: 'Dish name is required', field: 'DishName' })
      if (name.length > 100) throw new BadRequestException({ message: 'Dish name must be at most 100 characters', field: 'DishName' })
    }
    if (typeof b.Description === 'string' && b.Description.trim().length > 1000) {
      throw new BadRequestException({ message: 'Description must be at most 1000 characters', field: 'Description' })
    }
    if (!partial || b.Price !== undefined) {
      const price = Number(b.Price)
      if (!Number.isFinite(price) || price <= 0) throw new BadRequestException({ message: 'Price must be greater than 0', field: 'Price' })
      if (price > MAX_DISH_PRICE) {
        throw new BadRequestException({ message: `Price must be at most $${MAX_DISH_PRICE.toLocaleString('en-US')}`, field: 'Price' })
      }
    }
    if (b.Stock !== undefined) {
      const stock = Number(b.Stock)
      if (!Number.isInteger(stock) || stock < 0 || stock > MAX_STOCK) {
        throw new BadRequestException({ message: `Stock must be a whole number from 0 to ${MAX_STOCK.toLocaleString('en-US')}`, field: 'Stock' })
      }
    }
    if (!partial && !b.FoodCategoryID) throw new BadRequestException('Category is required')
  }

  @Post('food')
  async createFood(
    @CurrentUser() user: AuthUser,
    @Body() b: { DishName?: string; Description?: string; Price?: number; Stock?: number; ImageURL?: string; FoodCategoryID?: string },
  ) {
    const e = await this.ctx.of(user)
    this.validateFood(b, false)
    if (!(await this.prisma.foodCategory.findUnique({ where: { CategoryID: b.FoodCategoryID! } }))) {
      throw new BadRequestException('Category not found')
    }
    const f = await this.prisma.food.create({
      data: {
        EnterpriseID: e.EnterpriseID,
        DishName: b.DishName!.trim(),
        Description: b.Description?.trim() || null,
        Price: round2(Number(b.Price)),
        // Not given -> the schema default (100), not 0: a 0-stock dish could never be ordered
        ...(b.Stock !== undefined ? { Stock: Number(b.Stock) } : {}),
        ImageURL: b.ImageURL || null,
        FoodCategoryID: b.FoodCategoryID!,
      },
    })
    return { success: true, food: f }
  }

  @Put('food')
  async updateFood(
    @CurrentUser() user: AuthUser,
    @Body() b: { FoodID?: string; DishName?: string; Description?: string; Price?: number; Stock?: number; IsAvailable?: boolean; ImageURL?: string; FoodCategoryID?: string },
  ) {
    const e = await this.ctx.of(user)
    const food = b.FoodID ? await this.prisma.food.findFirst({ where: { FoodID: b.FoodID, EnterpriseID: e.EnterpriseID } }) : null
    if (!food) throw new NotFoundException('Dish not found')
    this.validateFood(b, true)
    const f = await this.prisma.food.update({
      where: { FoodID: food.FoodID },
      data: {
        ...(b.DishName !== undefined ? { DishName: b.DishName.trim() } : {}),
        ...(b.Description !== undefined ? { Description: b.Description?.trim() || null } : {}),
        ...(b.Price !== undefined ? { Price: round2(Number(b.Price)) } : {}),
        ...(b.Stock !== undefined ? { Stock: Number(b.Stock) } : {}),
        ...(typeof b.IsAvailable === 'boolean' ? { IsAvailable: b.IsAvailable } : {}),
        ...(b.ImageURL !== undefined ? { ImageURL: b.ImageURL || null } : {}),
        ...(b.FoodCategoryID ? { FoodCategoryID: b.FoodCategoryID } : {}),
      },
    })
    return { success: true, food: f }
  }

  @Delete('food')
  async deleteFood(@CurrentUser() user: AuthUser, @Query('foodId') foodId: string) {
    // Without this, FoodID: undefined would match ANY dish of the restaurant
    if (typeof foodId !== 'string' || !foodId.trim()) throw new BadRequestException('foodId is required')
    const e = await this.ctx.of(user)
    const food = await this.prisma.food.findFirst({ where: { FoodID: foodId, EnterpriseID: e.EnterpriseID } })
    if (!food) throw new NotFoundException('Dish not found')
    const used = await this.prisma.orderDetail.count({ where: { FoodID: foodId } })
    if (used > 0) {
      // Keep order history intact: hide the dish instead of deleting it
      await this.prisma.food.update({ where: { FoodID: foodId }, data: { IsAvailable: false } })
      return { success: true, deactivated: true, message: 'Dish has past orders, so it was deactivated instead of deleted' }
    }
    await this.prisma.food.delete({ where: { FoodID: foodId } })
    return { success: true }
  }

  @Post('food-image')
  @UseInterceptors(FileInterceptor('file', imageUploadOptions))
  async uploadFoodImage(@UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('No image file received')
    assertUploadedImage(file, { allowed: ['jpeg', 'png', 'webp'], maxBytes: 5 * 1024 * 1024, label: 'Dish photo' })
    return { success: true, url: publicFileUrl(file) }
  }

  @Post('menu')
  async createMenu(@CurrentUser() user: AuthUser, @Body() b: { MenuName?: string; Description?: string }) {
    const e = await this.ctx.of(user)
    if (!b.MenuName?.trim()) throw new BadRequestException('Menu name is required')
    const m = await this.prisma.menu.create({
      data: { EnterpriseID: e.EnterpriseID, MenuName: b.MenuName.trim(), Description: b.Description?.trim() || null },
    })
    return { success: true, menu: m }
  }

  @Put('menu')
  async updateMenu(@CurrentUser() user: AuthUser, @Body() b: { MenuID?: string; MenuName?: string; Description?: string }) {
    const e = await this.ctx.of(user)
    const menu = b.MenuID ? await this.prisma.menu.findFirst({ where: { MenuID: b.MenuID, EnterpriseID: e.EnterpriseID } }) : null
    if (!menu) throw new NotFoundException('Menu not found')
    if (b.MenuName !== undefined && !b.MenuName.trim()) throw new BadRequestException('Menu name is required')
    const m = await this.prisma.menu.update({
      where: { MenuID: menu.MenuID },
      data: {
        ...(b.MenuName !== undefined ? { MenuName: b.MenuName.trim() } : {}),
        ...(b.Description !== undefined ? { Description: b.Description?.trim() || null } : {}),
      },
    })
    return { success: true, menu: m }
  }

  @Delete('menu')
  async deleteMenu(@CurrentUser() user: AuthUser, @Query('menuId') menuId: string) {
    const e = await this.ctx.of(user)
    const { count } = await this.prisma.menu.deleteMany({ where: { MenuID: menuId, EnterpriseID: e.EnterpriseID } })
    if (!count) throw new NotFoundException('Menu not found')
    return { success: true }
  }

  // -------------------------------------------------------------------------
  // Vouchers (created as Pending; the platform admin approves them)
  // -------------------------------------------------------------------------

  private voucherData(b: { Code?: string; ExpiryDate?: string; DiscountPercent?: number; DiscountAmount?: number; MinOrderValue?: number; MaxUsage?: number }, partial: boolean) {
    const pct = b.DiscountPercent != null ? Number(b.DiscountPercent) : null
    const amt = b.DiscountAmount != null ? Number(b.DiscountAmount) : null
    if (!partial && !b.Code?.trim()) throw new BadRequestException('Voucher code is required')
    if (b.Code && !/^[A-Za-z0-9_-]{3,30}$/.test(b.Code.trim())) throw new BadRequestException('Code must be 3-30 letters, digits, - or _')
    if (!partial && pct == null && amt == null) throw new BadRequestException('Set a discount percent or amount')
    if (pct != null && !(pct > 0 && pct <= 100)) throw new BadRequestException('Discount percent must be between 1 and 100')
    if (amt != null && !(amt > 0)) throw new BadRequestException('Discount amount must be positive')
    const expiry = b.ExpiryDate ? new Date(b.ExpiryDate) : undefined
    if (expiry && Number.isNaN(expiry.getTime())) throw new BadRequestException('Invalid expiry date')
    if (expiry && expiry.getTime() < Date.now()) throw new BadRequestException('Expiry date must be in the future')
    return {
      ...(b.Code ? { Code: b.Code.trim().toUpperCase() } : {}),
      ...(expiry ? { ExpiryDate: expiry } : {}),
      ...(pct != null ? { DiscountPercent: pct, DiscountAmount: null } : {}),
      ...(amt != null && pct == null ? { DiscountAmount: amt, DiscountPercent: null } : {}),
      ...(b.MinOrderValue !== undefined ? { MinOrderValue: b.MinOrderValue != null ? Number(b.MinOrderValue) : null } : {}),
      ...(b.MaxUsage !== undefined ? { MaxUsage: b.MaxUsage != null ? Math.floor(Number(b.MaxUsage)) : null } : {}),
    }
  }

  @Post('voucher')
  async createVoucher(@CurrentUser() user: AuthUser, @Body() b: Parameters<EnterpriseController['voucherData']>[0]) {
    const e = await this.ctx.of(user)
    const data = this.voucherData(b, false)
    if (await this.prisma.voucher.findUnique({ where: { Code: data.Code! } })) throw new ConflictException('Voucher code already exists')
    const v = await this.prisma.voucher.create({
      data: { ...data, Code: data.Code!, EnterpriseID: e.EnterpriseID, CreatedBy: 'Enterprise', Status: 'Pending' },
    })
    return { success: true, voucher: v }
  }

  @Put('voucher')
  async updateVoucher(@CurrentUser() user: AuthUser, @Body() b: Parameters<EnterpriseController['voucherData']>[0] & { VoucherID?: string }) {
    const e = await this.ctx.of(user)
    const v = b.VoucherID ? await this.prisma.voucher.findFirst({ where: { VoucherID: b.VoucherID, EnterpriseID: e.EnterpriseID } }) : null
    if (!v) throw new NotFoundException('Voucher not found')
    const data = this.voucherData(b, true)
    if (data.Code && data.Code !== v.Code && (await this.prisma.voucher.findUnique({ where: { Code: data.Code } }))) {
      throw new ConflictException('Voucher code already exists')
    }
    // Editing a voucher sends it back for admin approval
    const updated = await this.prisma.voucher.update({ where: { VoucherID: v.VoucherID }, data: { ...data, Status: 'Pending' } })
    return { success: true, voucher: updated }
  }

  // -------------------------------------------------------------------------
  // Reviews
  // -------------------------------------------------------------------------

  @Get('reviews')
  async reviews(@CurrentUser() user: AuthUser, @Query() q: Record<string, string>) {
    const e = await this.ctx.of(user)
    const all = await this.prisma.review.findMany({
      where: { EnterpriseID: e.EnterpriseID },
      include: { customer: { include: { account: true } } },
      orderBy: { CreatedAt: 'desc' },
    })
    const status = (q.status ?? 'all').toLowerCase()
    const start = q.startDate ? new Date(q.startDate).getTime() : -Infinity
    const end = q.endDate ? new Date(`${q.endDate}T23:59:59.999`).getTime() : Infinity
    const filtered = all
      .filter((r) => !q.rating || q.rating === 'all' || String(r.Rating ?? '') === q.rating)
      .filter((r) => status === 'all' || (status === 'hidden' ? r.IsHidden : !r.IsHidden))
      .filter((r) => r.CreatedAt.getTime() >= start && r.CreatedAt.getTime() <= end)
      .filter((r) => matchesAll(q.q, r.Comment, r.customer.FullName, r.customer.account.Username))
    const sort = q.sort ?? 'newest'
    filtered.sort((a, b) =>
      sort === 'oldest' ? a.CreatedAt.getTime() - b.CreatedAt.getTime()
      : sort === 'highest' ? (b.Rating ?? 0) - (a.Rating ?? 0)
      : sort === 'lowest' ? (a.Rating ?? 0) - (b.Rating ?? 0)
      : b.CreatedAt.getTime() - a.CreatedAt.getTime(),
    )
    const page = toInt(q.page, 1)
    const limit = toInt(q.limit, 50, { max: 200 })
    const rated = all.filter((r) => r.Rating != null)
    const distribution: Record<string, number> = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 }
    for (const r of rated) distribution[String(r.Rating)] = (distribution[String(r.Rating)] ?? 0) + 1
    return {
      success: true,
      reviews: filtered.slice((page - 1) * limit, page * limit).map((r) => ({
        id: r.ReviewID,
        customerName: r.customer.FullName || r.customer.account.Username,
        customerEmail: r.customer.account.Email,
        rating: r.Rating ?? 0,
        comment: r.Comment ?? '',
        createdAt: r.CreatedAt,
        updatedAt: r.UpdatedAt,
        images: parseImages(r.Images),
        isHidden: r.IsHidden,
      })),
      stats: {
        averageRating: rated.length ? Math.round((rated.reduce((s, r) => s + (r.Rating ?? 0), 0) / rated.length) * 10) / 10 : 0,
        totalReviews: all.length,
        ratingDistribution: distribution,
        visibleCount: all.filter((r) => !r.IsHidden).length,
        hiddenCount: all.filter((r) => r.IsHidden).length,
        supportsVisibility: true,
      },
      pagination: { page, limit, total: filtered.length, totalPages: Math.ceil(filtered.length / limit) },
      features: { visibilityToggle: true },
    }
  }

  @Patch('reviews/:id')
  async setReviewHidden(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() b: { isHidden?: boolean }) {
    const e = await this.ctx.of(user)
    if (typeof b.isHidden !== 'boolean') throw new BadRequestException('isHidden must be true or false')
    const { count } = await this.prisma.review.updateMany({
      where: { ReviewID: id, EnterpriseID: e.EnterpriseID },
      data: { IsHidden: b.isHidden },
    })
    if (!count) throw new NotFoundException('Review not found')
    return { success: true, reviewId: id, isHidden: b.isHidden }
  }

  /** Legacy "request visibility change" endpoint: applied immediately for the restaurant's own reviews. */
  @Post('reviews/request')
  async requestReviewVisibility(@CurrentUser() user: AuthUser, @Body() b: { reviewId?: string; action?: string }) {
    if (!b.reviewId || (b.action !== 'hide' && b.action !== 'show')) throw new BadRequestException('reviewId and action (hide|show) are required')
    return this.setReviewHidden(user, b.reviewId, { isHidden: b.action === 'hide' })
  }

  // -------------------------------------------------------------------------
  // Notifications
  // -------------------------------------------------------------------------

  @Get('notifications')
  async notifications(@CurrentUser() user: AuthUser, @Query() q: Record<string, string>) {
    const e = await this.ctx.of(user)
    const limit = toInt(q.limit, 20, { max: 100 })
    const where: Prisma.NotificationWhereInput = {
      EnterpriseID: e.EnterpriseID,
      ...(q.unread === '1' ? { ReadAt: null } : {}),
    }
    const [rows, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: { CreatedAt: 'desc' },
        ...(q.cursor ? { cursor: { NotificationID: q.cursor }, skip: 1 } : {}),
        take: limit + 1,
      }),
      this.prisma.notification.count({ where: { EnterpriseID: e.EnterpriseID, ReadAt: null } }),
    ])
    const page = rows.slice(0, limit)
    return {
      success: true,
      notifications: page.map((n) => ({
        id: n.NotificationID,
        type: n.Type,
        title: n.Title,
        body: n.Body,
        data: parseJson(n.Data),
        readAt: n.ReadAt,
        createdAt: n.CreatedAt,
      })),
      unreadCount,
      nextCursor: rows.length > limit ? page[page.length - 1].NotificationID : null,
    }
  }

  @Patch('notifications/read-all')
  async readAll(@CurrentUser() user: AuthUser) {
    const e = await this.ctx.of(user)
    const { count } = await this.prisma.notification.updateMany({
      where: { EnterpriseID: e.EnterpriseID, ReadAt: null },
      data: { ReadAt: new Date() },
    })
    return { success: true, updated: count }
  }

  @Patch('notifications/:id/read')
  async readOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const e = await this.ctx.of(user)
    const { count } = await this.prisma.notification.updateMany({
      where: { NotificationID: id, EnterpriseID: e.EnterpriseID, ReadAt: null },
      data: { ReadAt: new Date() },
    })
    return { success: true, updated: count }
  }

  @Delete('notifications/:id')
  async deleteNotification(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const e = await this.ctx.of(user)
    const { count } = await this.prisma.notification.deleteMany({ where: { NotificationID: id, EnterpriseID: e.EnterpriseID } })
    return { success: true, deleted: count }
  }

  // -------------------------------------------------------------------------
  // Returns / refunds
  // -------------------------------------------------------------------------

  @Get('returns')
  async returns(@CurrentUser() user: AuthUser, @Query() q: Record<string, string>) {
    const e = await this.ctx.of(user)
    const rows = await this.prisma.returnRequest.findMany({
      where: {
        EnterpriseID: e.EnterpriseID,
        ...(q.status && q.status !== 'All' ? { Status: q.status } : {}),
        ...(q.startDate || q.endDate
          ? {
              CreatedAt: {
                ...(q.startDate ? { gte: new Date(q.startDate) } : {}),
                ...(q.endDate ? { lte: new Date(`${q.endDate}T23:59:59.999`) } : {}),
              },
            }
          : {}),
      },
      include: {
        customer: { include: { account: true } },
        order: true,
        items: { include: { orderDetail: { include: { food: true } } } },
      },
      orderBy: { CreatedAt: 'desc' },
    })
    const list = rows
      .filter((r) => matchesAll(q.search, r.OrderID, r.customer.FullName, r.ReasonText))
      .map((r) => ({
        id: r.ReturnRequestID,
        orderId: r.OrderID,
        status: r.Status,
        reasonCode: r.ReasonCode,
        reasonText: r.ReasonText,
        requestedSolution: r.RequestedSolution,
        requestedAmount: r.RequestedAmount,
        metadata: parseJson(r.Metadata),
        requestedAt: r.CreatedAt,
        updatedAt: r.UpdatedAt,
        customer: { name: r.customer.FullName || r.customer.account.Username },
        order: {
          orderDate: r.order.OrderDate,
          totalAmount: r.order.TotalAmount,
          cancelReason: r.order.CancelReason,
          refundPending: r.Status === 'PendingReview',
        },
        items: r.items.map((i) => ({
          id: i.ItemID,
          orderDetailId: i.OrderDetailID,
          foodId: i.orderDetail.FoodID,
          foodName: i.orderDetail.food.DishName,
          imageUrl: i.orderDetail.food.ImageURL,
          quantity: i.Quantity,
          lineAmount: i.LineAmount,
        })),
      }))
    return { success: true, totalCount: list.length, returns: list }
  }

  @Patch('returns/:id/status')
  async setReturnStatus(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() b: { status?: string; internalNote?: string }) {
    const e = await this.ctx.of(user)
    const r = await this.prisma.returnRequest.findFirst({ where: { ReturnRequestID: id, EnterpriseID: e.EnterpriseID } })
    if (!r) throw new NotFoundException('Return request not found')
    if (b.status !== 'Approved' && b.status !== 'Rejected') throw new BadRequestException('status must be Approved or Rejected')
    if (r.Status !== 'PendingReview') throw new BadRequestException(`This request is already ${r.Status}`)
    await this.prisma.$transaction(async (tx) => {
      await tx.returnRequest.update({
        where: { ReturnRequestID: id },
        data: { Status: b.status, EnterpriseNote: b.internalNote?.trim() || null },
      })
      if (b.status === 'Approved') {
        await onRefunded(tx, r.OrderID, r.RequestedAmount, id)
        const order = await tx.order.findUniqueOrThrow({ where: { OrderID: r.OrderID } })
        if (r.RequestedAmount >= order.TotalAmount - 0.001) {
          await tx.order.update({ where: { OrderID: r.OrderID }, data: { Status: 'Refunded' } })
        }
      }
    })
    return { success: true, id, status: b.status, orderId: r.OrderID }
  }

  // -------------------------------------------------------------------------
  // Finance: password re-check, bank accounts, income ledger, withdrawals
  // -------------------------------------------------------------------------

  @Post('finance/verify-password')
  async verifyPassword(@CurrentUser() user: AuthUser, @Body() b: { password?: string }) {
    const account = await this.prisma.account.findUniqueOrThrow({ where: { AccountID: user.accountId } })
    if (!b.password || !(await bcrypt.compare(b.password, account.PasswordHash))) {
      throw new UnauthorizedException('Incorrect password')
    }
    return { success: true }
  }

  private serializeDestination(d: Prisma.PayoutDestinationGetPayload<object>) {
    return {
      id: d.DestinationID,
      kind: d.Kind,
      label: d.Label,
      isDefault: d.IsDefault,
      isActive: d.IsActive,
      verifiedAt: d.VerifiedAt,
      createdAt: d.CreatedAt,
      updatedAt: d.UpdatedAt,
      bankName: d.BankName,
      bankCode: d.BankCode,
      accountHolderName: d.AccountHolderName,
      accountNumber: d.AccountNumber,
      branchName: d.BranchName,
      countryCode: d.CountryCode,
      providerCode: d.ProviderCode,
      walletRef: d.WalletRef,
      walletDisplayName: d.WalletDisplayName,
    }
  }

  @Get('bank-accounts')
  async bankAccounts(@CurrentUser() user: AuthUser) {
    const e = await this.ctx.of(user)
    const rows = await this.prisma.payoutDestination.findMany({
      where: { EnterpriseID: e.EnterpriseID },
      orderBy: [{ IsDefault: 'desc' }, { CreatedAt: 'asc' }],
    })
    return { success: true, bankAccounts: rows.map((d) => this.serializeDestination(d)) }
  }

  private destinationData(b: Record<string, unknown>, kind: string, partial: boolean) {
    const str = (k: string) => (typeof b[k] === 'string' ? (b[k] as string).trim() : undefined)
    if (kind === 'BankAccount') {
      if (!partial || b.bankName !== undefined) if (!str('bankName')) throw new BadRequestException('bankName is required')
      if (!partial || b.accountHolderName !== undefined) if (!str('accountHolderName')) throw new BadRequestException('accountHolderName is required')
      if (!partial || b.accountNumber !== undefined) {
        if (!/^\d{6,20}$/.test(str('accountNumber') ?? '')) throw new BadRequestException('accountNumber must be 6-20 digits')
      }
    } else if (kind === 'EWallet') {
      if (!partial || b.providerCode !== undefined) if (!str('providerCode')) throw new BadRequestException('providerCode is required')
      if (!partial || b.walletRef !== undefined) if (!str('walletRef')) throw new BadRequestException('walletRef is required')
    } else {
      throw new BadRequestException('kind must be BankAccount or EWallet')
    }
    const map: Record<string, string> = {
      label: 'Label', bankName: 'BankName', bankCode: 'BankCode', accountHolderName: 'AccountHolderName',
      accountNumber: 'AccountNumber', branchName: 'BranchName', countryCode: 'CountryCode',
      providerCode: 'ProviderCode', walletRef: 'WalletRef', walletDisplayName: 'WalletDisplayName',
    }
    const data: Record<string, unknown> = {}
    for (const [k, col] of Object.entries(map)) if (b[k] !== undefined) data[col] = str(k) || null
    if (typeof b.isActive === 'boolean') data.IsActive = b.isActive
    return data
  }

  @Post('bank-accounts')
  async createBankAccount(@CurrentUser() user: AuthUser, @Body() b: Record<string, unknown>) {
    const e = await this.ctx.of(user)
    const kind = String(b.kind ?? '')
    const data = this.destinationData(b, kind, false)
    if (kind === 'BankAccount') {
      const dup = await this.prisma.payoutDestination.findFirst({
        where: { EnterpriseID: e.EnterpriseID, AccountNumber: data.AccountNumber as string, BankName: data.BankName as string },
      })
      if (dup) throw new ConflictException('This bank account already exists')
    }
    const count = await this.prisma.payoutDestination.count({ where: { EnterpriseID: e.EnterpriseID } })
    const makeDefault = b.isDefault === true || count === 0
    const created = await this.prisma.$transaction(async (tx) => {
      if (makeDefault) await tx.payoutDestination.updateMany({ where: { EnterpriseID: e.EnterpriseID }, data: { IsDefault: false } })
      return tx.payoutDestination.create({
        data: { ...(data as object), EnterpriseID: e.EnterpriseID, Kind: kind, IsDefault: makeDefault },
      })
    })
    return { success: true, id: created.DestinationID }
  }

  @Patch('bank-accounts/:id')
  async updateBankAccount(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() b: Record<string, unknown>) {
    const e = await this.ctx.of(user)
    const d = await this.prisma.payoutDestination.findFirst({ where: { DestinationID: id, EnterpriseID: e.EnterpriseID } })
    if (!d) throw new NotFoundException('Bank account not found')
    const data = this.destinationData(b, d.Kind, true)
    await this.prisma.$transaction(async (tx) => {
      if (b.isDefault === true) {
        await tx.payoutDestination.updateMany({ where: { EnterpriseID: e.EnterpriseID }, data: { IsDefault: false } })
        data.IsDefault = true
      }
      await tx.payoutDestination.update({ where: { DestinationID: id }, data })
    })
    return { success: true }
  }

  @Delete('bank-accounts/:id')
  async deleteBankAccount(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const e = await this.ctx.of(user)
    const d = await this.prisma.payoutDestination.findFirst({ where: { DestinationID: id, EnterpriseID: e.EnterpriseID } })
    if (!d) throw new NotFoundException('Bank account not found')
    const pending = await this.prisma.payoutRequest.count({ where: { DestinationID: id, Status: 'Pending' } })
    if (pending) throw new BadRequestException('This account has a pending withdrawal')
    await this.prisma.$transaction(async (tx) => {
      await tx.payoutRequest.updateMany({ where: { DestinationID: id }, data: { DestinationID: null } })
      await tx.payoutDestination.delete({ where: { DestinationID: id } })
      if (d.IsDefault) {
        const next = await tx.payoutDestination.findFirst({ where: { EnterpriseID: e.EnterpriseID }, orderBy: { CreatedAt: 'asc' } })
        if (next) await tx.payoutDestination.update({ where: { DestinationID: next.DestinationID }, data: { IsDefault: true } })
      }
    })
    return { success: true }
  }

  @Get('income/summary')
  async incomeSummary(@CurrentUser() user: AuthUser) {
    const e = await this.ctx.of(user)
    const [balance, destination, pending] = await Promise.all([
      enterpriseBalance(this.prisma, e.EnterpriseID),
      this.prisma.payoutDestination.findFirst({ where: { EnterpriseID: e.EnterpriseID, IsDefault: true, IsActive: true } }),
      this.prisma.payoutRequest.count({ where: { EnterpriseID: e.EnterpriseID, Status: 'Pending' } }),
    ])
    const now = new Date()
    return {
      success: true,
      currency: 'USD',
      period: { start: new Date(now.getFullYear(), now.getMonth(), 1).toISOString(), end: now.toISOString() },
      settlement: null,
      balance,
      defaultPayoutDestination: destination
        ? {
            id: destination.DestinationID,
            kind: destination.Kind,
            bankName: destination.BankName,
            accountNumber: destination.AccountNumber,
            walletRef: destination.WalletRef,
            walletDisplayName: destination.WalletDisplayName,
          }
        : null,
      canWithdraw: balance > 0 && !!destination && pending === 0,
    }
  }

  @Get('income/transactions')
  async incomeTransactions(@CurrentUser() user: AuthUser, @Query() q: Record<string, string>) {
    const e = await this.ctx.of(user)
    const limit = toInt(q.limit, 20, { max: 100 })
    const types = q.types ? q.types.split(',').filter(Boolean) : []
    const rows = await this.prisma.ledgerEntry.findMany({
      where: {
        EnterpriseID: e.EnterpriseID,
        ...(q.moneyFlow === 'in' || q.moneyFlow === 'out' ? { MoneyFlow: q.moneyFlow } : {}),
        ...(types.length ? { TransactionType: { in: types } } : {}),
        ...(q.searchOrderId ? { ReferenceID: { contains: q.searchOrderId } } : {}),
        ...(q.from || q.to
          ? {
              CreatedAt: {
                ...(q.from ? { gte: new Date(q.from) } : {}),
                ...(q.to ? { lte: new Date(`${q.to.slice(0, 10)}T23:59:59.999`) } : {}),
              },
            }
          : {}),
      },
      orderBy: { CreatedAt: 'desc' },
      ...(q.cursor ? { cursor: { EntryID: q.cursor }, skip: 1 } : {}),
      take: limit + 1,
    })
    const page = rows.slice(0, limit)
    return {
      success: true,
      nextCursor: rows.length > limit ? page[page.length - 1].EntryID : null,
      transactions: page.map((t) => ({
        id: t.EntryID,
        createdAt: t.CreatedAt,
        transactionType: t.TransactionType,
        description: t.Description,
        referenceId: t.ReferenceID,
        moneyFlow: t.MoneyFlow,
        amount: t.Amount,
        status: t.Status,
        metadata: parseJson(t.Metadata),
      })),
    }
  }

  @Post('income/withdraw')
  async withdraw(@CurrentUser() user: AuthUser, @Body() b: { payoutDestinationId?: string; reason?: string }) {
    const e = await this.ctx.of(user)
    const destination = b.payoutDestinationId
      ? await this.prisma.payoutDestination.findFirst({ where: { DestinationID: b.payoutDestinationId, EnterpriseID: e.EnterpriseID, IsActive: true } })
      : await this.prisma.payoutDestination.findFirst({ where: { EnterpriseID: e.EnterpriseID, IsDefault: true, IsActive: true } })
    if (!destination) throw new BadRequestException('Add a bank account before withdrawing')
    if (await this.prisma.payoutRequest.count({ where: { EnterpriseID: e.EnterpriseID, Status: 'Pending' } })) {
      throw new BadRequestException('You already have a withdrawal in progress')
    }
    const balance = await enterpriseBalance(this.prisma, e.EnterpriseID)
    if (balance <= 0) throw new BadRequestException('No balance available to withdraw')

    const payout = await this.prisma.$transaction(async (tx) => {
      const entry = await tx.ledgerEntry.create({
        data: {
          EnterpriseID: e.EnterpriseID,
          TransactionType: 'Withdrawal',
          Description: `Withdrawal to ${destination.BankName ?? destination.ProviderCode ?? 'account'} ${(destination.AccountNumber ?? destination.WalletRef ?? '').slice(-4)}`,
          ReferenceType: 'PayoutRequest',
          MoneyFlow: 'out',
          Amount: balance,
          Status: 'Pending',
        },
      })
      const p = await tx.payoutRequest.create({
        data: {
          EnterpriseID: e.EnterpriseID,
          DestinationID: destination.DestinationID,
          LedgerEntryID: entry.EntryID,
          Amount: balance,
          Reason: b.reason?.trim() || null,
          ExpiresAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
        },
      })
      await tx.ledgerEntry.update({ where: { EntryID: entry.EntryID }, data: { ReferenceID: p.PayoutRequestID } })
      return p
    })
    return {
      success: true,
      payoutRequest: { id: payout.PayoutRequestID, status: payout.Status, createdAt: payout.CreatedAt, expiresAt: payout.ExpiresAt },
    }
  }

  @Get('income/ledger/:id')
  async ledgerEntry(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const e = await this.ctx.of(user)
    const t = await this.prisma.ledgerEntry.findFirst({
      where: { EntryID: id, EnterpriseID: e.EnterpriseID },
      include: { payoutRequest: true },
    })
    if (!t) throw new NotFoundException('Transaction not found')
    const p = t.payoutRequest
    return {
      success: true,
      entry: {
        id: t.EntryID,
        createdAt: t.CreatedAt,
        transactionType: t.TransactionType,
        description: t.Description,
        referenceType: t.ReferenceType,
        referenceId: t.ReferenceID,
        moneyFlow: t.MoneyFlow,
        amount: t.Amount,
        status: t.Status,
        metadata: parseJson(t.Metadata),
      },
      payoutRequest: p
        ? { id: p.PayoutRequestID, status: p.Status, amount: p.Amount, currency: p.Currency, expiresAt: p.ExpiresAt, createdAt: p.CreatedAt, reason: p.Reason }
        : null,
      canCancelWithdrawal: p?.Status === 'Pending',
    }
  }

  @Post('income/ledger/:id/cancel-withdrawal')
  async cancelWithdrawal(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const e = await this.ctx.of(user)
    const t = await this.prisma.ledgerEntry.findFirst({
      where: { EntryID: id, EnterpriseID: e.EnterpriseID },
      include: { payoutRequest: true },
    })
    if (!t?.payoutRequest) throw new NotFoundException('Withdrawal not found')
    if (t.payoutRequest.Status !== 'Pending') throw new ForbiddenException('This withdrawal can no longer be cancelled')
    await this.prisma.$transaction([
      this.prisma.payoutRequest.update({ where: { PayoutRequestID: t.payoutRequest.PayoutRequestID }, data: { Status: 'Cancelled' } }),
      this.prisma.ledgerEntry.update({ where: { EntryID: id }, data: { Status: 'Cancelled' } }),
    ])
    return { success: true }
  }
}
