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
import { PrismaService } from '../prisma.service'
import { Auth } from '../common/auth'
import { serializeFood, serializeRestaurant } from '../common/mappers'
import { ratingStatsByEnterprise } from '../common/ratings'
import { isTruthyParam, matchesAll, pagination, toInt } from '../common/util'
import { globalCommissionPercent } from '../common/fees'
import { parseSettings, privateName } from '../common/user-settings'

const ACTIVE_ENTERPRISE: Prisma.EnterpriseWhereInput = { IsDeleted: false, account: { Status: 'Active' } }

// ---------------------------------------------------------------------------
// Restaurants
// ---------------------------------------------------------------------------

@Controller('restaurants')
export class RestaurantsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@Query() q: Record<string, string>) {
    const page = toInt(q.page, 1)
    const limit = toInt(q.limit, 10, { max: 100 })
    const search = q.search || q.q
    const isOpen = isTruthyParam(q.isOpen)
    const minRating = q.minRating ? Number(q.minRating) : undefined

    const rows = await this.prisma.enterprise.findMany({
      where: {
        ...ACTIVE_ENTERPRISE,
        ...(isOpen === true ? { IsOpen: true } : {}),
        ...(q.category
          ? { foods: { some: { foodCategory: { CategoryName: q.category } } } }
          : {}),
      },
      include: { account: true },
      orderBy: { CreatedAt: 'asc' },
    })
    const stats = await ratingStatsByEnterprise(this.prisma)
    const filtered = rows
      .filter((e) => matchesAll(search, e.EnterpriseName, e.Description, e.Address))
      .map((e) => serializeRestaurant(e, stats.get(e.EnterpriseID)))
      .filter((r) => minRating === undefined || r.rating >= minRating)
      // Best rated first, then most reviewed
      .sort((a, b) => b.rating - a.rating || b.totalReviews - a.totalReviews)

    return {
      restaurants: filtered.slice((page - 1) * limit, page * limit),
      pagination: pagination(page, limit, filtered.length),
    }
  }

  @Get(':id')
  async detail(@Param('id') id: string) {
    const e = await this.prisma.enterprise.findFirst({
      // Same visibility as the public list: deleted or locked restaurants are not public
      where: { EnterpriseID: id, ...ACTIVE_ENTERPRISE },
      include: { account: true },
    })
    if (!e) throw new NotFoundException('Restaurant not found')
    const stats = await ratingStatsByEnterprise(this.prisma, [id])
    return serializeRestaurant(e, stats.get(id))
  }

  @Get(':id/reviews')
  async reviews(@Param('id') id: string, @Query() q: Record<string, string>) {
    const page = toInt(q.page, 1)
    const limit = toInt(q.limit, 50, { max: 100 })
    const where: Prisma.ReviewWhereInput = { EnterpriseID: id, IsHidden: false }
    const [rows, total, agg] = await Promise.all([
      this.prisma.review.findMany({
        where,
        include: { customer: { include: { account: true } } },
        orderBy: { CreatedAt: q.sort === 'oldest' ? 'asc' : 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.review.count({ where }),
      this.prisma.review.aggregate({ where: { ...where, Rating: { not: null } }, _avg: { Rating: true } }),
    ])
    return {
      reviews: rows.map((r) => ({
        id: r.ReviewID,
        // Settings → Privacy: "private" profiles show initials only
        author:
          parseSettings(r.customer.account.Settings).profileVisibility === 'private'
            ? privateName(r.customer.FullName || r.customer.account.Username)
            : r.customer.FullName || r.customer.account.Username,
        authorAvatar: parseSettings(r.customer.account.Settings).profileVisibility === 'private' ? null : r.customer.account.Avatar,
        rating: r.Rating ?? 0,
        content: r.Comment ?? '',
        images: JSON.parse(r.Images || '[]'),
        createdAt: r.CreatedAt,
        updatedAt: r.UpdatedAt,
      })),
      pagination: pagination(page, limit, total),
      averageRating: Math.round((agg._avg.Rating ?? 0) * 10) / 10,
      totalReviews: total,
    }
  }

  /** Current platform commission % (global rule; category rules may override per dish). */
  @Get(':id/commission')
  async commission() {
    return { success: true, commissionFee: await globalCommissionPercent(this.prisma) }
  }
}

// ---------------------------------------------------------------------------
// Foods
// ---------------------------------------------------------------------------

const FOOD_INCLUDE = { foodCategory: true, enterprise: true } as const

@Controller('foods')
export class FoodsController {
  constructor(private readonly prisma: PrismaService) {}

  private async findFoods(q: Record<string, string>) {
    const available = isTruthyParam(q.isAvailable)
    return this.prisma.food.findMany({
      where: {
        enterprise: ACTIVE_ENTERPRISE,
        ...(q.restaurantId ? { EnterpriseID: q.restaurantId } : {}),
        ...(q.category ? { foodCategory: { CategoryName: q.category } } : {}),
        ...(available !== undefined ? { IsAvailable: available } : {}),
      },
      include: FOOD_INCLUDE,
      orderBy: { CreatedAt: 'asc' },
    })
  }

  private async respond(rows: Awaited<ReturnType<FoodsController['findFoods']>>, q: Record<string, string>) {
    const page = toInt(q.page, 1)
    const limit = toInt(q.limit, 20, { max: 100 })
    const filtered = rows.filter((f) => matchesAll(q.search, f.DishName, f.Description, f.foodCategory.CategoryName))
    const stats = await ratingStatsByEnterprise(this.prisma)
    return {
      foods: filtered.slice((page - 1) * limit, page * limit).map((f) => serializeFood(f, stats.get(f.EnterpriseID))),
      pagination: pagination(page, limit, filtered.length),
    }
  }

  @Get()
  async list(@Query() q: Record<string, string>) {
    return this.respond(await this.findFoods(q), q)
  }

  /** Ordered by how many units have been sold (non-cancelled orders). */
  @Get('popular')
  async popular(@Query() q: Record<string, string>) {
    const rows = await this.findFoods(q)
    const sold = await this.prisma.orderDetail.groupBy({
      by: ['FoodID'],
      where: { order: { Status: { notIn: ['Cancelled', 'Refunded'] } } },
      _sum: { Quantity: true },
    })
    const soldMap = new Map(sold.map((s) => [s.FoodID, s._sum.Quantity ?? 0]))
    rows.sort((a, b) => (soldMap.get(b.FoodID) ?? 0) - (soldMap.get(a.FoodID) ?? 0))
    return this.respond(rows, q)
  }

  @Get('search')
  async search(@Query() q: Record<string, string>) {
    const query = (q.q ?? '').trim()
    const limit = toInt(q.limit, 20, { max: 100 })
    if (!query) return { foods: [], total: 0, query, cached: false }
    const rows = await this.findFoods({})
    const matched = rows.filter((f) =>
      matchesAll(query, f.DishName, f.Description, f.foodCategory.CategoryName, f.enterprise.EnterpriseName),
    )
    const stats = await ratingStatsByEnterprise(this.prisma)
    return {
      foods: matched.slice(0, limit).map((f) => serializeFood(f, stats.get(f.EnterpriseID))),
      total: matched.length,
      query,
      cached: false,
    }
  }

  @Post('by-ids')
  async byIds(@Body() body: { ids?: string[] }) {
    const ids = Array.isArray(body?.ids) ? body.ids.filter((x) => typeof x === 'string').slice(0, 200) : []
    if (!ids.length) return { foods: [] }
    const rows = await this.prisma.food.findMany({ where: { FoodID: { in: ids } }, include: FOOD_INCLUDE })
    return {
      foods: rows.map((f) => ({
        id: f.FoodID,
        name: f.DishName,
        price: f.Price,
        imageUrl: f.ImageURL ?? '',
        restaurantId: f.EnterpriseID,
        category: f.foodCategory.CategoryName,
        description: f.Description ?? '',
        restaurantName: f.enterprise.EnterpriseName,
        isAvailable: f.IsAvailable,
      })),
    }
  }
}

// ---------------------------------------------------------------------------
// Categories (public list + admin CRUD)
// ---------------------------------------------------------------------------

@Controller('categories')
export class CategoriesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list() {
    const rows = await this.prisma.foodCategory.findMany({
      include: { _count: { select: { foods: true } } },
      orderBy: { CategoryName: 'asc' },
    })
    const categories = rows.map((c) => ({
      id: c.CategoryID,
      name: c.CategoryName,
      description: c.Description ?? '',
      foodCount: c._count.foods,
      createdAt: c.CreatedAt,
      // PascalCase aliases used by finance/commission screens
      CategoryID: c.CategoryID,
      CategoryName: c.CategoryName,
    }))
    return { categories, total: categories.length }
  }

  @Post()
  @Auth('Admin')
  async create(@Body() body: { categoryName?: string; name?: string; description?: string }) {
    const name = (body.categoryName ?? body.name ?? '').trim()
    if (!name) throw new BadRequestException('Category name is required')
    if (await this.prisma.foodCategory.findUnique({ where: { CategoryName: name } })) {
      throw new ConflictException('A category with this name already exists')
    }
    const c = await this.prisma.foodCategory.create({
      data: { CategoryName: name, Description: body.description?.trim() || null },
    })
    return { success: true, category: { id: c.CategoryID, name: c.CategoryName, description: c.Description } }
  }

  @Patch(':id')
  @Auth('Admin')
  async update(@Param('id') id: string, @Body() body: { name?: string; categoryName?: string; description?: string }) {
    const existing = await this.prisma.foodCategory.findUnique({ where: { CategoryID: id } })
    if (!existing) throw new NotFoundException('Category not found')
    const name = (body.name ?? body.categoryName ?? existing.CategoryName).trim()
    if (!name) throw new BadRequestException('Category name is required')
    const clash = await this.prisma.foodCategory.findUnique({ where: { CategoryName: name } })
    if (clash && clash.CategoryID !== id) throw new ConflictException('A category with this name already exists')
    const c = await this.prisma.foodCategory.update({
      where: { CategoryID: id },
      data: { CategoryName: name, Description: body.description?.trim() ?? existing.Description },
    })
    return { success: true, category: { id: c.CategoryID, name: c.CategoryName, description: c.Description } }
  }

  @Delete(':id')
  @Auth('Admin')
  async remove(@Param('id') id: string) {
    const c = await this.prisma.foodCategory.findUnique({
      where: { CategoryID: id },
      include: { _count: { select: { foods: true } } },
    })
    if (!c) throw new NotFoundException('Category not found')
    if (c._count.foods > 0) {
      throw new ConflictException(`Cannot delete "${c.CategoryName}": ${c._count.foods} dishes still use it`)
    }
    await this.prisma.foodCategory.delete({ where: { CategoryID: id } })
    return { success: true }
  }
}

// ---------------------------------------------------------------------------
// Vouchers (public: list valid platform vouchers / validate a code)
// ---------------------------------------------------------------------------

@Controller('vouchers')
export class VouchersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@Query('code') code?: string) {
    const now = new Date()
    const valid: Prisma.VoucherWhereInput = {
      Status: 'Approved',
      OR: [{ ExpiryDate: null }, { ExpiryDate: { gt: now } }],
    }
    const toDto = (v: { Code: string; DiscountAmount: number | null; DiscountPercent: number | null; MinOrderValue: number | null; EnterpriseID: string | null }) => ({
      Code: v.Code,
      DiscountAmount: v.DiscountAmount ?? undefined,
      DiscountPercent: v.DiscountPercent ?? undefined,
      MinOrderValue: v.MinOrderValue ?? undefined,
      EnterpriseID: v.EnterpriseID,
    })

    if (code) {
      const v = await this.prisma.voucher.findFirst({ where: { ...valid, Code: code.trim().toUpperCase() } })
      if (!v || (v.MaxUsage != null && v.UsedCount >= v.MaxUsage)) {
        return { success: false, error: 'Voucher is invalid or expired' }
      }
      return { success: true, voucher: toDto(v) }
    }
    const rows = await this.prisma.voucher.findMany({ where: valid, orderBy: { CreatedAt: 'desc' } })
    return {
      success: true,
      vouchers: rows.filter((v) => v.MaxUsage == null || v.UsedCount < v.MaxUsage).map(toDto),
    }
  }
}
