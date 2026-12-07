/** User preferences + two-factor authentication setup. */
import { BadRequestException, Body, Controller, Get, HttpCode, Post, Put, UnauthorizedException } from '@nestjs/common'
import bcrypt from 'bcryptjs'
import { PrismaService } from '../prisma.service'
import { Auth, AuthUser, CurrentUser } from '../common/auth'
import { issueOtp, OTP_TTL_MINUTES, verifyOtp } from '../common/otp'
import { otpEmail, sendMail } from '../common/mailer'
import { getSettings, sanitizeUpdate, saveSettings, TIMEZONES } from '../common/user-settings'

const SETUP_2FA = 'TwoFactorSetup'

export function maskEmail(email: string): string {
  const [user, domain] = email.split('@')
  if (!domain) return email
  return `${user.slice(0, 2)}${'*'.repeat(Math.max(1, user.length - 2))}@${domain}`
}

@Controller('settings')
@Auth()
export class SettingsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async get(@CurrentUser() user: AuthUser) {
    return { settings: await getSettings(this.prisma, user.accountId), timezones: TIMEZONES, email: maskEmail(user.email) }
  }

  @Put()
  async update(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    const { patch, errors } = sanitizeUpdate(body ?? {})
    if (errors.length) throw new BadRequestException(errors.join('; '))
    return { success: true, settings: await saveSettings(this.prisma, user.accountId, patch) }
  }

  /** Step 1 of turning 2FA on: email a code to prove the address works. */
  @Post('2fa/send-code')
  @HttpCode(200)
  async sendCode(@CurrentUser() user: AuthUser) {
    const code = await issueOtp(this.prisma, SETUP_2FA, user.accountId)
    await sendMail({
      to: user.email,
      subject: 'Your HanalaFood verification code',
      html: otpEmail('Turn on two-factor authentication', code, OTP_TTL_MINUTES),
      text: `Your verification code is ${code}. It expires in ${OTP_TTL_MINUTES} minutes.`,
    })
    return { success: true, email: maskEmail(user.email), expiresInMinutes: OTP_TTL_MINUTES }
  }

  /** Step 2: confirm the code -> 2FA on. */
  @Post('2fa/enable')
  @HttpCode(200)
  async enable(@CurrentUser() user: AuthUser, @Body() b: { code?: string }) {
    const otpId = await verifyOtp(this.prisma, SETUP_2FA, user.accountId, (b.code ?? '').trim())
    await this.prisma.otpCode.update({ where: { OtpID: otpId }, data: { UsedAt: new Date() } })
    const settings = await this.saveTwoFactor(user.accountId, true)
    return { success: true, settings }
  }

  /** Turning 2FA off requires the current password. */
  @Post('2fa/disable')
  @HttpCode(200)
  async disable(@CurrentUser() user: AuthUser, @Body() b: { password?: string }) {
    const account = await this.prisma.account.findUniqueOrThrow({ where: { AccountID: user.accountId } })
    if (!b.password || !(await bcrypt.compare(b.password, account.PasswordHash))) {
      throw new UnauthorizedException('Current password is incorrect')
    }
    const settings = await this.saveTwoFactor(user.accountId, false)
    return { success: true, settings }
  }

  private async saveTwoFactor(accountId: string, on: boolean) {
    // twoFactorAuth is not accepted by sanitizeUpdate, so write it directly
    const current = await getSettings(this.prisma, accountId)
    const next = { ...current, twoFactorAuth: on }
    await this.prisma.account.update({ where: { AccountID: accountId }, data: { Settings: JSON.stringify(next) } })
    return next
  }
}
