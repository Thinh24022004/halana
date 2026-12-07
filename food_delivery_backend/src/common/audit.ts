/**
 * Audit trail. A global interceptor records every state-changing admin / enterprise
 * request (who, what, when, from where, success or failure) plus sign-in attempts.
 */
import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common'
import type { Request } from 'express'
import { Observable, tap } from 'rxjs'
import { PrismaService } from '../prisma.service'
import type { AuthUser } from './auth'

const ACTIONS: Record<string, string> = { POST: 'Create', PUT: 'Update', PATCH: 'Update', DELETE: 'Delete' }

function describe(req: Request): { module: string; action: string } {
  const parts = req.path.replace(/^\/api\//, '').split('/').filter(Boolean)
  const last = parts[parts.length - 1] ?? ''
  const verbs: Record<string, string> = {
    lock: 'Lock', unlock: 'Unlock', approve: 'Approve', reject: 'Reject', activate: 'Activate',
    claim: 'Claim', reply: 'Reply', resend: 'Resend', revoke: 'Revoke', status: 'ChangeStatus',
    login: 'Login', logout: 'Logout', withdraw: 'Withdraw', 'cancel-withdrawal': 'CancelWithdrawal',
  }
  const action = verbs[last] ?? ACTIONS[req.method] ?? req.method
  // admin/enterprises/:id/lock -> Enterprises ; enterprise/orders/:id/status -> Orders
  const area = parts[0] === 'admin' || parts[0] === 'enterprise' ? parts[1] : parts[0]
  const module = (area ?? 'system').replace(/(^|-)(\w)/g, (_m, _d, c: string) => c.toUpperCase())
  return { module, action }
}

export function clientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for']
  return (typeof fwd === 'string' ? fwd.split(',')[0] : req.socket.remoteAddress ?? '').replace('::ffff:', '')
}

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>()
    const p = req.path
    const isLogin = req.method === 'POST' && p === '/api/auth/login'
    const tracked =
      isLogin ||
      (req.method !== 'GET' && (p.startsWith('/api/admin/') || p.startsWith('/api/enterprise/') || p.startsWith('/api/categories')))
    if (!tracked) return next.handle()

    const write = async (status: 'Success' | 'Failure', detail?: string) => {
      const { module, action } = describe(req)
      let user: { accountId: string; username: string; role: string } | undefined = req.user
      const loginName = isLogin ? String((req.body as { username?: string })?.username ?? '').trim() : ''
      // Sign-in requests carry no token yet: on success, attribute the entry to the account
      if (!user && isLogin && status === 'Success' && loginName) {
        const a = await this.prisma.account
          .findFirst({ where: { OR: [{ Username: loginName }, { Email: loginName.toLowerCase() }] } })
          .catch(() => null)
        if (a) user = { accountId: a.AccountID, username: a.Username, role: a.Role }
      }
      await this.prisma.auditLog
        .create({
          data: {
            AccountID: user?.accountId ?? null,
            UserLabel: user?.username ?? (loginName || 'anonymous'),
            Role: user?.role ?? (isLogin ? 'Guest' : 'Unknown'),
            Module: isLogin ? 'Auth' : module,
            Action: action,
            Status: status,
            Description: `${req.method} ${p}${detail ? ` - ${detail}` : ''}`.slice(0, 500),
            IpAddress: clientIp(req),
          },
        })
        .catch((e) => console.error('[audit] failed to write', e))
    }

    return next.handle().pipe(
      tap({
        next: () => void write('Success'),
        error: (err: { message?: string }) => void write('Failure', err?.message),
      }),
    )
  }
}
