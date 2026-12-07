import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common'
import type { Request, Response } from 'express'
import { PrismaService } from '../prisma.service'
import { resolveCartOwner } from '../common/cart-owner'
import { Auth, AuthUser, CurrentUser } from '../common/auth'

const MAX_QTY = 99

@Controller('cart')
export class CartController {
  constructor(private readonly prisma: PrismaService) {}

  private async snapshot(ownerKey: string) {
    const items = await this.prisma.cartItem.findMany({ where: { OwnerKey: ownerKey }, orderBy: { CreatedAt: 'asc' } })
    return {
      cartId: items.length ? ownerKey : null,
      items: items.map((i) => ({
        foodId: i.FoodID,
        quantity: i.Quantity,
        priceSnapshot: i.PriceSnapshot,
        note: i.Note ?? undefined,
      })),
    }
  }

  @Get()
  async get(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { ownerKey } = await resolveCartOwner(req, res, this.prisma)
    return this.snapshot(ownerKey)
  }

  @Post('items')
  async add(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() body: { foodId?: string; quantity?: number; note?: string },
  ) {
    const quantity = Math.floor(Number(body.quantity ?? 1))
    if (!body.foodId) throw new BadRequestException('foodId is required')
    if (!Number.isFinite(quantity) || quantity < 1) throw new BadRequestException('quantity must be at least 1')

    const food = await this.prisma.food.findUnique({ where: { FoodID: body.foodId } })
    if (!food || !food.IsAvailable) throw new NotFoundException('This dish is not available')

    const { ownerKey } = await resolveCartOwner(req, res, this.prisma)
    const existing = await this.prisma.cartItem.findUnique({
      where: { OwnerKey_FoodID: { OwnerKey: ownerKey, FoodID: food.FoodID } },
    })
    const nextQty = Math.min(MAX_QTY, (existing?.Quantity ?? 0) + quantity)
    await this.prisma.cartItem.upsert({
      where: { OwnerKey_FoodID: { OwnerKey: ownerKey, FoodID: food.FoodID } },
      create: { OwnerKey: ownerKey, FoodID: food.FoodID, Quantity: nextQty, Note: body.note ?? null, PriceSnapshot: food.Price },
      update: { Quantity: nextQty, Note: body.note ?? existing?.Note ?? null, PriceSnapshot: food.Price },
    })
    return this.snapshot(ownerKey)
  }

  @Patch('items/:foodId')
  async update(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Param('foodId') foodId: string,
    @Body() body: { quantity?: number },
  ) {
    const quantity = Math.floor(Number(body.quantity))
    if (!Number.isFinite(quantity) || quantity < 0) throw new BadRequestException('quantity must be 0 or more')
    const { ownerKey } = await resolveCartOwner(req, res, this.prisma)
    if (quantity === 0) {
      await this.prisma.cartItem.deleteMany({ where: { OwnerKey: ownerKey, FoodID: foodId } })
    } else {
      await this.prisma.cartItem.updateMany({
        where: { OwnerKey: ownerKey, FoodID: foodId },
        data: { Quantity: Math.min(MAX_QTY, quantity) },
      })
    }
    return this.snapshot(ownerKey)
  }

  @Delete()
  @HttpCode(200)
  async clear(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { ownerKey } = await resolveCartOwner(req, res, this.prisma)
    await this.prisma.cartItem.deleteMany({ where: { OwnerKey: ownerKey } })
    return { success: true, cartId: null, items: [] }
  }

  /** Re-order: put the items of a past order back into the cart. */
  @Post('from-order/:orderId')
  @Auth('Customer')
  async fromOrder(@Param('orderId') orderId: string, @CurrentUser() user: AuthUser) {
    const order = await this.prisma.order.findFirst({
      where: { OrderID: orderId, customer: { AccountID: user.accountId } },
      include: { orderDetails: { include: { food: true } } },
    })
    if (!order) throw new NotFoundException('Order not found')
    if (!['Delivered', 'Completed'].includes(order.Status)) {
      throw new BadRequestException('Only delivered or completed orders can be re-ordered')
    }
    const ownerKey = `acc:${user.accountId}`
    await this.prisma.cartItem.deleteMany({ where: { OwnerKey: ownerKey } })
    for (const d of order.orderDetails.filter((x) => x.food.IsAvailable)) {
      await this.prisma.cartItem.create({
        data: { OwnerKey: ownerKey, FoodID: d.FoodID, Quantity: d.Quantity, Note: d.Note, PriceSnapshot: d.food.Price },
      })
    }
    return this.snapshot(ownerKey)
  }
}
