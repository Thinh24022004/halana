/** Support tickets: customers/enterprises open them, admins claim, reply and close them. */
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common'
import type { Prisma } from '@prisma/client'
import { PrismaService } from '../prisma.service'
import { Auth, AuthUser, CurrentUser } from '../common/auth'
import { layout, sendMail, escapeHtml } from '../common/mailer'

const STATUSES = ['Pending', 'InProgress', 'Resolved', 'Closed']
const TICKET_INCLUDE = { messages: { orderBy: { CreatedAt: 'asc' } } } satisfies Prisma.SupportTicketInclude
type TicketRow = Prisma.SupportTicketGetPayload<{ include: typeof TICKET_INCLUDE }>

async function names(prisma: PrismaService, ids: Array<string | null | undefined>) {
  const list = [...new Set(ids.filter((x): x is string => !!x))]
  const rows = await prisma.account.findMany({ where: { AccountID: { in: list } }, select: { AccountID: true, Username: true, Email: true } })
  return new Map(rows.map((r) => [r.AccountID, r]))
}

function serialize(t: TicketRow, who: Map<string, { Username: string; Email: string }>) {
  const lastStaff = [...t.messages].reverse().find((m) => m.SenderRole === 'Admin')
  return {
    id: t.TicketID,
    subject: t.Subject,
    description: t.Description,
    status: t.Status,
    category: t.Category,
    sentAt: t.CreatedAt,
    updatedAt: t.UpdatedAt,
    replyMessage: lastStaff?.Body ?? null,
    hasReply: !!lastStaff,
    assignedTo: t.AssignedAdminID ? who.get(t.AssignedAdminID)?.Username ?? 'Admin' : null,
    assignedAdminId: t.AssignedAdminID,
    requesterUsername: who.get(t.AccountID)?.Username ?? '',
    requesterEmail: who.get(t.AccountID)?.Email ?? '',
    messages: t.messages.map((m) => ({
      id: m.MessageID,
      sender: m.SenderRole === 'Admin' ? 'Support' : who.get(m.SenderAccountID)?.Username ?? 'You',
      body: m.Body,
      createdAt: m.CreatedAt,
    })),
  }
}

// ---------------------------------------------------------------------------
// Customer / enterprise side
// ---------------------------------------------------------------------------

@Controller('support/tickets')
@Auth('Customer', 'Enterprise')
export class SupportController {
  constructor(private readonly prisma: PrismaService) {}

  private async own(user: AuthUser, id: string) {
    const t = await this.prisma.supportTicket.findFirst({ where: { TicketID: id, AccountID: user.accountId }, include: TICKET_INCLUDE })
    if (!t) throw new NotFoundException('Ticket not found')
    return t
  }

  @Get()
  async list(@CurrentUser() user: AuthUser, @Query('status') status?: string) {
    const rows = await this.prisma.supportTicket.findMany({
      where: { AccountID: user.accountId, ...(status && status !== 'all' ? { Status: status } : {}) },
      include: TICKET_INCLUDE,
      orderBy: { CreatedAt: 'desc' },
    })
    const who = await names(this.prisma, rows.flatMap((t) => [t.AccountID, t.AssignedAdminID]))
    return {
      tickets: rows.map((t) => {
        const s = serialize(t, who)
        return { id: s.id, subject: s.subject, status: s.status, category: s.category, sentAt: s.sentAt, hasReply: s.hasReply, assignedTo: s.assignedTo }
      }),
    }
  }

  @Get(':id')
  async detail(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const t = await this.own(user, id)
    const s = serialize(t, await names(this.prisma, [t.AccountID, t.AssignedAdminID, ...t.messages.map((m) => m.SenderAccountID)]))
    const { requesterEmail: _e, requesterUsername: _u, assignedAdminId: _a, ...ticket } = s
    return { ticket }
  }

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() b: { subject?: string; description?: string; category?: string }) {
    const subject = (b.subject ?? '').trim()
    const description = (b.description ?? '').trim()
    if (subject.length < 3) throw new BadRequestException('Subject must be at least 3 characters')
    if (description.length < 10) throw new BadRequestException('Please describe the problem (at least 10 characters)')
    const t = await this.prisma.supportTicket.create({
      data: { AccountID: user.accountId, Subject: subject.slice(0, 200), Description: description.slice(0, 5000), Category: b.category?.trim() || 'General' },
    })
    return { ticketId: t.TicketID }
  }

  /** Only editable while nobody has picked it up yet. */
  @Patch(':id')
  async update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() b: { subject?: string; description?: string; category?: string }) {
    const t = await this.own(user, id)
    if (t.Status !== 'Pending') throw new BadRequestException('This ticket is already being handled and can no longer be edited')
    await this.prisma.supportTicket.update({
      where: { TicketID: id },
      data: {
        ...(b.subject?.trim() ? { Subject: b.subject.trim().slice(0, 200) } : {}),
        ...(b.description?.trim() ? { Description: b.description.trim().slice(0, 5000) } : {}),
        ...(b.category?.trim() ? { Category: b.category.trim() } : {}),
      },
    })
    return { success: true }
  }

  @Delete(':id')
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const t = await this.own(user, id)
    if (t.Status === 'InProgress') throw new BadRequestException('A ticket being handled cannot be deleted')
    await this.prisma.supportTicket.delete({ where: { TicketID: id } })
    return { success: true }
  }
}

// ---------------------------------------------------------------------------
// Admin side
// ---------------------------------------------------------------------------

@Controller('admin/support/tickets')
@Auth('Admin')
export class AdminSupportController {
  constructor(private readonly prisma: PrismaService) {}

  private async get(id: string) {
    const t = await this.prisma.supportTicket.findUnique({ where: { TicketID: id }, include: TICKET_INCLUDE })
    if (!t) throw new NotFoundException('Ticket not found')
    return t
  }

  @Get()
  async list(@Query() q: Record<string, string>) {
    const rows = await this.prisma.supportTicket.findMany({
      where: {
        ...(q.status && q.status !== 'all' ? { Status: q.status } : {}),
        ...(q.category && q.category !== 'all' ? { Category: q.category } : {}),
        ...(q.from || q.to
          ? { CreatedAt: { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(`${q.to.slice(0, 10)}T23:59:59.999`) } : {}) } }
          : {}),
      },
      include: TICKET_INCLUDE,
      orderBy: { CreatedAt: 'desc' },
    })
    const who = await names(this.prisma, rows.flatMap((t) => [t.AccountID, t.AssignedAdminID]))
    return {
      tickets: rows.map((t) => {
        const s = serialize(t, who)
        return {
          id: s.id, subject: s.subject, status: s.status, category: s.category, sentAt: s.sentAt,
          requesterEmail: s.requesterEmail, requesterUsername: s.requesterUsername, assignedTo: s.assignedTo, hasReply: s.hasReply,
        }
      }),
    }
  }

  @Get(':id')
  async detail(@Param('id') id: string) {
    const t = await this.get(id)
    return { ticket: serialize(t, await names(this.prisma, [t.AccountID, t.AssignedAdminID, ...t.messages.map((m) => m.SenderAccountID)])) }
  }

  @Post(':id/claim')
  async claim(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const t = await this.get(id)
    if (t.AssignedAdminID && t.AssignedAdminID !== user.accountId) throw new ForbiddenException('Another admin is already handling this ticket')
    await this.prisma.supportTicket.update({
      where: { TicketID: id },
      data: { AssignedAdminID: user.accountId, ...(t.Status === 'Pending' ? { Status: 'InProgress' } : {}) },
    })
    return { success: true }
  }

  @Post(':id/reply')
  async reply(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() b: { message?: string }) {
    const t = await this.get(id)
    const message = (b.message ?? '').trim()
    if (!message) throw new BadRequestException('Reply message is required')
    if (t.Status === 'Closed') throw new BadRequestException('This ticket is closed')
    if (t.AssignedAdminID && t.AssignedAdminID !== user.accountId) throw new ForbiddenException('Another admin is handling this ticket')
    await this.prisma.$transaction([
      this.prisma.supportMessage.create({ data: { TicketID: id, SenderAccountID: user.accountId, SenderRole: 'Admin', Body: message.slice(0, 5000) } }),
      this.prisma.supportTicket.update({
        where: { TicketID: id },
        data: { AssignedAdminID: user.accountId, ...(t.Status === 'Pending' ? { Status: 'InProgress' } : {}) },
      }),
    ])
    const requester = await this.prisma.account.findUnique({ where: { AccountID: t.AccountID } })
    if (requester) {
      await sendMail({
        to: requester.Email,
        subject: `Re: ${t.Subject}`,
        html: layout('Our support team replied', `<p>${escapeHtml(message).replace(/\n/g, '<br>')}</p>`),
      }).catch((e) => console.error('[support] reply email failed', e))
    }
    return { success: true }
  }

  @Patch(':id/status')
  async status(@Param('id') id: string, @Body() b: { status?: string }) {
    await this.get(id)
    if (!STATUSES.includes(b.status ?? '')) throw new BadRequestException(`status must be one of ${STATUSES.join(', ')}`)
    await this.prisma.supportTicket.update({ where: { TicketID: id }, data: { Status: b.status } })
    return { success: true }
  }
}
