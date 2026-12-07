/**
 * Admin finance settings: commission (on food) and transaction fees (on online payments).
 * All rules live in FeeRule; only one global rule per kind is active at a time.
 */
import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common'
import type { FeeRule, Prisma } from '@prisma/client'
import { PrismaService } from '../prisma.service'
import { Auth, AuthUser, CurrentUser } from '../common/auth'
import { ruleStatus } from '../common/fees'
import { matchesAll, toInt } from '../common/util'

const CHANNEL_LABELS: Record<string, string> = {
  Cash: 'Cash on delivery', CreditCard: 'Credit card', Stripe: 'Stripe', MoMo: 'MoMo', VNPay: 'VNPay', BankTransfer: 'Bank transfer',
}

interface RuleInput {
  ruleName?: string | null
  feeName?: string
  percent?: number
  isActive?: boolean
  effectiveFrom?: string
  effectiveTo?: string | null
}

function parseInput(b: RuleInput, partial: boolean): Prisma.FeeRuleUncheckedUpdateInput {
  const data: Prisma.FeeRuleUncheckedUpdateInput = {}
  if (b.percent !== undefined || !partial) {
    const p = Number(b.percent)
    if (!Number.isFinite(p) || p < 0 || p > 100) throw new BadRequestException('Percent must be between 0 and 100')
    data.Percent = Math.round(p * 100) / 100
  }
  if (b.ruleName !== undefined || b.feeName !== undefined) data.RuleName = (b.feeName ?? b.ruleName)?.toString().trim() || null
  if (typeof b.isActive === 'boolean') data.IsActive = b.isActive
  if (b.effectiveFrom !== undefined) {
    const d = new Date(b.effectiveFrom)
    if (Number.isNaN(d.getTime())) throw new BadRequestException('Invalid effectiveFrom date')
    data.EffectiveFrom = d
  }
  if (b.effectiveTo !== undefined) {
    const d = b.effectiveTo ? new Date(b.effectiveTo) : null
    if (d && Number.isNaN(d.getTime())) throw new BadRequestException('Invalid effectiveTo date')
    data.EffectiveTo = d
  }
  const from = data.EffectiveFrom as Date | undefined
  const to = data.EffectiveTo as Date | null | undefined
  if (from && to && to <= from) throw new BadRequestException('effectiveTo must be after effectiveFrom')
  return data
}

const base = (r: FeeRule) => ({
  RuleName: r.RuleName,
  IsActive: r.IsActive,
  ActivatedAt: r.ActivatedAt,
  ExpiredAt: r.ExpiredAt,
  EffectiveFrom: r.EffectiveFrom,
  EffectiveTo: r.EffectiveTo,
  CreatedAt: r.CreatedAt,
  UpdatedAt: r.UpdatedAt ?? r.CreatedAt,
  UpdatedByLabel: r.UpdatedByLabel,
  Status: ruleStatus(r),
})

/** Shared logic for the two "global rule" families. */
class GlobalRules {
  constructor(private readonly prisma: PrismaService, private readonly kind: string, private readonly pctKey: 'CommissionPercent' | 'RatePercent') {}

  item(r: FeeRule) {
    return { RuleID: r.RuleID, [this.pctKey]: r.Percent, ...base(r) }
  }

  async current() {
    return this.prisma.feeRule.findFirst({ where: { Kind: this.kind, IsActive: true }, orderBy: { ActivatedAt: 'desc' } })
  }

  /** Activating one global rule retires the others. */
  async activate(tx: Prisma.TransactionClient, id: string) {
    const now = new Date()
    await tx.feeRule.updateMany({ where: { Kind: this.kind, IsActive: true, RuleID: { not: id } }, data: { IsActive: false, ExpiredAt: now } })
    return tx.feeRule.update({ where: { RuleID: id }, data: { IsActive: true, ActivatedAt: now, ExpiredAt: null } })
  }

  async create(user: AuthUser, b: RuleInput) {
    const data = parseInput(b, false)
    return this.prisma.$transaction(async (tx) => {
      const r = await tx.feeRule.create({
        data: {
          Kind: this.kind,
          Percent: data.Percent as number,
          RuleName: (data.RuleName as string | null | undefined) ?? null,
          EffectiveFrom: (data.EffectiveFrom as Date | undefined) ?? new Date(),
          EffectiveTo: (data.EffectiveTo as Date | null | undefined) ?? null,
          IsActive: false,
          UpdatedByLabel: user.username,
        },
      })
      return b.isActive === false ? r : this.activate(tx, r.RuleID)
    })
  }

  async get(id: string) {
    const r = await this.prisma.feeRule.findFirst({ where: { RuleID: id, Kind: this.kind } })
    if (!r) throw new NotFoundException('Rule not found')
    return r
  }

  async update(user: AuthUser, id: string, b: RuleInput) {
    await this.get(id)
    const data = parseInput(b, true)
    const wantsActive = data.IsActive === true
    delete data.IsActive
    return this.prisma.$transaction(async (tx) => {
      let r = await tx.feeRule.update({ where: { RuleID: id }, data: { ...data, UpdatedByLabel: user.username } })
      if (wantsActive) r = await this.activate(tx, id)
      else if (b.isActive === false) r = await tx.feeRule.update({ where: { RuleID: id }, data: { IsActive: false, ExpiredAt: new Date() } })
      return r
    })
  }
}

function filterRows<T extends FeeRule>(rows: T[], q: Record<string, string>, text: (r: T) => string[]) {
  const from = q.effectiveFrom ? new Date(q.effectiveFrom) : null
  const to = q.effectiveTo ? new Date(q.effectiveTo) : null
  return rows
    .filter((r) => !q.status || ruleStatus(r) === q.status)
    .filter((r) => q.isActive === undefined || String(r.IsActive) === q.isActive)
    .filter((r) => !from || r.EffectiveFrom >= from)
    .filter((r) => !to || r.EffectiveFrom <= to)
    .filter((r) => matchesAll(q.search, ...text(r)))
}

function paginate<T>(items: T[], q: Record<string, string>) {
  const page = toInt(q.page, 1)
  const pageSize = toInt(q.pageSize, 20, { max: 200 })
  return { items: items.slice((page - 1) * pageSize, page * pageSize), total: items.length, page, pageSize }
}

// ---------------------------------------------------------------------------
// Commission
// ---------------------------------------------------------------------------

@Controller('admin/finance/commission-fees')
@Auth('Admin')
export class CommissionFeesController {
  private readonly global: GlobalRules
  constructor(private readonly prisma: PrismaService) {
    this.global = new GlobalRules(prisma, 'CommissionGlobal', 'CommissionPercent')
  }

  @Get('global')
  async getGlobal() {
    const r = await this.global.current()
    if (!r) throw new NotFoundException('No global commission rule yet')
    return { DefaultID: r.RuleID, CommissionPercent: r.Percent, ...base(r) }
  }

  @Patch('global')
  async setGlobal(@CurrentUser() user: AuthUser, @Body() b: RuleInput & { commissionPercent?: number }) {
    const r = await this.global.create(user, { ...b, percent: b.commissionPercent })
    return { success: true, DefaultID: r.RuleID, CommissionPercent: r.Percent }
  }

  @Get('global-rules')
  async listGlobal() {
    const rows = await this.prisma.feeRule.findMany({ where: { Kind: 'CommissionGlobal' }, orderBy: { CreatedAt: 'desc' } })
    return { items: rows.map((r) => this.global.item(r)) }
  }

  @Get('global-rules/:id')
  async getGlobalRule(@Param('id') id: string) {
    return { success: true, item: this.global.item(await this.global.get(id)) }
  }

  @Patch('global-rules/:id')
  async updateGlobalRule(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() b: RuleInput & { commissionPercent?: number }) {
    return { success: true, item: this.global.item(await this.global.update(user, id, { ...b, percent: b.commissionPercent })) }
  }

  @Patch('global-rules/:id/activate')
  async activateGlobalRule(@Param('id') id: string) {
    await this.global.get(id)
    return { success: true, item: this.global.item(await this.prisma.$transaction((tx) => this.global.activate(tx, id))) }
  }

  private categoryItem(r: FeeRule, names: Map<string, string>) {
    return {
      CommissionDefaultID: r.RuleID,
      FoodCategoryID: r.FoodCategoryID ?? '',
      CategoryName: names.get(r.FoodCategoryID ?? '') ?? '—',
      CommissionPercent: r.Percent,
      ...base(r),
    }
  }

  private async categoryNames() {
    const cats = await this.prisma.foodCategory.findMany()
    return new Map(cats.map((c) => [c.CategoryID, c.CategoryName]))
  }

  @Get('category-rules')
  async listCategory(@Query() q: Record<string, string>) {
    const names = await this.categoryNames()
    const rows = await this.prisma.feeRule.findMany({
      where: { Kind: 'CommissionCategory', ...(q.foodCategoryId ? { FoodCategoryID: q.foodCategoryId } : {}) },
      orderBy: { CreatedAt: 'desc' },
    })
    const items = filterRows(rows, q, (r) => [r.RuleName ?? '', names.get(r.FoodCategoryID ?? '') ?? '']).map((r) => this.categoryItem(r, names))
    return paginate(items, q)
  }

  @Get('category-rules/:id')
  async getCategory(@Param('id') id: string) {
    const r = await this.prisma.feeRule.findFirst({ where: { RuleID: id, Kind: 'CommissionCategory' } })
    if (!r) throw new NotFoundException('Rule not found')
    return this.categoryItem(r, await this.categoryNames())
  }

  @Post('category-rules')
  async createCategory(@CurrentUser() user: AuthUser, @Body() b: RuleInput & { foodCategoryId?: string; commissionPercent?: number }) {
    if (!b.foodCategoryId || !(await this.prisma.foodCategory.findUnique({ where: { CategoryID: b.foodCategoryId } }))) {
      throw new BadRequestException('Food category not found')
    }
    const data = parseInput({ ...b, percent: b.commissionPercent }, false)
    const r = await this.prisma.feeRule.create({
      data: {
        Kind: 'CommissionCategory',
        FoodCategoryID: b.foodCategoryId,
        Percent: data.Percent as number,
        RuleName: (data.RuleName as string | null | undefined) ?? null,
        IsActive: b.isActive !== false,
        ActivatedAt: b.isActive !== false ? new Date() : null,
        EffectiveFrom: (data.EffectiveFrom as Date | undefined) ?? new Date(),
        EffectiveTo: (data.EffectiveTo as Date | null | undefined) ?? null,
        UpdatedByLabel: user.username,
      },
    })
    return { success: true, item: this.categoryItem(r, await this.categoryNames()) }
  }

  @Patch('category-rules/:id')
  async updateCategory(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() b: RuleInput & { foodCategoryId?: string; commissionPercent?: number }) {
    const existing = await this.prisma.feeRule.findFirst({ where: { RuleID: id, Kind: 'CommissionCategory' } })
    if (!existing) throw new NotFoundException('Rule not found')
    const data = parseInput({ ...b, percent: b.commissionPercent }, true)
    if (b.foodCategoryId) data.FoodCategoryID = b.foodCategoryId
    if (data.IsActive === true && !existing.IsActive) data.ActivatedAt = new Date()
    if (data.IsActive === false && existing.IsActive) data.ExpiredAt = new Date()
    const r = await this.prisma.feeRule.update({ where: { RuleID: id }, data: { ...data, UpdatedByLabel: user.username } })
    return { success: true, item: this.categoryItem(r, await this.categoryNames()) }
  }
}

// ---------------------------------------------------------------------------
// Transaction fees
// ---------------------------------------------------------------------------

@Controller('admin/finance/transaction-fees')
@Auth('Admin')
export class TransactionFeesController {
  private readonly global: GlobalRules
  constructor(private readonly prisma: PrismaService) {
    this.global = new GlobalRules(prisma, 'TransactionGlobal', 'RatePercent')
  }

  @Get('global')
  async getGlobal() {
    const r = await this.global.current()
    if (!r) throw new NotFoundException('No global transaction fee rule yet')
    return { DefaultID: r.RuleID, RatePercent: r.Percent, ...base(r) }
  }

  @Patch('global')
  async setGlobal(@CurrentUser() user: AuthUser, @Body() b: RuleInput & { ratePercent?: number }) {
    const r = await this.global.create(user, { ...b, percent: b.ratePercent })
    return { success: true, DefaultID: r.RuleID, RatePercent: r.Percent }
  }

  @Get('global-rules')
  async listGlobal() {
    const rows = await this.prisma.feeRule.findMany({ where: { Kind: 'TransactionGlobal' }, orderBy: { CreatedAt: 'desc' } })
    return { items: rows.map((r) => this.global.item(r)) }
  }

  @Get('global-rules/:id')
  async getGlobalRule(@Param('id') id: string) {
    return { success: true, item: this.global.item(await this.global.get(id)) }
  }

  @Patch('global-rules/:id')
  async updateGlobalRule(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() b: RuleInput & { ratePercent?: number }) {
    return { success: true, item: this.global.item(await this.global.update(user, id, { ...b, percent: b.ratePercent })) }
  }

  @Patch('global-rules/:id/activate')
  async activateGlobalRule(@Param('id') id: string) {
    await this.global.get(id)
    return { success: true, item: this.global.item(await this.prisma.$transaction((tx) => this.global.activate(tx, id))) }
  }

  private channelItem(r: FeeRule) {
    return {
      FeeID: r.RuleID,
      FeeName: r.RuleName ?? '',
      PaymentMethod: r.PaymentMethod ?? '',
      PaymentProviderCode: r.PaymentProviderCode,
      PaymentChannelLabel: CHANNEL_LABELS[r.PaymentMethod ?? ''] ?? r.PaymentMethod ?? '',
      RatePercent: r.Percent,
      ...base(r),
    }
  }

  @Get('channel-rules')
  async listChannel(@Query() q: Record<string, string>) {
    const rows = await this.prisma.feeRule.findMany({
      where: { Kind: 'TransactionChannel', ...(q.paymentChannel ? { PaymentMethod: q.paymentChannel } : {}) },
      orderBy: { CreatedAt: 'desc' },
    })
    return paginate(filterRows(rows, q, (r) => [r.RuleName ?? '', r.PaymentMethod ?? '']).map((r) => this.channelItem(r)), q)
  }

  @Get('channel-rules/:id')
  async getChannel(@Param('id') id: string) {
    const r = await this.prisma.feeRule.findFirst({ where: { RuleID: id, Kind: 'TransactionChannel' } })
    if (!r) throw new NotFoundException('Rule not found')
    return this.channelItem(r)
  }

  @Post('channel-rules')
  async createChannel(@CurrentUser() user: AuthUser, @Body() b: RuleInput & { paymentChannel?: string; ratePercent?: number }) {
    if (!b.paymentChannel || !CHANNEL_LABELS[b.paymentChannel]) throw new BadRequestException(`paymentChannel must be one of ${Object.keys(CHANNEL_LABELS).join(', ')}`)
    if (!b.feeName?.trim()) throw new BadRequestException('feeName is required')
    const data = parseInput({ ...b, percent: b.ratePercent }, false)
    const r = await this.prisma.feeRule.create({
      data: {
        Kind: 'TransactionChannel',
        PaymentMethod: b.paymentChannel,
        Percent: data.Percent as number,
        RuleName: b.feeName.trim(),
        IsActive: b.isActive !== false,
        ActivatedAt: b.isActive !== false ? new Date() : null,
        EffectiveFrom: (data.EffectiveFrom as Date | undefined) ?? new Date(),
        EffectiveTo: (data.EffectiveTo as Date | null | undefined) ?? null,
        UpdatedByLabel: user.username,
      },
    })
    return { success: true, item: this.channelItem(r) }
  }

  @Patch('channel-rules/:id')
  async updateChannel(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() b: RuleInput & { paymentChannel?: string; ratePercent?: number }) {
    const existing = await this.prisma.feeRule.findFirst({ where: { RuleID: id, Kind: 'TransactionChannel' } })
    if (!existing) throw new NotFoundException('Rule not found')
    const data = parseInput({ ...b, percent: b.ratePercent }, true)
    if (b.paymentChannel) {
      if (!CHANNEL_LABELS[b.paymentChannel]) throw new BadRequestException('Unknown payment channel')
      data.PaymentMethod = b.paymentChannel
    }
    if (data.IsActive === true && !existing.IsActive) data.ActivatedAt = new Date()
    if (data.IsActive === false && existing.IsActive) data.ExpiredAt = new Date()
    const r = await this.prisma.feeRule.update({ where: { RuleID: id }, data: { ...data, UpdatedByLabel: user.username } })
    return { success: true, item: this.channelItem(r) }
  }
}
