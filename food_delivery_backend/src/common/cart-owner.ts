import type { Request, Response } from 'express'
import crypto from 'crypto'
import { PrismaService } from '../prisma.service'
import { AuthUser, resolveUser } from './auth'
import { config } from './config'

const GUEST_COOKIE = 'guest_token'

/**
 * Cart owner key: "acc:<AccountID>" when signed in, otherwise "guest:<guest_token>".
 * The Next.js middleware sets guest_token on localhost; cookies are shared across
 * ports, so the API sees the same token. If missing, the API issues one itself.
 * When a signed-in request still carries a guest cart, it is merged into the account cart.
 */
export async function resolveCartOwner(
  req: Request,
  res: Response,
  prisma: PrismaService,
): Promise<{ ownerKey: string; user: AuthUser | null }> {
  const user = await resolveUser(req, prisma)
  let guest = req.cookies?.[GUEST_COOKIE] as string | undefined

  if (user) {
    const ownerKey = `acc:${user.accountId}`
    if (guest) await mergeGuestCart(prisma, `guest:${guest}`, ownerKey)
    return { ownerKey, user }
  }

  if (!guest) {
    guest = crypto.randomUUID()
    res.cookie(GUEST_COOKIE, guest, {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.isProduction,
      path: '/',
      maxAge: 24 * 60 * 60 * 1000,
    })
  }
  return { ownerKey: `guest:${guest}`, user: null }
}

async function mergeGuestCart(prisma: PrismaService, from: string, to: string) {
  const items = await prisma.cartItem.findMany({ where: { OwnerKey: from } })
  if (!items.length) return
  await prisma.$transaction([
    ...items.map((i) =>
      prisma.cartItem.upsert({
        where: { OwnerKey_FoodID: { OwnerKey: to, FoodID: i.FoodID } },
        create: { OwnerKey: to, FoodID: i.FoodID, Quantity: i.Quantity, Note: i.Note, PriceSnapshot: i.PriceSnapshot },
        update: { Quantity: { increment: i.Quantity } },
      }),
    ),
    prisma.cartItem.deleteMany({ where: { OwnerKey: from } }),
  ])
}
