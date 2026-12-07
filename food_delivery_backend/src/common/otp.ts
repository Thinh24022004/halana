/** Email one-time codes: 6 digits, hashed at rest, limited attempts and lifetime. */
import { BadRequestException, HttpException, HttpStatus } from '@nestjs/common'
import crypto from 'crypto'
import { PrismaService } from '../prisma.service'

export const OTP_TTL_MINUTES = 10
const MAX_ATTEMPTS = 5
const RESEND_COOLDOWN_MS = 60 * 1000

const hash = (code: string) => crypto.createHash('sha256').update(code).digest('hex')

/** Issue a new code (invalidating earlier ones). Throws 429 if asked again within a minute. */
export async function issueOtp(prisma: PrismaService, purpose: string, subject: string): Promise<string> {
  const last = await prisma.otpCode.findFirst({ where: { Purpose: purpose, Subject: subject }, orderBy: { CreatedAt: 'desc' } })
  if (last && Date.now() - last.CreatedAt.getTime() < RESEND_COOLDOWN_MS) {
    throw new HttpException('Please wait a minute before requesting another code', HttpStatus.TOO_MANY_REQUESTS)
  }
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0')
  await prisma.$transaction([
    prisma.otpCode.updateMany({ where: { Purpose: purpose, Subject: subject, UsedAt: null }, data: { UsedAt: new Date() } }),
    prisma.otpCode.create({
      data: { Purpose: purpose, Subject: subject, CodeHash: hash(code), ExpiresAt: new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000) },
    }),
  ])
  return code
}

/** Check a code; on success marks it verified and returns its id. */
export async function verifyOtp(prisma: PrismaService, purpose: string, subject: string, code: string): Promise<string> {
  const otp = await prisma.otpCode.findFirst({
    where: { Purpose: purpose, Subject: subject, UsedAt: null },
    orderBy: { CreatedAt: 'desc' },
  })
  if (!otp || otp.ExpiresAt < new Date()) throw new BadRequestException('Invalid or expired code')
  if (otp.Attempts >= MAX_ATTEMPTS) throw new BadRequestException('Too many attempts. Please request a new code')
  if (!/^\d{6}$/.test(code ?? '') || !crypto.timingSafeEqual(Buffer.from(hash(code)), Buffer.from(otp.CodeHash))) {
    await prisma.otpCode.update({ where: { OtpID: otp.OtpID }, data: { Attempts: { increment: 1 } } })
    throw new BadRequestException('Invalid or expired code')
  }
  await prisma.otpCode.update({ where: { OtpID: otp.OtpID }, data: { VerifiedAt: new Date() } })
  return otp.OtpID
}
