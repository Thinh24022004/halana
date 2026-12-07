import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common'
import type { Prisma } from '@prisma/client'
import bcrypt from 'bcryptjs'
import { PrismaService } from '../prisma.service'
import { Auth, AuthUser, CurrentUser } from '../common/auth'
import { ORDER_INCLUDE, serializeAdminVoucher } from '../common/mappers'
import { ratingStatsByEnterprise } from '../common/ratings'
import { matchesAll, round2, toInt } from '../common/util'
import { addressProblem, assertEmail, assertPassword, assertPhone, check, shopNameProblem, usernameProblem } from '../common/validation'
import { announceRestaurant, announceVoucher } from '../common/user-settings'
import { config } from '../common/config'

const REVENUE_EXCLUDED = ['Cancelled', 'Refunded']

function rangeStart(range?: string): Date {
  const days = range === '1y' ? 365 : range === '90d' ? 90 : 30
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000)
}

function accountStatusFilter(status?: string): Prisma.AccountWhereInput {
  const s = (status ?? 'all').toLowerCase()
  if (s === 'active') return { Status: 'Active' }
  if (s === 'locked' || s === 'inactive') return { Status: 'Inactive' }
  return {}
}

// ---------------------------------------------------------------------------
// Profile + dashboard
// ---------------------------------------------------------------------------

@Controller('admin')
@Auth('Admin')
export class AdminController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('profile')
  async profile(@CurrentUser() user: AuthUser) {
    const a = await this.prisma.account.findUniqueOrThrow({ where: { AccountID: user.accountId } })
    return { username: a.Username, email: a.Email, avatar: a.Avatar }
  }

  @Get('dashboard/summary')
  async dashboard(@Query('range') range?: string) {
    const since = rangeStart(range)
    const [activeEnterpriseCount, customerCount, categoriesCount, pendingVouchersCount, orders, pending] =
      await Promise.all([
        this.prisma.enterprise.count({ where: { IsDeleted: false, account: { Status: 'Active' } } }),
        this.prisma.customer.count(),
        this.prisma.foodCategory.count(),
        this.prisma.voucher.count({ where: { Status: 'Pending' } }),
        this.prisma.order.findMany({
          where: { OrderDate: { gte: since }, Status: { notIn: REVENUE_EXCLUDED } },
          select: { OrderDate: true, TotalAmount: true },
          orderBy: { OrderDate: 'asc' },
        }),
        this.prisma.voucher.findMany({
          where: { Status: 'Pending' },
          include: { enterprise: true },
          orderBy: { CreatedAt: 'desc' },
          take: 3,
        }),
      ])
    return {
      activeEnterpriseCount,
      customerCount,
      categoriesCount,
      pendingVouchersCount,
      revenueInRange: round2(orders.reduce((s, o) => s + o.TotalAmount, 0)),
      ordersCount: orders.length,
      revenueOrders: orders.map((o) => ({ orderDate: o.OrderDate, totalAmount: o.TotalAmount })),
      pendingVouchersTop: pending.map(serializeAdminVoucher),
    }
  }
}

// ---------------------------------------------------------------------------
// Customers
// ---------------------------------------------------------------------------

@Controller('admin/customers')
@Auth('Admin')
export class AdminCustomersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@Query() q: Record<string, string>) {
    const rows = await this.prisma.customer.findMany({
      where: { account: { Role: 'Customer', ...accountStatusFilter(q.status) } },
      include: { account: true },
      orderBy: { CreatedAt: 'desc' },
    })
    const items = rows
      .filter((c) => matchesAll(q.search, c.FullName, c.PhoneNumber, c.account.Email, c.account.Username))
      .map((c) => ({
        CustomerID: c.CustomerID,
        FullName: c.FullName ?? c.account.Username,
        PhoneNumber: c.PhoneNumber ?? '',
        Address: c.Address ?? '',
        account: {
          AccountID: c.AccountID,
          Email: c.account.Email,
          Status: c.account.Status,
          CreatedAt: c.account.CreatedAt,
        },
      }))
    return { items, nextCursor: null }
  }

  private async setStatus(customerId: string, status: 'Active' | 'Inactive') {
    const c = await this.prisma.customer.findUnique({ where: { CustomerID: customerId } })
    if (!c) throw new NotFoundException('Customer not found')
    await this.prisma.account.update({ where: { AccountID: c.AccountID }, data: { Status: status } })
    if (status === 'Inactive') {
      // Sign the user out everywhere
      await this.prisma.refreshToken.updateMany({
        where: { AccountID: c.AccountID, RevokedAt: null },
        data: { RevokedAt: new Date() },
      })
    }
    return { success: true }
  }

  @Post(':id/lock')
  lock(@Param('id') id: string) {
    return this.setStatus(id, 'Inactive')
  }

  @Post(':id/unlock')
  unlock(@Param('id') id: string) {
    return this.setStatus(id, 'Active')
  }
}

// ---------------------------------------------------------------------------
// Enterprises (restaurants)
// ---------------------------------------------------------------------------

@Controller('admin/enterprises')
@Auth('Admin')
export class AdminEnterprisesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@Query() q: Record<string, string>) {
    const rows = await this.prisma.enterprise.findMany({
      where: { IsDeleted: false, account: accountStatusFilter(q.status) },
      include: { account: true },
      orderBy: { CreatedAt: 'desc' },
    })
    const pendingInvites = new Set(
      (await this.prisma.enterpriseInvitation.findMany({ where: { Status: 'Pending', ExpiresAt: { gt: new Date() } }, select: { AccountID: true } }))
        .map((i) => i.AccountID),
    )
    return {
      items: rows
        .filter((e) => matchesAll(q.search, e.EnterpriseName, e.Address, e.PhoneNumber, e.account.Email))
        .map((e) => ({
          EnterpriseID: e.EnterpriseID,
          EnterpriseName: e.EnterpriseName,
          PhoneNumber: e.PhoneNumber,
          Address: e.Address,
          OpenHours: e.OpenHours,
          CloseHours: e.CloseHours,
          CreatedAt: e.CreatedAt,
          hasPendingInvitation: pendingInvites.has(e.AccountID),
          account: { AccountID: e.AccountID, Email: e.account.Email, Status: e.account.Status },
        })),
    }
  }

  @Get(':id')
  async detail(@Param('id') id: string) {
    const e = await this.prisma.enterprise.findFirst({
      where: { EnterpriseID: id, IsDeleted: false },
      include: { account: true, foods: { include: { foodCategory: true }, orderBy: { CreatedAt: 'asc' } } },
    })
    if (!e) throw new NotFoundException('Enterprise not found')

    const [orders, stats] = await Promise.all([
      this.prisma.order.findMany({ where: { EnterpriseID: id }, select: { Status: true, TotalAmount: true } }),
      ratingStatsByEnterprise(this.prisma, [id]),
    ])
    const counted = orders.filter((o) => !REVENUE_EXCLUDED.includes(o.Status))
    const cancelled = orders.filter((o) => o.Status === 'Cancelled').length
    const categoryCounts = new Map<string, number>()
    for (const f of e.foods) categoryCounts.set(f.foodCategory.CategoryName, (categoryCounts.get(f.foodCategory.CategoryName) ?? 0) + 1)
    const primaryCategoryName = [...categoryCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
    const rating = stats.get(id)

    return {
      enterprise: {
        EnterpriseID: e.EnterpriseID,
        EnterpriseName: e.EnterpriseName,
        PhoneNumber: e.PhoneNumber,
        Address: e.Address,
        OpenHours: e.OpenHours,
        CloseHours: e.CloseHours,
        Description: e.Description,
        Latitude: e.Latitude,
        Longitude: e.Longitude,
        CreatedAt: e.CreatedAt,
        account: {
          AccountID: e.AccountID,
          Email: e.account.Email,
          Username: e.account.Username,
          Status: e.account.Status,
          CreatedAt: e.account.CreatedAt,
        },
      },
      business: { bankAccountMasked: '—', payoutMethod: 'Bank transfer' },
      stats: {
        totalProducts: e.foods.length,
        totalRevenue: round2(counted.reduce((s, o) => s + o.TotalAmount, 0)),
        totalOrders: orders.length,
        totalReturns: 0,
        cancellationRatePercent: orders.length ? Math.round((cancelled / orders.length) * 1000) / 10 : 0,
        satisfactionRatingAvg: rating ? round2(rating.avg) : null,
        reviewCount: rating?.count ?? 0,
      },
      linkedProducts: e.foods.map((f) => ({
        FoodID: f.FoodID,
        DishName: f.DishName,
        Price: f.Price,
        IsAvailable: f.IsAvailable,
        ImageURL: f.ImageURL,
        CategoryName: f.foodCategory.CategoryName,
      })),
      primaryCategoryName,
      hasPendingInvitation: false,
    }
  }

  @Post()
  async create(
    @Body()
    b: {
      username?: string; email?: string; password?: string; enterpriseName?: string; phoneNumber?: string
      address?: string; latitude?: number; longitude?: number; openHours?: string; closeHours?: string; description?: string
    },
  ) {
    const username = (b.username ?? '').trim()
    const email = (b.email ?? '').trim().toLowerCase()
    if (!username || !email || !b.password || !b.enterpriseName?.trim() || !b.phoneNumber || !b.address) {
      throw new BadRequestException('username, email, password, enterpriseName, phoneNumber and address are required')
    }
    check(usernameProblem(username), 'username')
    assertPassword(b.password)
    assertEmail(email)
    check(shopNameProblem(b.enterpriseName), 'enterpriseName')
    const phone = assertPhone(b.phoneNumber, 'phoneNumber')
    check(addressProblem(b.address), 'address')
    if (await this.prisma.account.findFirst({ where: { OR: [{ Username: username }, { Email: email }] } })) {
      throw new ConflictException('Username or email is already in use')
    }
    const account = await this.prisma.account.create({
      data: {
        Username: username,
        Email: email,
        PasswordHash: await bcrypt.hash(b.password, 10),
        Role: 'Enterprise',
        enterprise: {
          create: {
            EnterpriseName: b.enterpriseName.trim(),
            PhoneNumber: phone,
            Address: b.address.trim(),
            Description: b.description ?? null,
            OpenHours: b.openHours || '08:00',
            CloseHours: b.closeHours || '22:00',
            Latitude: Number.isFinite(b.latitude) ? b.latitude : null,
            Longitude: Number.isFinite(b.longitude) ? b.longitude : null,
          },
        },
      },
      include: { enterprise: true },
    })
    if (account.enterprise) announceRestaurant(this.prisma, account.enterprise, config.appUrl)
    return { success: true, enterprise: account.enterprise as unknown as Record<string, unknown> }
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() b: { enterpriseName?: string; phoneNumber?: string; address?: string; contactEmail?: string; accountStatus?: string },
  ) {
    const e = await this.prisma.enterprise.findFirst({ where: { EnterpriseID: id, IsDeleted: false } })
    if (!e) throw new NotFoundException('Enterprise not found')
    // Same rules as the profile forms (common/validation.ts)
    const email = b.contactEmail ? assertEmail(b.contactEmail, 'contactEmail') : undefined
    if (b.enterpriseName !== undefined) check(shopNameProblem(b.enterpriseName), 'enterpriseName')
    const phone = b.phoneNumber ? assertPhone(b.phoneNumber, 'phoneNumber') : undefined
    if (b.address !== undefined) check(addressProblem(b.address), 'address')
    if (email) {
      const clash = await this.prisma.account.findUnique({ where: { Email: email } })
      if (clash && clash.AccountID !== e.AccountID) throw new ConflictException({ message: 'Email is already in use', field: 'contactEmail' })
    }
    await this.prisma.$transaction([
      this.prisma.enterprise.update({
        where: { EnterpriseID: id },
        data: {
          ...(b.enterpriseName?.trim() ? { EnterpriseName: b.enterpriseName.trim() } : {}),
          ...(phone ? { PhoneNumber: phone } : {}),
          ...(b.address ? { Address: b.address.trim() } : {}),
        },
      }),
      this.prisma.account.update({
        where: { AccountID: e.AccountID },
        data: {
          ...(email ? { Email: email } : {}),
          ...(b.accountStatus === 'Active' || b.accountStatus === 'Inactive' ? { Status: b.accountStatus } : {}),
        },
      }),
    ])
    return { success: true }
  }

  private async setStatus(accountId: string, status: 'Active' | 'Inactive') {
    const e = await this.prisma.enterprise.findUnique({ where: { AccountID: accountId } })
    if (!e) throw new NotFoundException('Enterprise account not found')
    await this.prisma.account.update({ where: { AccountID: accountId }, data: { Status: status } })
    if (status === 'Inactive') {
      await this.prisma.refreshToken.updateMany({
        where: { AccountID: accountId, RevokedAt: null },
        data: { RevokedAt: new Date() },
      })
    }
    return { success: true }
  }

  @Post(':accountId/lock')
  lock(@Param('accountId') accountId: string) {
    return this.setStatus(accountId, 'Inactive')
  }

  @Post(':accountId/unlock')
  unlock(@Param('accountId') accountId: string) {
    return this.setStatus(accountId, 'Active')
  }

  /** Soft delete: hidden everywhere, account locked; order history is kept. */
  @Delete(':id')
  async remove(@Param('id') id: string) {
    const e = await this.prisma.enterprise.findUnique({ where: { EnterpriseID: id } })
    if (!e) throw new NotFoundException('Enterprise not found')
    await this.prisma.$transaction([
      this.prisma.enterprise.update({ where: { EnterpriseID: id }, data: { IsDeleted: true, IsOpen: false } }),
      this.prisma.account.update({ where: { AccountID: e.AccountID }, data: { Status: 'Inactive' } }),
    ])
    return { success: true }
  }
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

@Controller('admin/orders')
@Auth('Admin')
export class AdminOrdersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@Query() q: Record<string, string>) {
    const limit = toInt(q.limit, 50, { max: 200 })
    const where: Prisma.OrderWhereInput = {
      ...(q.status && q.status !== 'all' ? { Status: q.status } : {}),
      ...(q.enterpriseId ? { EnterpriseID: q.enterpriseId } : {}),
      ...(q.orderId ? { OrderID: { contains: q.orderId } } : {}),
      ...(q.paymentMethod && q.paymentMethod !== 'all' ? { payments: { some: { PaymentMethod: q.paymentMethod } } } : {}),
      ...(q.paymentStatus && q.paymentStatus !== 'all' ? { payments: { some: { PaymentStatus: q.paymentStatus } } } : {}),
      ...(q.fromDate || q.toDate
        ? {
            OrderDate: {
              ...(q.fromDate ? { gte: new Date(q.fromDate) } : {}),
              ...(q.toDate ? { lte: new Date(`${q.toDate}T23:59:59.999`) } : {}),
            },
          }
        : {}),
    }
    const rows = await this.prisma.order.findMany({
      where,
      include: { enterprise: true, payments: { orderBy: { CreatedAt: 'desc' } }, customer: { include: { account: true } } },
      orderBy: { OrderDate: 'desc' },
      // Cursor = last OrderID of the previous page
      ...(q.cursor ? { cursor: { OrderID: q.cursor }, skip: 1 } : {}),
      take: limit + 1,
    })
    const filtered = rows.filter((o) =>
      matchesAll(q.buyerSearch, o.customer.FullName, o.customer.PhoneNumber, o.customer.account.Email, o.enterprise.EnterpriseName),
    )
    const page = filtered.slice(0, limit)
    return {
      items: page.map((o) => ({
        OrderID: o.OrderID,
        TotalAmount: o.TotalAmount,
        Status: o.Status,
        OrderDate: o.OrderDate,
        sellers: [o.enterprise.EnterpriseName],
        payments: o.payments.map((p) => ({
          PaymentMethod: p.PaymentMethod,
          PaymentDate: p.PaymentDate,
          PaymentStatus: p.PaymentStatus,
        })),
        customer: {
          FullName: o.customer.FullName ?? o.customer.account.Username,
          PhoneNumber: o.customer.PhoneNumber ?? o.RecipientPhone,
          account: { Email: o.customer.account.Email, Username: o.customer.account.Username },
        },
      })),
      nextCursor: rows.length > limit ? page[page.length - 1]?.OrderID ?? null : null,
    }
  }

  @Get(':id')
  async detail(@Param('id') id: string) {
    const o = await this.prisma.order.findUnique({ where: { OrderID: id }, include: ORDER_INCLUDE })
    if (!o) throw new NotFoundException('Order not found')
    return {
      OrderID: o.OrderID,
      TotalAmount: o.TotalAmount,
      CommissionAmount: o.CommissionAmount,
      TransactionFeeAmount: o.TransactionFeeAmount,
      Status: o.Status,
      OrderDate: o.OrderDate,
      CustomerID: o.CustomerID,
      DeliveryAddress: o.DeliveryAddress,
      DeliveryNote: o.DeliveryNote,
      EstimatedDeliveryTime: o.enterprise.DeliveryTime,
      DeliveredAt: o.DeliveredAt,
      Metadata: { checkout: { subtotal: o.Subtotal, deliveryFee: o.DeliveryFee, voucherDiscount: o.VoucherDiscount } },
      payments: o.payments.map((p) => ({
        PaymentMethod: p.PaymentMethod,
        PaymentDate: p.PaymentDate,
        PaymentStatus: p.PaymentStatus,
        TransactionID: p.TransactionID,
      })),
      voucher: o.voucher
        ? {
            VoucherID: o.voucher.VoucherID,
            Code: o.voucher.Code,
            DiscountPercent: o.voucher.DiscountPercent,
            DiscountAmount: o.voucher.DiscountAmount,
            EnterpriseID: o.voucher.EnterpriseID,
            CreatedBy: o.voucher.CreatedBy,
          }
        : null,
      customer: { FullName: o.RecipientName ?? o.customer.FullName ?? '', PhoneNumber: o.RecipientPhone },
      orderDetails: o.orderDetails.map((d) => ({
        FoodID: d.FoodID,
        Quantity: d.Quantity,
        SubTotal: d.SubTotal,
        AppliedCommissionPercent: d.AppliedCommissionPercent,
        CommissionLineAmount: d.CommissionLineAmount,
        food: {
          DishName: d.food.DishName,
          Price: d.UnitPrice,
          enterprise: {
            EnterpriseID: o.enterprise.EnterpriseID,
            EnterpriseName: o.enterprise.EnterpriseName,
            Address: o.enterprise.Address,
            PhoneNumber: o.enterprise.PhoneNumber,
          },
        },
      })),
    }
  }

  @Delete(':id')
  async remove(@Param('id') id: string) {
    const o = await this.prisma.order.findUnique({ where: { OrderID: id } })
    if (!o) throw new NotFoundException('Order not found')
    await this.prisma.order.delete({ where: { OrderID: id } })
    return { success: true }
  }
}

// ---------------------------------------------------------------------------
// Vouchers
// ---------------------------------------------------------------------------

@Controller('admin/vouchers')
@Auth('Admin')
export class AdminVouchersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@Query() q: Record<string, string>) {
    const page = toInt(q.page, 1)
    const limit = toInt(q.limit, 10, { max: 100 })
    const rows = await this.prisma.voucher.findMany({ include: { enterprise: true }, orderBy: { CreatedAt: 'desc' } })
    const status = (q.status ?? 'all').toLowerCase()
    const all = rows
      .map(serializeAdminVoucher)
      .filter((v) => status === 'all' || v.status.toLowerCase() === status)
      .filter((v) => matchesAll(q.q, v.code, v.enterpriseName))
    return { items: all.slice((page - 1) * limit, page * limit), total: all.length, page, limit }
  }

  @Get(':id')
  async detail(@Param('id') id: string) {
    const v = await this.prisma.voucher.findUnique({ where: { VoucherID: id }, include: { enterprise: true } })
    if (!v) throw new NotFoundException('Voucher not found')
    return { voucher: serializeAdminVoucher(v) }
  }

  private validate(b: { Code?: string; ExpiryDate?: string; DiscountPercent?: number | null; DiscountAmount?: number | null }, partial = false) {
    if (!partial && !b.Code?.trim()) throw new BadRequestException('Code is required')
    const pct = b.DiscountPercent ?? null
    const amt = b.DiscountAmount ?? null
    if (!partial && pct == null && amt == null) throw new BadRequestException('Set a discount percent or amount')
    if (pct != null && (pct <= 0 || pct > 100)) throw new BadRequestException('Discount percent must be between 1 and 100')
    if (amt != null && amt <= 0) throw new BadRequestException('Discount amount must be positive')
    if (b.ExpiryDate && Number.isNaN(new Date(b.ExpiryDate).getTime())) throw new BadRequestException('Invalid expiry date')
  }

  @Post()
  async create(@Body() b: { Code?: string; ExpiryDate?: string; DiscountPercent?: number | null; DiscountAmount?: number | null; MinOrderValue?: number | null; MaxUsage?: number | null }) {
    this.validate(b)
    const code = b.Code!.trim().toUpperCase()
    if (await this.prisma.voucher.findUnique({ where: { Code: code } })) throw new ConflictException('Voucher code already exists')
    const v = await this.prisma.voucher.create({
      data: {
        Code: code,
        ExpiryDate: b.ExpiryDate ? new Date(b.ExpiryDate) : null,
        DiscountPercent: b.DiscountPercent ?? null,
        DiscountAmount: b.DiscountPercent != null ? null : b.DiscountAmount ?? null,
        MinOrderValue: b.MinOrderValue ?? null,
        MaxUsage: b.MaxUsage ?? null,
        Status: 'Approved', // created by the platform itself
        CreatedBy: 'Admin',
      },
      include: { enterprise: true },
    })
    announceVoucher(this.prisma, v, v.enterprise?.EnterpriseName)
    return { success: true, voucher: serializeAdminVoucher(v) }
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() b: { Code?: string; ExpiryDate?: string; DiscountPercent?: number | null; DiscountAmount?: number | null; MinOrderValue?: number | null; MaxUsage?: number | null }) {
    if (!(await this.prisma.voucher.findUnique({ where: { VoucherID: id } }))) throw new NotFoundException('Voucher not found')
    this.validate(b, true)
    const v = await this.prisma.voucher.update({
      where: { VoucherID: id },
      data: {
        ...(b.Code?.trim() ? { Code: b.Code.trim().toUpperCase() } : {}),
        ...(b.ExpiryDate !== undefined ? { ExpiryDate: b.ExpiryDate ? new Date(b.ExpiryDate) : null } : {}),
        ...(b.DiscountPercent !== undefined ? { DiscountPercent: b.DiscountPercent } : {}),
        ...(b.DiscountAmount !== undefined ? { DiscountAmount: b.DiscountAmount } : {}),
        ...(b.MinOrderValue !== undefined ? { MinOrderValue: b.MinOrderValue } : {}),
        ...(b.MaxUsage !== undefined ? { MaxUsage: b.MaxUsage } : {}),
      },
      include: { enterprise: true },
    })
    return { success: true, voucher: serializeAdminVoucher(v) }
  }

  private async setStatus(id: string, status: 'Approved' | 'Rejected') {
    const v = await this.prisma.voucher.findUnique({ where: { VoucherID: id } })
    if (!v) throw new NotFoundException('Voucher not found')
    if (v.Status !== 'Pending') throw new BadRequestException(`Voucher is already ${v.Status.toLowerCase()}`)
    const updated = await this.prisma.voucher.update({ where: { VoucherID: id }, data: { Status: status }, include: { enterprise: true } })
    if (status === 'Approved') announceVoucher(this.prisma, updated, updated.enterprise?.EnterpriseName)
    return { success: true }
  }

  @Patch(':id/approve')
  approve(@Param('id') id: string) {
    return this.setStatus(id, 'Approved')
  }

  @Patch(':id/reject')
  reject(@Param('id') id: string) {
    return this.setStatus(id, 'Rejected')
  }
}

// ---------------------------------------------------------------------------
// Reviews moderation
// ---------------------------------------------------------------------------

@Controller('admin/reviews')
@Auth('Admin')
export class AdminReviewsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@Query() q: Record<string, string>) {
    const status = (q.status ?? 'all').toLowerCase()
    const rows = await this.prisma.review.findMany({
      where: {
        ...(q.enterpriseId ? { EnterpriseID: q.enterpriseId } : {}),
        ...(status === 'active' ? { IsHidden: false } : status === 'hidden' ? { IsHidden: true } : {}),
        ...(q.startDate || q.endDate
          ? {
              CreatedAt: {
                ...(q.startDate ? { gte: new Date(q.startDate) } : {}),
                ...(q.endDate ? { lte: new Date(`${q.endDate}T23:59:59.999`) } : {}),
              },
            }
          : {}),
      },
      include: { customer: { include: { account: true } }, enterprise: true },
      orderBy: { CreatedAt: 'desc' },
    })
    const reviews = rows
      .filter((r) =>
        matchesAll(q.q, r.customer.FullName, r.customer.account.Email, r.Comment, r.enterprise.EnterpriseName),
      )
      .map((r) => ({
        id: r.ReviewID,
        customerName: r.customer.FullName ?? r.customer.account.Username,
        customerEmail: r.customer.account.Email,
        enterpriseId: r.EnterpriseID,
        enterpriseName: r.enterprise.EnterpriseName,
        rating: r.Rating ?? 0,
        comment: r.Comment ?? '',
        images: JSON.parse(r.Images || '[]'),
        createdAt: r.CreatedAt,
        updatedAt: r.UpdatedAt,
        isHidden: r.IsHidden,
      }))
    return { reviews, total: reviews.length }
  }

  @Patch(':id')
  async setHidden(@Param('id') id: string, @Body() b: { isHidden?: boolean }) {
    if (typeof b.isHidden !== 'boolean') throw new BadRequestException('isHidden must be true or false')
    const r = await this.prisma.review.findUnique({ where: { ReviewID: id } })
    if (!r) throw new NotFoundException('Review not found')
    await this.prisma.review.update({ where: { ReviewID: id }, data: { IsHidden: b.isHidden } })
    return { success: true, review: { id, isHidden: b.isHidden } }
  }
}
