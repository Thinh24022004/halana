import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  UseInterceptors,
} from '@nestjs/common'
import { AnyFilesInterceptor } from '@nestjs/platform-express'
import { PrismaService } from '../prisma.service'
import { Auth, AuthUser, CurrentUser } from '../common/auth'
import { pagination, toInt } from '../common/util'
import { addressProblem, assertEmail, assertPhone, check, fullNameProblem } from '../common/validation'
import { escapeHtml, layout, sendMail } from '../common/mailer'

// ---------------------------------------------------------------------------
// Reviews (customer writes a review for a restaurant)
// ---------------------------------------------------------------------------

/** Same limit as the review form (components/restaurant/ReviewsSection.tsx). */
const REVIEW_MAX_CHARS = 200

@Controller('reviews')
export class ReviewsController {
  constructor(private readonly prisma: PrismaService) {}

  /** multipart/form-data: enterpriseId, rating?, comment?, images[] (images are not stored yet). */
  @Post()
  @Auth('Customer')
  @UseInterceptors(AnyFilesInterceptor({ limits: { files: 5, fileSize: 5 * 1024 * 1024 } }))
  async create(
    @CurrentUser() user: AuthUser,
    @Body() body: { enterpriseId?: string; rating?: string; comment?: string },
  ) {
    const enterpriseId = typeof body.enterpriseId === 'string' ? body.enterpriseId : ''
    const rawRating: unknown = typeof body.rating === 'string' ? body.rating.trim() : body.rating
    // Missing, empty or 0 = "no star rating" (the form sends nothing in that case)
    const hasRating = rawRating !== undefined && rawRating !== null && rawRating !== '' && rawRating !== '0' && rawRating !== 0
    const rating = hasRating ? Number(rawRating) : null
    const comment = typeof body.comment === 'string' ? body.comment.trim() || null : null
    if (!enterpriseId) throw new BadRequestException('enterpriseId is required')
    if (rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) {
      throw new BadRequestException({ message: 'Rating must be a whole number from 1 to 5', field: 'rating' })
    }
    if (comment && comment.length > REVIEW_MAX_CHARS) {
      throw new BadRequestException({ message: `Comment must be at most ${REVIEW_MAX_CHARS} characters`, field: 'comment' })
    }
    if (rating === null && !comment) throw new BadRequestException('Please add a rating or a comment')

    const customer = await this.prisma.customer.findUnique({ where: { AccountID: user.accountId } })
    if (!customer) throw new ForbiddenException('Only customers can write reviews')

    // Only customers who actually ordered from this restaurant may review it
    const ordered = await this.prisma.order.count({
      where: { CustomerID: customer.CustomerID, EnterpriseID: enterpriseId, Status: { notIn: ['Cancelled'] } },
    })
    if (!ordered) throw new ForbiddenException('You can review a restaurant after ordering from it')

    // One review per customer per restaurant: writing again updates it instead of adding another
    // (stops one customer from flooding a restaurant's rating)
    const existing = await this.prisma.review.findFirst({
      where: { CustomerID: customer.CustomerID, EnterpriseID: enterpriseId },
      orderBy: { CreatedAt: 'desc' },
    })
    const r = existing
      ? await this.prisma.review.update({ where: { ReviewID: existing.ReviewID }, data: { Rating: rating, Comment: comment } })
      : await this.prisma.review.create({
          data: { CustomerID: customer.CustomerID, EnterpriseID: enterpriseId, Rating: rating, Comment: comment },
        })
    return {
      success: true,
      updated: !!existing,
      message: existing ? 'Your review for this restaurant was updated' : 'Thank you for your review',
      review: {
        id: r.ReviewID,
        author: customer.FullName || user.username,
        rating: r.Rating ?? 0,
        content: r.Comment ?? '',
        images: [],
        createdAt: r.CreatedAt,
      },
    }
  }
}

// ---------------------------------------------------------------------------
// Favorites
// ---------------------------------------------------------------------------

@Controller('favorites')
@Auth()
export class FavoritesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('restaurants')
  async listRestaurants(@CurrentUser() user: AuthUser, @Query() q: Record<string, string>) {
    const page = toInt(q.page, 1)
    const limit = toInt(q.limit, 12, { max: 100 })
    const where = { AccountID: user.accountId, enterprise: { IsDeleted: false } }
    const [rows, total] = await Promise.all([
      this.prisma.favoriteRestaurant.findMany({
        where,
        include: { enterprise: true },
        orderBy: { CreatedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.favoriteRestaurant.count({ where }),
    ])
    return {
      items: rows.map(({ enterprise: e, CreatedAt }) => ({
        id: e.EnterpriseID,
        name: e.EnterpriseName,
        description: e.Description ?? '',
        address: e.Address,
        phone: e.PhoneNumber,
        avatarUrl: e.AvatarURL ?? '',
        isOpen: e.IsOpen,
        openHours: e.OpenHours,
        closeHours: e.CloseHours,
        createdAt: e.CreatedAt,
        favoritedAt: CreatedAt,
      })),
      pagination: pagination(page, limit, total),
    }
  }

  @Get('restaurants/:id/status')
  async restaurantStatus(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const fav = await this.prisma.favoriteRestaurant.findUnique({
      where: { AccountID_EnterpriseID: { AccountID: user.accountId, EnterpriseID: id } },
    })
    return { isFavorite: !!fav }
  }

  @Post('restaurants/:id')
  async addRestaurant(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    if (!(await this.prisma.enterprise.findUnique({ where: { EnterpriseID: id } }))) {
      throw new NotFoundException('Restaurant not found')
    }
    await this.prisma.favoriteRestaurant.upsert({
      where: { AccountID_EnterpriseID: { AccountID: user.accountId, EnterpriseID: id } },
      create: { AccountID: user.accountId, EnterpriseID: id },
      update: {},
    })
    return { isFavorite: true }
  }

  @Delete('restaurants/:id')
  async removeRestaurant(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.prisma.favoriteRestaurant.deleteMany({ where: { AccountID: user.accountId, EnterpriseID: id } })
    return { isFavorite: false }
  }

  @Get('foods')
  async listFoods(@CurrentUser() user: AuthUser, @Query() q: Record<string, string>) {
    const page = toInt(q.page, 1)
    const limit = toInt(q.limit, 12, { max: 100 })
    const where = { AccountID: user.accountId }
    const [rows, total] = await Promise.all([
      this.prisma.favoriteFood.findMany({
        where,
        include: { food: { include: { enterprise: true, foodCategory: true } } },
        orderBy: { CreatedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.favoriteFood.count({ where }),
    ])
    return {
      items: rows.map(({ food: f, CreatedAt }) => ({
        id: f.FoodID,
        name: f.DishName,
        description: f.Description ?? '',
        price: f.Price,
        imageUrl: f.ImageURL ?? '',
        isAvailable: f.IsAvailable,
        restaurantId: f.EnterpriseID,
        restaurantName: f.enterprise.EnterpriseName,
        categoryId: f.FoodCategoryID,
        categoryName: f.foodCategory.CategoryName,
        createdAt: f.CreatedAt,
        favoritedAt: CreatedAt,
      })),
      pagination: pagination(page, limit, total),
    }
  }

  @Get('foods/:id/status')
  async foodStatus(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const fav = await this.prisma.favoriteFood.findUnique({
      where: { AccountID_FoodID: { AccountID: user.accountId, FoodID: id } },
    })
    return { isFavorite: !!fav }
  }

  @Post('foods/:id')
  async addFood(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    if (!(await this.prisma.food.findUnique({ where: { FoodID: id } }))) throw new NotFoundException('Dish not found')
    await this.prisma.favoriteFood.upsert({
      where: { AccountID_FoodID: { AccountID: user.accountId, FoodID: id } },
      create: { AccountID: user.accountId, FoodID: id },
      update: {},
    })
    return { isFavorite: true }
  }

  @Delete('foods/:id')
  async removeFood(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.prisma.favoriteFood.deleteMany({ where: { AccountID: user.accountId, FoodID: id } })
    return { isFavorite: false }
  }
}

// ---------------------------------------------------------------------------
// Customer profile
// ---------------------------------------------------------------------------

@Controller('customers')
@Auth()
export class CustomersController {
  constructor(private readonly prisma: PrismaService) {}

  private row(c: {
    CustomerID: string; AccountID: string; FullName: string | null; PhoneNumber: string | null
    Address: string | null; Latitude: number | null; Longitude: number | null
  }) {
    return {
      CustomerID: c.CustomerID,
      AccountID: c.AccountID,
      FullName: c.FullName,
      PhoneNumber: c.PhoneNumber,
      Address: c.Address,
      Latitude: c.Latitude,
      Longitude: c.Longitude,
    }
  }

  @Get('me')
  async me(@CurrentUser() user: AuthUser) {
    const c = await this.prisma.customer.findUnique({ where: { AccountID: user.accountId } })
    return {
      customer: c
        ? { phone: c.PhoneNumber, address: c.Address, lat: c.Latitude, lng: c.Longitude, fullName: c.FullName }
        : null,
    }
  }

  @Get('by-account')
  async byAccount(@CurrentUser() user: AuthUser, @Query('accountId') accountId: string) {
    if (accountId !== user.accountId && user.role !== 'Admin') throw new ForbiddenException('Access denied')
    const c = await this.prisma.customer.findUnique({ where: { AccountID: accountId } })
    return { customer: c ? this.row(c) : null }
  }

  @Put('update-profile')
  async update(
    @CurrentUser() user: AuthUser,
    @Body() body: { fullName?: string; email?: string; phone?: string; address?: string; lat?: number; lng?: number },
  ) {
    // Same rules as the profile form (common/validation.ts)
    if (body.fullName !== undefined) check(fullNameProblem(String(body.fullName)), 'fullName')
    const phone = body.phone !== undefined ? assertPhone(body.phone) : undefined
    if (body.address !== undefined) check(addressProblem(String(body.address)), 'address')
    if (body.lat !== undefined && !(Number.isFinite(body.lat) && Math.abs(body.lat) <= 90)) throw new BadRequestException({ message: 'Invalid latitude', field: 'lat' })
    if (body.lng !== undefined && !(Number.isFinite(body.lng) && Math.abs(body.lng) <= 180)) throw new BadRequestException({ message: 'Invalid longitude', field: 'lng' })

    // Email change: must be valid, unused, and the old address is told about it
    const account = await this.prisma.account.findUniqueOrThrow({ where: { AccountID: user.accountId } })
    let newEmail: string | undefined
    if (body.email !== undefined) {
      const email = assertEmail(body.email)
      if (email !== account.Email) {
        const clash = await this.prisma.account.findUnique({ where: { Email: email } })
        if (clash) throw new ConflictException({ message: 'This email is already used by another account', field: 'email' })
        newEmail = email
      }
    }

    const data = {
      ...(body.fullName !== undefined ? { FullName: String(body.fullName).trim().replace(/\s+/g, ' ') } : {}),
      ...(phone !== undefined ? { PhoneNumber: phone } : {}),
      ...(body.address !== undefined ? { Address: String(body.address).trim() } : {}),
      ...(body.lat !== undefined ? { Latitude: body.lat } : {}),
      ...(body.lng !== undefined ? { Longitude: body.lng } : {}),
    }
    const [c] = await this.prisma.$transaction([
      this.prisma.customer.upsert({
        where: { AccountID: user.accountId },
        create: { AccountID: user.accountId, ...data },
        update: data,
      }),
      ...(newEmail ? [this.prisma.account.update({ where: { AccountID: user.accountId }, data: { Email: newEmail } })] : []),
    ])
    if (newEmail) {
      await sendMail({
        to: account.Email,
        subject: 'Your HanalaFood email was changed',
        html: layout('Email address changed', `<p>The email on your account was changed to <b>${escapeHtml(newEmail)}</b>. If this wasn't you, reset your password and contact support.</p>`),
      }).catch(() => undefined)
    }
    return { customer: { ...this.row(c), Email: newEmail ?? account.Email }, emailChanged: !!newEmail }
  }
}
