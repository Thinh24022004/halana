/** Admin RBAC: permission catalog, roles, admin staff accounts. */
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common'
import bcrypt from 'bcryptjs'
import { PrismaService } from '../prisma.service'
import { addressProblem, assertEmail, assertPassword, assertPhone, check, shopNameProblem, usernameProblem } from '../common/validation'
import { Auth, AuthUser, CurrentUser } from '../common/auth'
import { ALL_PERMISSIONS, PERMISSION_MODULES, adminPermissions, parsePermissions } from '../common/permissions'

function cleanPermissions(input: unknown): string[] {
  if (!Array.isArray(input)) throw new BadRequestException('permissions must be an array')
  const unknown = input.filter((p) => !ALL_PERMISSIONS.includes(p as string))
  if (unknown.length) throw new BadRequestException(`Unknown permissions: ${unknown.join(', ')}`)
  const set = new Set(input as string[])
  // manage implies view
  for (const p of [...set]) if (p.endsWith('.manage')) set.add(p.replace(/\.manage$/, '.view'))
  return ALL_PERMISSIONS.filter((p) => set.has(p))
}

@Controller('admin')
@Auth('Admin')
export class AdminAccessController {
  constructor(private readonly prisma: PrismaService) {}

  /** What the signed-in admin may do (used to hide sidebar items). */
  @Get('me/permissions')
  async myPermissions(@CurrentUser() user: AuthUser) {
    const p = await adminPermissions(this.prisma, user.accountId)
    return { fullAccess: p.full, roleName: p.roleName, permissions: p.permissions }
  }

  @Get('permissions')
  catalog() {
    return {
      modules: PERMISSION_MODULES.map((m) => ({
        key: m.key,
        label: m.label,
        description: m.description,
        permissions: [
          { key: `${m.key}.view`, label: 'View' },
          ...('manage' in m && m.manage === false ? [] : [{ key: `${m.key}.manage`, label: 'Manage' }]),
        ],
      })),
    }
  }

  // ----------------------------- Roles -------------------------------------

  private async roleRows() {
    const roles = await this.prisma.adminRole.findMany({
      include: { _count: { select: { accounts: true } } },
      orderBy: [{ IsSystem: 'desc' }, { Name: 'asc' }],
    })
    return roles.map((r) => ({
      id: r.RoleID,
      name: r.Name,
      description: r.Description,
      isSystem: r.IsSystem,
      permissions: r.IsSystem ? ALL_PERMISSIONS : parsePermissions(r.Permissions),
      memberCount: r._count.accounts,
      createdAt: r.CreatedAt,
      updatedAt: r.UpdatedAt,
    }))
  }

  @Get('roles')
  async roles() {
    return { roles: await this.roleRows() }
  }

  @Post('roles')
  async createRole(@Body() b: { name?: string; description?: string; permissions?: string[] }) {
    const name = (b.name ?? '').trim()
    if (name.length < 2) throw new BadRequestException('Role name is required')
    if (await this.prisma.adminRole.findUnique({ where: { Name: name } })) throw new ConflictException('A role with this name already exists')
    const r = await this.prisma.adminRole.create({
      data: { Name: name, Description: b.description?.trim() || null, Permissions: JSON.stringify(cleanPermissions(b.permissions ?? [])) },
    })
    return { success: true, id: r.RoleID }
  }

  @Patch('roles/:id')
  async updateRole(@Param('id') id: string, @Body() b: { name?: string; description?: string; permissions?: string[] }) {
    const r = await this.prisma.adminRole.findUnique({ where: { RoleID: id } })
    if (!r) throw new NotFoundException('Role not found')
    if (r.IsSystem) throw new BadRequestException('The Super Admin role cannot be changed')
    const name = b.name?.trim()
    if (name !== undefined) {
      if (name.length < 2) throw new BadRequestException('Role name is required')
      const clash = await this.prisma.adminRole.findUnique({ where: { Name: name } })
      if (clash && clash.RoleID !== id) throw new ConflictException('A role with this name already exists')
    }
    await this.prisma.adminRole.update({
      where: { RoleID: id },
      data: {
        ...(name ? { Name: name } : {}),
        ...(b.description !== undefined ? { Description: b.description?.trim() || null } : {}),
        ...(b.permissions !== undefined ? { Permissions: JSON.stringify(cleanPermissions(b.permissions)) } : {}),
      },
    })
    return { success: true }
  }

  @Delete('roles/:id')
  async deleteRole(@Param('id') id: string) {
    const r = await this.prisma.adminRole.findUnique({ where: { RoleID: id }, include: { _count: { select: { accounts: true } } } })
    if (!r) throw new NotFoundException('Role not found')
    if (r.IsSystem) throw new BadRequestException('The Super Admin role cannot be deleted')
    if (r._count.accounts > 0) throw new BadRequestException(`Move the ${r._count.accounts} staff member(s) to another role first`)
    await this.prisma.adminRole.delete({ where: { RoleID: id } })
    return { success: true }
  }

  // ----------------------------- Staff -------------------------------------

  @Get('staff')
  async staff() {
    const rows = await this.prisma.account.findMany({ where: { Role: 'Admin' }, include: { adminRole: true }, orderBy: { CreatedAt: 'asc' } })
    return {
      staff: rows.map((a) => ({
        id: a.AccountID,
        username: a.Username,
        email: a.Email,
        status: a.Status,
        roleId: a.AdminRoleID,
        roleName: a.adminRole?.Name ?? 'Super Admin',
        fullAccess: !a.adminRole || a.adminRole.IsSystem,
        createdAt: a.CreatedAt,
      })),
    }
  }

  @Post('staff')
  async createStaff(@Body() b: { username?: string; email?: string; password?: string; roleId?: string }) {
    const username = (b.username ?? '').trim()
    const email = (b.email ?? '').trim().toLowerCase()
    check(usernameProblem(username), 'username')
    assertEmail(email)
    const password = assertPassword(b.password)
    if (!b.roleId || !(await this.prisma.adminRole.findUnique({ where: { RoleID: b.roleId } }))) throw new BadRequestException('Choose a role')
    if (await this.prisma.account.findFirst({ where: { OR: [{ Username: username }, { Email: email }] } })) {
      throw new ConflictException('Username or email is already in use')
    }
    const a = await this.prisma.account.create({
      data: { Username: username, Email: email, PasswordHash: await bcrypt.hash(password, 10), Role: 'Admin', AdminRoleID: b.roleId },
    })
    return { success: true, id: a.AccountID }
  }

  /** Change a staff member's role or lock/unlock them. Always keeps one active full-access admin. */
  @Patch('staff/:id')
  async updateStaff(@CurrentUser() me: AuthUser, @Param('id') id: string, @Body() b: { roleId?: string; status?: string }) {
    const a = await this.prisma.account.findFirst({ where: { AccountID: id, Role: 'Admin' }, include: { adminRole: true } })
    if (!a) throw new NotFoundException('Staff member not found')
    if (b.status !== undefined && b.status !== 'Active' && b.status !== 'Inactive') throw new BadRequestException('status must be Active or Inactive')
    const role = b.roleId ? await this.prisma.adminRole.findUnique({ where: { RoleID: b.roleId } }) : undefined
    if (b.roleId && !role) throw new BadRequestException('Role not found')
    if (id === me.accountId && (b.status === 'Inactive' || (role && !role.IsSystem))) {
      throw new BadRequestException("You can't lock yourself or remove your own full access")
    }

    const willBeFull = role !== undefined ? !!role?.IsSystem : !a.adminRole || a.adminRole.IsSystem
    const willBeActive = (b.status ?? a.Status) === 'Active'
    if (!(willBeFull && willBeActive)) {
      const others = await this.prisma.account.count({
        where: { Role: 'Admin', Status: 'Active', AccountID: { not: id }, OR: [{ AdminRoleID: null }, { adminRole: { IsSystem: true } }] },
      })
      if (others === 0) throw new BadRequestException('At least one active Super Admin must remain')
    }

    await this.prisma.account.update({
      where: { AccountID: id },
      data: { ...(role ? { AdminRoleID: role.RoleID } : {}), ...(b.status ? { Status: b.status } : {}) },
    })
    if (b.status === 'Inactive') {
      await this.prisma.refreshToken.updateMany({ where: { AccountID: id, RevokedAt: null }, data: { RevokedAt: new Date() } })
    }
    return { success: true }
  }
}
