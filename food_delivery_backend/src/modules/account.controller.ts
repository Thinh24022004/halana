/** Password reset (email OTP) and change password. */
import { BadRequestException, Body, Controller, HttpCode, Post, UnauthorizedException } from '@nestjs/common'
import bcrypt from 'bcryptjs'
import { PrismaService } from '../prisma.service'
import { Auth, AuthUser, CurrentUser } from '../common/auth'
import { issueOtp, OTP_TTL_MINUTES, verifyOtp } from '../common/otp'
import { layout, otpEmail, sendMail } from '../common/mailer'
import { assertPassword } from '../common/validation'

const RESET = 'PasswordReset'
const RESET_WINDOW_MS = 15 * 60 * 1000

const validatePassword = (pw: unknown): string => assertPassword(pw, 'newPassword')

@Controller('auth')
export class AccountController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Always answers success (whether or not the email exists) so the endpoint
   * cannot be used to discover registered addresses.
   */
  @Post('forgot-password')
  @HttpCode(200)
  async forgot(@Body() b: { email?: string }) {
    const email = (b.email ?? '').trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestException('Please enter a valid email address')
    const account = await this.prisma.account.findUnique({ where: { Email: email } })
    if (account && account.Status === 'Active') {
      const code = await issueOtp(this.prisma, RESET, account.AccountID)
      await sendMail({
        to: email,
        subject: 'Your HanalaFood password reset code',
        html: otpEmail('Reset your password', code, OTP_TTL_MINUTES),
        text: `Your password reset code is ${code}. It expires in ${OTP_TTL_MINUTES} minutes.`,
      })
    }
    return { success: true }
  }

  @Post('resend-reset-code')
  @HttpCode(200)
  resend(@Body() b: { email?: string }) {
    return this.forgot(b)
  }

  @Post('verify-reset-code')
  @HttpCode(200)
  async verify(@Body() b: { email?: string; code?: string }) {
    const account = await this.prisma.account.findUnique({ where: { Email: (b.email ?? '').trim().toLowerCase() } })
    if (!account) throw new BadRequestException('Invalid or expired code')
    const tokenId = await verifyOtp(this.prisma, RESET, account.AccountID, (b.code ?? '').trim())
    return { success: true, tokenId }
  }

  @Post('reset-password')
  @HttpCode(200)
  async reset(@Body() b: { tokenId?: string; newPassword?: string }) {
    const password = validatePassword(b.newPassword)
    const otp = b.tokenId ? await this.prisma.otpCode.findUnique({ where: { OtpID: b.tokenId } }) : null
    if (!otp || otp.Purpose !== RESET || !otp.VerifiedAt || otp.UsedAt || Date.now() - otp.VerifiedAt.getTime() > RESET_WINDOW_MS) {
      throw new BadRequestException('Reset session expired. Please start again')
    }
    const account = await this.prisma.account.update({
      where: { AccountID: otp.Subject },
      data: { PasswordHash: await bcrypt.hash(password, 10) },
    })
    await this.prisma.$transaction([
      this.prisma.otpCode.update({ where: { OtpID: otp.OtpID }, data: { UsedAt: new Date() } }),
      // Sign out every existing session
      this.prisma.refreshToken.updateMany({ where: { AccountID: account.AccountID, RevokedAt: null }, data: { RevokedAt: new Date() } }),
    ])
    await sendMail({
      to: account.Email,
      subject: 'Your HanalaFood password was changed',
      html: layout('Password changed', '<p>Your password was just reset. If this wasn\'t you, contact support immediately.</p>'),
    }).catch(() => undefined)
    return { success: true }
  }

  @Post('change-password')
  @HttpCode(200)
  @Auth()
  async change(@CurrentUser() user: AuthUser, @Body() b: { currentPassword?: string; newPassword?: string }) {
    const account = await this.prisma.account.findUniqueOrThrow({ where: { AccountID: user.accountId } })
    if (!b.currentPassword || !(await bcrypt.compare(b.currentPassword, account.PasswordHash))) {
      throw new UnauthorizedException('Current password is incorrect')
    }
    const password = validatePassword(b.newPassword)
    if (await bcrypt.compare(password, account.PasswordHash)) {
      throw new BadRequestException('New password must be different from the current one')
    }
    await this.prisma.account.update({ where: { AccountID: account.AccountID }, data: { PasswordHash: await bcrypt.hash(password, 10) } })
    return { success: true, message: 'Password changed successfully' }
  }
}
