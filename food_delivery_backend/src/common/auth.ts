import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  UseGuards,
  applyDecorators,
  createParamDecorator,
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { Request } from 'express'
import jwt from 'jsonwebtoken'
import crypto from 'crypto'
import { config } from './config'
import { PrismaService } from '../prisma.service'
import { adminPermissions, hasPermission, requiredPermission } from './permissions'

export type Role = 'Customer' | 'Enterprise' | 'Admin'

export interface AuthUser {
  accountId: string
  role: Role
  username: string
  email: string
}

interface AccessPayload {
  accountId: string
  userId: string
  role: Role
  username: string
  email: string
  provider: string
  type?: string
}

// ---------------------------------------------------------------------------
// Tokens
// ---------------------------------------------------------------------------

export function signAccessToken(a: { AccountID: string; Role: string; Username: string; Email: string }): string {
  const payload: AccessPayload = {
    accountId: a.AccountID,
    userId: a.AccountID,
    role: a.Role as Role,
    username: a.Username,
    email: a.Email,
    provider: 'email',
  }
  return jwt.sign(payload, config.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: config.accessTokenTtl as jwt.SignOptions['expiresIn'],
  })
}

/** Refresh tokens are JWTs too (same secret), so the Next.js middleware can verify them. */
export function signRefreshToken(a: { AccountID: string; Role: string }): { token: string; expiresAt: Date } {
  const expiresAt = new Date(Date.now() + config.refreshTokenTtlDays * 24 * 60 * 60 * 1000)
  const token = jwt.sign(
    { accountId: a.AccountID, role: a.Role, type: 'refresh', jti: crypto.randomUUID() },
    config.jwtSecret,
    { algorithm: 'HS256', expiresIn: `${config.refreshTokenTtlDays}d` },
  )
  return { token, expiresAt }
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex')
}

export function verifyJwt<T = Record<string, unknown>>(token: string): T | null {
  try {
    return jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] }) as T
  } catch {
    return null
  }
}

function bearer(req: Request): string | null {
  const h = req.headers.authorization
  if (!h) return null
  const m = /^Bearer\s+(.+)$/i.exec(h)
  return m ? m[1].trim() : null
}

/**
 * Resolve the signed-in user from the Authorization header, or null.
 * Locked (Inactive) accounts are treated as signed out.
 */
export async function resolveUser(req: Request, prisma: PrismaService): Promise<AuthUser | null> {
  const token = bearer(req)
  if (!token) return null
  const payload = verifyJwt<AccessPayload>(token)
  if (!payload?.accountId || payload.type === 'refresh') return null
  const account = await prisma.account.findUnique({ where: { AccountID: payload.accountId } })
  if (!account || account.Status !== 'Active') return null
  return {
    accountId: account.AccountID,
    role: account.Role as Role,
    username: account.Username,
    email: account.Email,
  }
}

// ---------------------------------------------------------------------------
// Guard + decorators
// ---------------------------------------------------------------------------

const ROLES_KEY = 'roles'

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService, private readonly reflector: Reflector) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>()
    const user = await resolveUser(req, this.prisma)
    if (!user) throw new UnauthorizedException('Authentication required')
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [ctx.getHandler(), ctx.getClass()])
    if (roles?.length && !roles.includes(user.role)) {
      throw new ForbiddenException('Access denied. Insufficient permissions.')
    }
    // Admin staff: fine-grained permissions from their admin role (see common/permissions.ts)
    if (user.role === 'Admin') {
      const needed = requiredPermission(req)
      if (needed) {
        const { full, permissions } = await adminPermissions(this.prisma, user.accountId)
        if (!full && !hasPermission(permissions, needed)) {
          throw new ForbiddenException({ message: `You don't have permission to do this (${needed})`, permission: needed })
        }
      }
    }
    req.user = user
    return true
  }
}

/** Require a signed-in user, optionally with one of the given roles. */
export function Auth(...roles: Role[]) {
  return applyDecorators(SetMetadata(ROLES_KEY, roles), UseGuards(AuthGuard))
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest<Request & { user: AuthUser }>().user
})
