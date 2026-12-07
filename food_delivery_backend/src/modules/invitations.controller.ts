/**
 * Enterprise onboarding by invitation.
 * Admin invites (email + phone) -> an inactive Enterprise account is created and an email
 * with a one-time link is sent -> the owner opens the link and completes 3 steps:
 *   1. shop name + password   2. email OTP   3. address + opening hours  -> account Active
 */
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common'
import bcrypt from 'bcryptjs'
import crypto from 'crypto'
import { PrismaService } from '../prisma.service'
import { addressProblem, assertEmail, assertPassword, assertPhone, check, shopNameProblem } from '../common/validation'
import { Auth, AuthUser, CurrentUser, hashToken } from '../common/auth'
import { config } from '../common/config'
import { issueOtp, OTP_TTL_MINUTES, verifyOtp } from '../common/otp'
import { escapeHtml, otpEmail, sendMail } from '../common/mailer'
import { matchesAll } from '../common/util'
import { announceRestaurant } from '../common/user-settings'

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000
const ACTIVATION = 'EnterpriseActivation'
const TEMPLATE_KEY = 'enterprise_invitation_template'
const HH_MM = /^([01]\d|2[0-3]):[0-5]\d$/

const DEFAULT_TEMPLATE = {
  subject: 'You are invited to sell on HanalaFood',
  html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto">
  <h2 style="color:#f97316">Hanala Food</h2>
  <p>Hello {{enterpriseName}},</p>
  <p>You have been invited to open a restaurant on HanalaFood. Click the button below to set up your shop:</p>
  <p><a href="{{inviteLink}}" style="background:#f97316;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none">Activate my shop</a></p>
  <p>This link expires on {{expiresAt}}.</p>
</div>`,
  text: 'You are invited to open a restaurant on HanalaFood. Activate your shop: {{inviteLink}} (expires {{expiresAt}})',
}

type Template = typeof DEFAULT_TEMPLATE

function render(tpl: string, vars: Record<string, string>, html: boolean): string {
  return tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, key: string) => {
    const v = vars[key] ?? vars[key.replace(/_(\w)/g, (_x, c: string) => c.toUpperCase())] ?? ''
    return html && key !== 'inviteLink' && key !== 'invite_link' ? escapeHtml(v) : v
  })
}

function effectiveStatus(i: { Status: string; ExpiresAt: Date }): string {
  return i.Status === 'Pending' && i.ExpiresAt < new Date() ? 'Expired' : i.Status
}

async function loadTemplate(prisma: PrismaService): Promise<Template> {
  const row = await prisma.appSetting.findUnique({ where: { Key: TEMPLATE_KEY } })
  if (!row) return DEFAULT_TEMPLATE
  try {
    return { ...DEFAULT_TEMPLATE, ...JSON.parse(row.Value) }
  } catch {
    return DEFAULT_TEMPLATE
  }
}

async function sendInvitationEmail(prisma: PrismaService, inv: { Email: string; EnterpriseNameDraft: string | null; ExpiresAt: Date }, token: string) {
  const tpl = await loadTemplate(prisma)
  const vars = {
    inviteLink: `${config.appUrl}/enterprise/activate?token=${encodeURIComponent(token)}`,
    invite_link: `${config.appUrl}/enterprise/activate?token=${encodeURIComponent(token)}`,
    enterpriseName: inv.EnterpriseNameDraft || 'there',
    email: inv.Email,
    expiresAt: inv.ExpiresAt.toUTCString(),
  }
  await sendMail({ to: inv.Email, subject: render(tpl.subject, vars, false), html: render(tpl.html, vars, true), text: render(tpl.text ?? '', vars, false) })
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

@Controller('admin/enterprise-invitations')
@Auth('Admin')
export class AdminInvitationsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@Query() q: Record<string, string>) {
    const rows = await this.prisma.enterpriseInvitation.findMany({ orderBy: { CreatedAt: 'desc' } })
    const status = (q.status ?? 'all').toLowerCase()
    return {
      items: rows
        .map((i) => ({ ...i, Status: effectiveStatus(i) }))
        .filter((i) => status === 'all' || i.Status.toLowerCase() === status)
        .filter((i) => matchesAll(q.search, i.Email, i.PhoneNumber, i.EnterpriseNameDraft))
        .map((i) => ({
          InvitationID: i.InvitationID,
          AccountID: i.AccountID,
          Email: i.Email,
          PhoneNumber: i.PhoneNumber,
          EnterpriseNameDraft: i.EnterpriseNameDraft,
          ExpiresAt: i.ExpiresAt,
          Status: i.Status,
          AcceptedAt: i.AcceptedAt,
          CreatedAt: i.CreatedAt,
          hasActivationLinkClick: !!i.LinkClickedAt,
        })),
    }
  }

  @Get('template')
  async getTemplate() {
    return { template: await loadTemplate(this.prisma) }
  }

  @Put('template')
  async putTemplate(@Body() b: { subject?: string; html?: string; text?: string }) {
    if (!b.subject?.trim() || !b.html?.trim()) throw new BadRequestException('subject and html are required')
    if (!/\{\{\s*(inviteLink|invite_link)\s*\}\}/.test(b.html)) throw new BadRequestException('The template must contain {{inviteLink}}')
    const value = JSON.stringify({ subject: b.subject.trim(), html: b.html, text: b.text ?? '' })
    await this.prisma.appSetting.upsert({ where: { Key: TEMPLATE_KEY }, create: { Key: TEMPLATE_KEY, Value: value }, update: { Value: value } })
    return { success: true }
  }

  @Get(':id')
  async detail(@Param('id') id: string) {
    const i = await this.prisma.enterpriseInvitation.findUnique({ where: { InvitationID: id } })
    if (!i) throw new NotFoundException('Invitation not found')
    const sender = i.SentByAccountID ? await this.prisma.account.findUnique({ where: { AccountID: i.SentByAccountID } }) : null
    const timeline = [
      { title: 'Invitation sent', at: i.CreatedAt, by: sender?.Username ?? 'Admin' },
      ...(i.LastSentAt.getTime() - i.CreatedAt.getTime() > 1000 ? [{ title: 'Invitation re-sent', at: i.LastSentAt, by: sender?.Username ?? 'Admin' }] : []),
      ...(i.LinkClickedAt ? [{ title: 'Activation link opened', at: i.LinkClickedAt, by: i.Email }] : []),
      ...(i.Step1At ? [{ title: 'Shop name and password set', at: i.Step1At, by: i.Email }] : []),
      ...(i.OtpVerifiedAt ? [{ title: 'Email verified', at: i.OtpVerifiedAt, by: i.Email }] : []),
      ...(i.AcceptedAt ? [{ title: 'Shop activated', at: i.AcceptedAt, by: i.Email }] : []),
    ]
    return {
      invitation: {
        InvitationID: i.InvitationID, AccountID: i.AccountID, Email: i.Email, PhoneNumber: i.PhoneNumber,
        EnterpriseNameDraft: i.EnterpriseNameDraft, ExpiresAt: i.ExpiresAt, Status: effectiveStatus(i),
        AcceptedAt: i.AcceptedAt, CreatedAt: i.CreatedAt,
      },
      inviteLinkMasked: `${config.appUrl}/enterprise/activate?token=••••••••`,
      sentByLabel: sender?.Username ?? 'Admin',
      timeline,
      quickStats: {
        emailOpens: 0,
        linkClicks: i.LinkClickedAt ? 1 : 0,
        daysSinceSent: Math.floor((Date.now() - i.CreatedAt.getTime()) / 86400000),
        daysFromSentToFirstEmailOpen: null,
      },
    }
  }

  @Post()
  async invite(@CurrentUser() user: AuthUser, @Body() b: { email?: string; phoneNumber?: string; enterpriseNameDraft?: string }) {
    const email = (b.email ?? '').trim().toLowerCase()
    const phone = (b.phoneNumber ?? '').trim()
    assertEmail(email)
    const phoneNormalized = assertPhone(phone, 'phoneNumber')
    if (await this.prisma.account.findUnique({ where: { Email: email } })) throw new ConflictException('An account with this email already exists')

    const token = crypto.randomBytes(32).toString('base64url')
    const base = email.split('@')[0].replace(/[^a-z0-9_]/gi, '').slice(0, 20) || 'shop'
    let username = base
    for (let n = 1; await this.prisma.account.findUnique({ where: { Username: username } }); n++) username = `${base}${n}`

    const inv = await this.prisma.$transaction(async (tx) => {
      const account = await tx.account.create({
        data: {
          Username: username,
          Email: email,
          PasswordHash: await bcrypt.hash(crypto.randomUUID(), 10), // replaced at step 1
          Role: 'Enterprise',
          Status: 'Inactive',
          enterprise: {
            create: { EnterpriseName: b.enterpriseNameDraft?.trim() || 'New restaurant', PhoneNumber: phoneNormalized, Address: '', IsOpen: false },
          },
        },
      })
      return tx.enterpriseInvitation.create({
        data: {
          AccountID: account.AccountID,
          Email: email,
          PhoneNumber: phoneNormalized,
          EnterpriseNameDraft: b.enterpriseNameDraft?.trim() || null,
          TokenHash: hashToken(token),
          ExpiresAt: new Date(Date.now() + INVITE_TTL_MS),
          SentByAccountID: user.accountId,
        },
      })
    })
    await sendInvitationEmail(this.prisma, inv, token)
    return { success: true, invitationId: inv.InvitationID }
  }

  /** Issues a fresh link (the old one stops working) and extends the expiry. */
  @Post(':id/resend')
  async resend(@Param('id') id: string) {
    const i = await this.prisma.enterpriseInvitation.findUnique({ where: { InvitationID: id } })
    if (!i) throw new NotFoundException('Invitation not found')
    if (i.Status === 'Accepted' || i.Status === 'Revoked') throw new BadRequestException(`Invitation is ${i.Status.toLowerCase()}`)
    const token = crypto.randomBytes(32).toString('base64url')
    const updated = await this.prisma.enterpriseInvitation.update({
      where: { InvitationID: id },
      data: { TokenHash: hashToken(token), ExpiresAt: new Date(Date.now() + INVITE_TTL_MS), Status: 'Pending', LastSentAt: new Date() },
    })
    await sendInvitationEmail(this.prisma, updated, token)
    return { success: true }
  }

  @Post(':id/revoke')
  async revoke(@Param('id') id: string) {
    const i = await this.prisma.enterpriseInvitation.findUnique({ where: { InvitationID: id } })
    if (!i) throw new NotFoundException('Invitation not found')
    if (i.Status === 'Accepted') throw new BadRequestException('This shop is already activated; lock it from the enterprise list instead')
    await this.prisma.enterpriseInvitation.update({ where: { InvitationID: id }, data: { Status: 'Revoked' } })
    return { success: true }
  }
}

// ---------------------------------------------------------------------------
// Public activation flow (the token is the credential)
// ---------------------------------------------------------------------------

@Controller('enterprise/activation')
export class EnterpriseActivationController {
  constructor(private readonly prisma: PrismaService) {}

  private async byToken(token: string | undefined) {
    if (!token) throw new BadRequestException('Missing invitation token')
    const i = await this.prisma.enterpriseInvitation.findUnique({ where: { TokenHash: hashToken(token) } })
    if (!i) throw new NotFoundException('This invitation link is invalid')
    const status = effectiveStatus(i)
    if (status !== 'Pending') throw new BadRequestException(`This invitation is ${status.toLowerCase()}`)
    return i
  }

  @Get('verify-invite')
  async verifyInvite(@Query('token') token: string) {
    const i = await this.byToken(token)
    if (!i.LinkClickedAt) await this.prisma.enterpriseInvitation.update({ where: { InvitationID: i.InvitationID }, data: { LinkClickedAt: new Date() } })
    return { success: true, invitation: { email: i.Email, phoneNumber: i.PhoneNumber, enterpriseName: i.EnterpriseNameDraft, expiresAt: i.ExpiresAt } }
  }

  @Post('step1')
  async step1(@Body() b: { token?: string; enterpriseName?: string; password?: string }) {
    const i = await this.byToken(b.token)
    const name = (b.enterpriseName ?? '').trim()
    if (name.length < 2) throw new BadRequestException('Shop name is required')
    const password = assertPassword(b.password)
    await this.prisma.$transaction([
      this.prisma.account.update({ where: { AccountID: i.AccountID }, data: { PasswordHash: await bcrypt.hash(password, 10) } }),
      this.prisma.enterprise.update({ where: { AccountID: i.AccountID }, data: { EnterpriseName: name } }),
      this.prisma.enterpriseInvitation.update({ where: { InvitationID: i.InvitationID }, data: { Step1At: new Date(), EnterpriseNameDraft: name } }),
    ])
    return { success: true }
  }

  @Post('send-otp')
  async sendOtp(@Body() b: { token?: string }) {
    const i = await this.byToken(b.token)
    if (!i.Step1At) throw new BadRequestException('Complete step 1 first')
    const code = await issueOtp(this.prisma, ACTIVATION, i.InvitationID)
    await sendMail({
      to: i.Email,
      subject: 'Your HanalaFood shop verification code',
      html: otpEmail('Verify your email', code, OTP_TTL_MINUTES),
      text: `Your verification code is ${code}`,
    })
    return { success: true }
  }

  @Post('verify-otp')
  async verify(@Body() b: { token?: string; otp?: string }) {
    const i = await this.byToken(b.token)
    await verifyOtp(this.prisma, ACTIVATION, i.InvitationID, (b.otp ?? '').trim())
    await this.prisma.enterpriseInvitation.update({ where: { InvitationID: i.InvitationID }, data: { OtpVerifiedAt: new Date() } })
    return { success: true }
  }

  @Post('step3')
  async step3(@Body() b: { token?: string; address?: string; latitude?: number; longitude?: number; openHours?: string; closeHours?: string; description?: string }) {
    const i = await this.byToken(b.token)
    if (!i.Step1At || !i.OtpVerifiedAt) throw new BadRequestException('Complete the previous steps first')
    if (!b.address?.trim()) throw new BadRequestException('Address is required')
    if (!HH_MM.test(b.openHours ?? '') || !HH_MM.test(b.closeHours ?? '')) throw new BadRequestException('Opening hours must be HH:MM')
    const enterprise = await this.prisma.$transaction(async (tx) => {
      const e = await tx.enterprise.update({
        where: { AccountID: i.AccountID },
        data: {
          Address: b.address!.trim(),
          Latitude: Number.isFinite(b.latitude) ? b.latitude : null,
          Longitude: Number.isFinite(b.longitude) ? b.longitude : null,
          OpenHours: b.openHours!,
          CloseHours: b.closeHours!,
          Description: b.description?.trim() || null,
          IsOpen: true,
        },
      })
      await tx.account.update({ where: { AccountID: i.AccountID }, data: { Status: 'Active' } })
      await tx.enterpriseInvitation.update({ where: { InvitationID: i.InvitationID }, data: { Status: 'Accepted', AcceptedAt: new Date() } })
      return e
    })
    announceRestaurant(this.prisma, enterprise, config.appUrl)
    return { success: true, enterprise: { EnterpriseID: enterprise.EnterpriseID, EnterpriseName: enterprise.EnterpriseName } }
  }
}
