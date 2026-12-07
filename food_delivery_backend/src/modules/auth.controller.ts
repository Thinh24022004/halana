import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  NotImplementedException,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import { imageUploadOptions, publicFileUrl } from '../common/uploads'
import { assertEmail, assertPassword, assertUploadedImage, check, usernameProblem } from '../common/validation'
import { loginGuard } from '../common/login-guard'
import type { Request, Response } from 'express'
import bcrypt from 'bcryptjs'
import crypto from 'crypto'
import { PrismaService } from '../prisma.service'
import { config } from '../common/config'
import {
  Auth,
  AuthUser,
  CurrentUser,
  hashToken,
  resolveUser,
  signAccessToken,
  signRefreshToken,
  verifyJwt,
} from '../common/auth'

import jwt from 'jsonwebtoken'
import { issueOtp, OTP_TTL_MINUTES, verifyOtp } from '../common/otp'
import { otpEmail, sendMail } from '../common/mailer'
import { parseSettings } from '../common/user-settings'
import { maskEmail } from './settings.controller'

const REFRESH_COOKIE = 'refresh_token'
const LOGIN_2FA = 'Login2FA'

function publicUser(a: { AccountID: string; Role: string; Username: string; Email: string }) {
  return { id: a.AccountID, role: a.Role, username: a.Username, email: a.Email }
}

@Controller('auth')
export class AuthController {
  constructor(private readonly prisma: PrismaService) {}

  private async issueSession(res: Response, account: { AccountID: string; Role: string; Username: string; Email: string }) {
    const accessToken = signAccessToken(account)
    const { token, expiresAt } = signRefreshToken(account)
    await this.prisma.refreshToken.create({
      data: { AccountID: account.AccountID, TokenHash: hashToken(token), ExpiresAt: expiresAt },
    })
    res.cookie(REFRESH_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.isProduction,
      path: '/',
      expires: expiresAt,
    })
    return accessToken
  }

  @Post('register')
  async register(@Body() body: { username?: string; email?: string; password?: string; confirmPassword?: string }) {
    const username = (body.username ?? '').trim()
    const email = (body.email ?? '').trim().toLowerCase()
    const password = body.password ?? ''

    check(usernameProblem(username), 'username')
    assertEmail(email) // same rules as the profile form (valid ending such as .com / .vn, common typos caught)
    assertPassword(password)
    if (body.confirmPassword !== undefined && body.confirmPassword !== password) {
      throw new BadRequestException({ message: 'Passwords do not match', field: 'confirmPassword' })
    }

    const existing = await this.prisma.account.findFirst({
      where: { OR: [{ Username: username }, { Email: email }] },
    })
    if (existing) {
      const field = existing.Username === username ? 'username' : 'email'
      throw new ConflictException({ message: `This ${field} is already registered`, field })
    }

    const account = await this.prisma.account.create({
      data: {
        Username: username,
        Email: email,
        PasswordHash: await bcrypt.hash(password, 10),
        Role: 'Customer',
        customer: { create: { FullName: username } },
      },
    })
    return { success: true, account: publicUser(account) }
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Body() body: { username?: string; password?: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const identifier = typeof body.username === 'string' ? body.username.trim() : ''
    const password = typeof body.password === 'string' ? body.password : ''
    if (!identifier || !password) throw new BadRequestException('Username and password are required')

    // Brute-force protection: too many failures for this account or this IP -> 429
    loginGuard.assertAllowed(identifier, req.ip)

    const account = await this.prisma.account.findFirst({
      where: { OR: [{ Username: identifier }, { Email: identifier.toLowerCase() }] },
    })
    // Same message for unknown user and wrong password (no account enumeration)
    if (!account || !(await bcrypt.compare(password, account.PasswordHash))) {
      loginGuard.recordFailure(identifier, req.ip)
      throw new UnauthorizedException('Invalid username or password')
    }
    loginGuard.recordSuccess(identifier)
    if (account.Status !== 'Active') {
      throw new ForbiddenException({
        message: 'Your account has been locked. Please contact support.',
        code: 'ACCOUNT_LOCKED',
      })
    }

    // Two-factor authentication: password was right, now prove access to the email inbox
    if (parseSettings(account.Settings).twoFactorAuth) {
      await this.sendLoginCode(account).catch((e) => {
        // Cooldown hit (user pressed sign-in twice): the previous code is still valid
        if ((e as { status?: number }).status !== 429) throw e
      })
      const challengeToken = jwt.sign({ sub: account.AccountID, type: LOGIN_2FA }, config.jwtSecret, {
        algorithm: 'HS256',
        expiresIn: `${OTP_TTL_MINUTES}m`,
      })
      return { requires2fa: true, challengeToken, email: maskEmail(account.Email), message: 'Enter the code we emailed you' }
    }

    const accessToken = await this.issueSession(res, account)
    return { accessToken, user: publicUser(account), message: 'Login successful' }
  }

  private async sendLoginCode(account: { AccountID: string; Email: string }) {
    const code = await issueOtp(this.prisma, LOGIN_2FA, account.AccountID)
    await sendMail({
      to: account.Email,
      subject: 'Your HanalaFood sign-in code',
      html: otpEmail('Your sign-in code', code, OTP_TTL_MINUTES),
      text: `Your sign-in code is ${code}. It expires in ${OTP_TTL_MINUTES} minutes. If you did not try to sign in, change your password.`,
    })
  }

  private async challengeAccount(challengeToken?: string) {
    const p = challengeToken ? verifyJwt<{ sub?: string; type?: string }>(challengeToken) : null
    if (!p?.sub || p.type !== LOGIN_2FA) throw new UnauthorizedException('Your sign-in session expired. Please sign in again')
    const account = await this.prisma.account.findUnique({ where: { AccountID: p.sub } })
    if (!account) throw new UnauthorizedException('Your sign-in session expired. Please sign in again')
    if (account.Status !== 'Active') {
      throw new ForbiddenException({ message: 'Your account has been locked. Please contact support.', code: 'ACCOUNT_LOCKED' })
    }
    return account
  }

  /** Second step of a 2FA sign-in. */
  @Post('login/verify-2fa')
  @HttpCode(200)
  async verifyTwoFactor(@Body() body: { challengeToken?: string; code?: string }, @Res({ passthrough: true }) res: Response) {
    const account = await this.challengeAccount(body.challengeToken)
    const otpId = await verifyOtp(this.prisma, LOGIN_2FA, account.AccountID, (body.code ?? '').trim())
    await this.prisma.otpCode.update({ where: { OtpID: otpId }, data: { UsedAt: new Date() } })
    const accessToken = await this.issueSession(res, account)
    return { accessToken, user: publicUser(account), message: 'Login successful' }
  }

  @Post('login/resend-2fa')
  @HttpCode(200)
  async resendTwoFactor(@Body() body: { challengeToken?: string }) {
    const account = await this.challengeAccount(body.challengeToken)
    await this.sendLoginCode(account)
    return { success: true, email: maskEmail(account.Email) }
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request) {
    const token = req.cookies?.[REFRESH_COOKIE] as string | undefined
    if (!token) throw new UnauthorizedException('No refresh token')

    const payload = verifyJwt<{ accountId: string; type?: string }>(token)
    if (!payload || payload.type !== 'refresh') throw new UnauthorizedException('Invalid refresh token')

    const headerAccount = req.headers['x-account-id']
    if (typeof headerAccount === 'string' && headerAccount && headerAccount !== payload.accountId) {
      throw new UnauthorizedException('Refresh token does not belong to this account')
    }

    const stored = await this.prisma.refreshToken.findUnique({ where: { TokenHash: hashToken(token) } })
    if (!stored || stored.RevokedAt || stored.ExpiresAt < new Date()) {
      throw new UnauthorizedException('Refresh token expired or revoked')
    }

    const account = await this.prisma.account.findUnique({ where: { AccountID: payload.accountId } })
    if (!account || account.Status !== 'Active') throw new UnauthorizedException('Account unavailable')

    return { accessToken: signAccessToken(account) }
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = req.cookies?.[REFRESH_COOKIE] as string | undefined
    if (token) {
      await this.prisma.refreshToken.updateMany({
        where: { TokenHash: hashToken(token), RevokedAt: null },
        data: { RevokedAt: new Date() },
      })
    }
    res.clearCookie(REFRESH_COOKIE, { path: '/' })
    return { success: true }
  }

  @Get('profile')
  @Auth()
  async profile(@CurrentUser() user: AuthUser) {
    const account = await this.prisma.account.findUniqueOrThrow({ where: { AccountID: user.accountId } })
    return { ...publicUser(account), provider: 'email', avatar: account.Avatar, account: { avatar: account.Avatar } }
  }

  @Get('me')
  async me(@Req() req: Request) {
    const user = await resolveUser(req, this.prisma)
    if (!user) throw new UnauthorizedException('Authentication required')
    return { user: { id: user.accountId, role: user.role, username: user.username, email: user.email } }
  }

  @Post('avatar')
  @Auth()
  @UseInterceptors(FileInterceptor('file', imageUploadOptions))
  async avatar(@CurrentUser() user: AuthUser, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('No image file received')
    // Real content check (not just the extension): JPG / PNG / WEBP up to 2 MB
    assertUploadedImage(file, { allowed: ['jpeg', 'png', 'webp'], maxBytes: 2 * 1024 * 1024, label: 'Avatar' })
    const url = publicFileUrl(file)
    await this.prisma.account.update({ where: { AccountID: user.accountId }, data: { Avatar: url } })
    return { success: true, url }
  }

  /**
   * Google Identity Services: the frontend sends the ID token ("credential").
   * It is verified with Google, and must be issued for our GOOGLE_CLIENT_ID.
   */
  @Post('google')
  @HttpCode(200)
  async google(@Body() body: { credential?: string }, @Res({ passthrough: true }) res: Response) {
    const clientId = process.env.GOOGLE_CLIENT_ID
    if (!clientId) throw new NotImplementedException('Google sign-in is not configured (set GOOGLE_CLIENT_ID)')
    if (!body.credential) throw new BadRequestException('Google credential is required')

    const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(body.credential)}`)
    const info = (await r.json().catch(() => ({}))) as { aud?: string; email?: string; email_verified?: string | boolean; name?: string; picture?: string }
    if (!r.ok || info.aud !== clientId || !info.email) throw new UnauthorizedException('Invalid Google sign-in')
    if (!(info.email_verified === true || info.email_verified === 'true')) throw new UnauthorizedException('Google email is not verified')

    const email = info.email.toLowerCase()
    let account = await this.prisma.account.findUnique({ where: { Email: email } })
    if (!account) {
      // First Google sign-in: create a customer account with an unusable random password
      const base = email.split('@')[0].replace(/[^a-z0-9_]/gi, '').slice(0, 20) || 'user'
      let username = base
      for (let i = 1; await this.prisma.account.findUnique({ where: { Username: username } }); i++) username = `${base}${i}`
      account = await this.prisma.account.create({
        data: {
          Username: username,
          Email: email,
          PasswordHash: await bcrypt.hash(crypto.randomUUID(), 10),
          Role: 'Customer',
          Avatar: info.picture ?? null,
          customer: { create: { FullName: info.name ?? username } },
        },
      })
    }
    if (account.Status !== 'Active') {
      throw new ForbiddenException({ message: 'Your account has been locked. Please contact support.', code: 'ACCOUNT_LOCKED' })
    }
    const accessToken = await this.issueSession(res, account)
    return { accessToken, user: { ...publicUser(account), provider: 'google' }, message: 'Login successful' }
  }
}
