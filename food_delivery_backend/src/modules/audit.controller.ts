/** Admin audit log viewer + CSV export. Entries are written by AuditInterceptor. */
import { Controller, Get, Query, Res } from '@nestjs/common'
import type { Prisma } from '@prisma/client'
import type { Response } from 'express'
import { PrismaService } from '../prisma.service'
import { Auth } from '../common/auth'
import { toInt } from '../common/util'

function where(q: Record<string, string>): Prisma.AuditLogWhereInput {
  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const rangeFrom =
    q.range === 'today' ? startOfToday
    : q.range === 'last7' ? new Date(now.getTime() - 7 * 86400000)
    : q.range === 'last30' ? new Date(now.getTime() - 30 * 86400000)
    : q.from ? new Date(q.from) : undefined
  const rangeTo = q.range === 'custom' || !q.range ? (q.to ? new Date(`${q.to.slice(0, 10)}T23:59:59.999`) : undefined) : undefined
  const search = q.search?.trim()
  return {
    ...(q.user && q.user !== 'all' ? { AccountID: q.user } : {}),
    ...(q.role && q.role !== 'all' ? { Role: q.role } : {}),
    ...(q.module && q.module !== 'all' ? { Module: q.module } : {}),
    ...(q.action && q.action !== 'all' ? { Action: q.action } : {}),
    ...(q.status && q.status !== 'all' ? { Status: q.status } : {}),
    ...(rangeFrom || rangeTo ? { CreatedAt: { ...(rangeFrom ? { gte: rangeFrom } : {}), ...(rangeTo ? { lte: rangeTo } : {}) } } : {}),
    ...(search
      ? { OR: [{ Description: { contains: search } }, { UserLabel: { contains: search } }, { Module: { contains: search } }, { IpAddress: { contains: search } }] }
      : {}),
  }
}

const row = (l: Prisma.AuditLogGetPayload<object>) => ({
  AuditLogID: l.AuditLogID,
  CreatedAt: l.CreatedAt,
  User: l.UserLabel,
  Role: l.Role,
  Module: l.Module,
  Action: l.Action,
  Status: l.Status,
  Description: l.Description,
  IpAddress: l.IpAddress,
})

@Controller('admin/audit-logs')
@Auth('Admin')
export class AuditLogsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@Query() q: Record<string, string>) {
    const page = toInt(q.page, 1)
    const limit = toInt(q.limit, 20, { max: 200 })
    const w = where(q)
    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where: w,
        orderBy: { CreatedAt: q.order === 'asc' ? 'asc' : 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.auditLog.count({ where: w }),
    ])
    return { items: items.map(row), total, page, limit }
  }

  @Get('options')
  async options() {
    const distinct = async (field: 'Role' | 'Module' | 'Action' | 'Status') =>
      (await this.prisma.auditLog.findMany({ distinct: [field], select: { [field]: true } as Record<string, true> }))
        .map((r) => (r as Record<string, string>)[field])
        .sort()
    const users = await this.prisma.auditLog.findMany({ where: { AccountID: { not: null } }, distinct: ['AccountID'], select: { AccountID: true, UserLabel: true } })
    return {
      users: users.map((u) => ({ id: u.AccountID!, label: u.UserLabel })),
      roles: await distinct('Role'),
      modules: await distinct('Module'),
      actions: await distinct('Action'),
      statuses: ['Success', 'Failure'],
      ranges: [
        { id: 'today', label: 'Today' },
        { id: 'last7', label: 'Last 7 days' },
        { id: 'last30', label: 'Last 30 days' },
        { id: 'custom', label: 'Custom' },
      ],
    }
  }

  @Get('export')
  async export(@Query() q: Record<string, string>, @Res() res: Response) {
    const items = await this.prisma.auditLog.findMany({ where: where(q), orderBy: { CreatedAt: q.order === 'asc' ? 'asc' : 'desc' }, take: 10000 })
    // Quote every cell and neutralise spreadsheet formula injection (=, +, -, @)
    const cell = (v: unknown) => {
      let s = String(v ?? '')
      if (/^[=+\-@]/.test(s)) s = `'${s}`
      return `"${s.replace(/"/g, '""')}"`
    }
    const header = ['Time', 'User', 'Role', 'Module', 'Action', 'Status', 'Description', 'IP address']
    const lines = items.map((l) => [l.CreatedAt.toISOString(), l.UserLabel, l.Role, l.Module, l.Action, l.Status, l.Description, l.IpAddress].map(cell).join(','))
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="audit-logs-${new Date().toISOString().slice(0, 10)}.csv"`)
    res.send('﻿' + [header.map(cell).join(','), ...lines].join('\r\n'))
  }
}
