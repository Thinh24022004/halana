'use client'
import React from 'react'
import { ShieldCheck, Plus, Pencil, Trash2, Users, Lock, UserPlus, Crown } from 'lucide-react'
import AdminPageHeader, { adminPrimaryButton } from '@/components/admin/shared/AdminPageHeader'
import {
  Field, LoadingBlock, Modal, Pill, Toggle, adminCard, adminDangerButton, adminInput, adminSecondaryButton, errorMessage, fmtDate,
} from '@/components/admin/shared/admin-ui'
import PermissionChecklist from './PermissionChecklist'
import { useToast } from '@/contexts/toast-context'
import { useAdminPermissions } from '@/hooks/use-admin-permissions'
import {
  can, createRole, createStaff, deleteRole, fetchPermissionCatalog, fetchRoles, fetchStaff, updateRole, updateStaff,
  type AdminRole, type AdminStaff, type PermissionModule,
} from '@/services/admin-access.service'

type RoleForm = { id?: string; name: string; description: string; permissions: string[] }
const EMPTY_ROLE: RoleForm = { name: '', description: '', permissions: [] }

export default function RolesAdminPage() {
  const { showToast } = useToast()
  const { perms } = useAdminPermissions()
  const canManage = can(perms, 'access.manage')

  const [roles, setRoles] = React.useState<AdminRole[]>([])
  const [staff, setStaff] = React.useState<AdminStaff[]>([])
  const [modules, setModules] = React.useState<PermissionModule[]>([])
  const [loading, setLoading] = React.useState(true)
  const [roleForm, setRoleForm] = React.useState<RoleForm | null>(null)
  const [confirmDelete, setConfirmDelete] = React.useState<AdminRole | null>(null)
  const [staffForm, setStaffForm] = React.useState<{ username: string; email: string; password: string; roleId: string } | null>(null)
  const [busy, setBusy] = React.useState(false)

  const load = React.useCallback(async () => {
    try {
      const [r, s, c] = await Promise.all([fetchRoles(), fetchStaff(), fetchPermissionCatalog()])
      setRoles(r.roles)
      setStaff(s.staff)
      setModules(c.modules)
    } catch (e) {
      showToast(errorMessage(e, 'Failed to load roles'), 'error')
    } finally {
      setLoading(false)
    }
  }, [showToast])
  React.useEffect(() => { void load() }, [load])

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true)
    try {
      await fn()
      showToast(done, 'success')
      await load()
      return true
    } catch (e) {
      showToast(errorMessage(e), 'error')
      return false
    } finally {
      setBusy(false)
    }
  }

  const saveRole = async () => {
    if (!roleForm) return
    const body = { name: roleForm.name.trim(), description: roleForm.description.trim(), permissions: roleForm.permissions }
    const ok = await run(() => (roleForm.id ? updateRole(roleForm.id, body) : createRole(body)), roleForm.id ? 'Role updated' : 'Role created')
    if (ok) setRoleForm(null)
  }

  const saveStaff = async () => {
    if (!staffForm) return
    const ok = await run(() => createStaff(staffForm), `Staff account "${staffForm.username}" created`)
    if (ok) setStaffForm(null)
  }

  if (loading) return <LoadingBlock label="Loading roles…" />

  return (
    <div className="space-y-6">
      <AdminPageHeader
        icon={<ShieldCheck className="h-6 w-6" />}
        title="Roles &"
        highlight="Staff"
        subtitle="Group permissions into roles and decide what each admin staff member can do."
        actions={
          canManage ? (
            <>
              <button type="button" className={adminSecondaryButton} onClick={() => setStaffForm({ username: '', email: '', password: '', roleId: roles.find((r) => !r.isSystem)?.id ?? roles[0]?.id ?? '' })}>
                <UserPlus className="h-4 w-4" /> Add staff
              </button>
              <button type="button" className={adminPrimaryButton} onClick={() => setRoleForm({ ...EMPTY_ROLE })}>
                <Plus className="h-4 w-4" /> New role
              </button>
            </>
          ) : null
        }
      />

      {/* Roles */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {roles.map((r) => (
          <div key={r.id} className={`${adminCard} flex flex-col p-5`}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${r.isSystem ? 'bg-orange-500 text-white' : 'bg-orange-50 text-orange-500'}`}>
                  {r.isSystem ? <Crown className="h-5 w-5" /> : <ShieldCheck className="h-5 w-5" />}
                </span>
                <div>
                  <div className="font-bold text-gray-900">{r.name}</div>
                  <div className="text-xs text-gray-500">{r.description || 'No description'}</div>
                </div>
              </div>
              {r.isSystem ? <Pill tone="orange"><Lock className="mr-1 h-3 w-3" />System</Pill> : null}
            </div>
            <div className="mt-4 flex items-center gap-4 text-sm text-gray-600">
              <span className="inline-flex items-center gap-1.5"><Users className="h-4 w-4 text-gray-400" />{r.memberCount} member{r.memberCount === 1 ? '' : 's'}</span>
              <span>{r.isSystem ? 'All permissions' : `${r.permissions.length} permission${r.permissions.length === 1 ? '' : 's'}`}</span>
            </div>
            {!r.isSystem ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {modules
                  .filter((m) => r.permissions.some((p) => p.startsWith(`${m.key}.`)))
                  .map((m) => (
                    <Pill key={m.key} tone={r.permissions.includes(`${m.key}.manage`) ? 'orange' : 'gray'}>
                      {m.label}{r.permissions.includes(`${m.key}.manage`) ? '' : ' (view)'}
                    </Pill>
                  ))}
              </div>
            ) : null}
            {canManage && !r.isSystem ? (
              <div className="mt-auto flex gap-2 pt-4">
                <button type="button" className={adminSecondaryButton} onClick={() => setRoleForm({ id: r.id, name: r.name, description: r.description ?? '', permissions: r.permissions })}>
                  <Pencil className="h-4 w-4" /> Edit
                </button>
                <button type="button" className={`${adminSecondaryButton} hover:!border-red-300 hover:!text-red-600`} onClick={() => setConfirmDelete(r)}>
                  <Trash2 className="h-4 w-4" /> Delete
                </button>
              </div>
            ) : null}
          </div>
        ))}
      </div>

      {/* Staff */}
      <div className={`${adminCard} overflow-hidden`}>
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <div>
            <h3 className="font-bold text-gray-900">Admin staff</h3>
            <p className="text-xs text-gray-500">Accounts that can sign in to this console</p>
          </div>
          <Pill tone="gray">{staff.length} account{staff.length === 1 ? '' : 's'}</Pill>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-orange-50/50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-6 py-3">Staff</th>
                <th className="px-6 py-3">Role</th>
                <th className="px-6 py-3">Created</th>
                <th className="px-6 py-3">Active</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {staff.map((s) => (
                <tr key={s.id} className="hover:bg-orange-50/30">
                  <td className="px-6 py-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-orange-500 to-amber-400 text-xs font-bold text-white">
                        {s.username.slice(0, 2).toUpperCase()}
                      </span>
                      <div>
                        <div className="font-semibold text-gray-900">{s.username}</div>
                        <div className="text-xs text-gray-500">{s.email}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-3">
                    {canManage ? (
                      <select
                        className={`${adminInput} max-w-[200px]`}
                        value={s.roleId ?? ''}
                        disabled={busy}
                        onChange={(e) => void run(() => updateStaff(s.id, { roleId: e.target.value }), `${s.username} is now ${roles.find((r) => r.id === e.target.value)?.name}`)}
                      >
                        {!s.roleId ? <option value="">Super Admin (no role)</option> : null}
                        {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </select>
                    ) : (
                      <Pill tone={s.fullAccess ? 'orange' : 'gray'}>{s.roleName}</Pill>
                    )}
                  </td>
                  <td className="px-6 py-3 text-gray-600">{fmtDate(s.createdAt)}</td>
                  <td className="px-6 py-3">
                    <Toggle
                      label={`Toggle ${s.username}`}
                      checked={s.status === 'Active'}
                      disabled={!canManage || busy}
                      onChange={(v) => void run(() => updateStaff(s.id, { status: v ? 'Active' : 'Inactive' }), v ? `${s.username} unlocked` : `${s.username} locked and signed out`)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Role editor */}
      <Modal
        open={!!roleForm}
        wide
        title={roleForm?.id ? 'Edit role' : 'New role'}
        onClose={() => setRoleForm(null)}
        footer={
          <>
            <button type="button" className={adminSecondaryButton} onClick={() => setRoleForm(null)}>Cancel</button>
            <button type="button" className={adminPrimaryButton} disabled={busy || !roleForm?.name.trim()} onClick={() => void saveRole()}>
              {roleForm?.id ? 'Save changes' : 'Create role'}
            </button>
          </>
        }
      >
        {roleForm ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Role name">
                <input className={adminInput} value={roleForm.name} maxLength={50} onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })} placeholder="e.g. Customer Support" />
              </Field>
              <Field label="Description">
                <input className={adminInput} value={roleForm.description} maxLength={120} onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })} placeholder="What this role is for" />
              </Field>
            </div>
            <div>
              <div className="mb-2 text-sm font-semibold text-gray-700">Permissions <span className="font-normal text-gray-500">({roleForm.permissions.length} selected)</span></div>
              <PermissionChecklist modules={modules} value={roleForm.permissions} onChange={(permissions) => setRoleForm({ ...roleForm, permissions })} />
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Delete confirmation */}
      <Modal
        open={!!confirmDelete}
        title="Delete role?"
        onClose={() => setConfirmDelete(null)}
        footer={
          <>
            <button type="button" className={adminSecondaryButton} onClick={() => setConfirmDelete(null)}>Cancel</button>
            <button
              type="button"
              className={adminDangerButton}
              disabled={busy}
              onClick={() => void run(() => deleteRole(confirmDelete!.id), 'Role deleted').then((ok) => ok && setConfirmDelete(null))}
            >
              Delete role
            </button>
          </>
        }
      >
        <p className="text-sm text-gray-600">
          <b>{confirmDelete?.name}</b> will be removed.
          {confirmDelete && confirmDelete.memberCount > 0 ? ` Move its ${confirmDelete.memberCount} member(s) to another role first.` : ' This cannot be undone.'}
        </p>
      </Modal>

      {/* New staff */}
      <Modal
        open={!!staffForm}
        title="Add admin staff"
        onClose={() => setStaffForm(null)}
        footer={
          <>
            <button type="button" className={adminSecondaryButton} onClick={() => setStaffForm(null)}>Cancel</button>
            <button type="button" className={adminPrimaryButton} disabled={busy} onClick={() => void saveStaff()}>Create account</button>
          </>
        }
      >
        {staffForm ? (
          <div className="space-y-4">
            <Field label="Username"><input className={adminInput} value={staffForm.username} onChange={(e) => setStaffForm({ ...staffForm, username: e.target.value })} autoComplete="off" /></Field>
            <Field label="Email"><input type="email" className={adminInput} value={staffForm.email} onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })} autoComplete="off" /></Field>
            <Field label="Temporary password" hint="At least 8 characters with letters and numbers. Ask them to change it after the first sign-in.">
              <input type="password" className={adminInput} value={staffForm.password} onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })} autoComplete="new-password" />
            </Field>
            <Field label="Role">
              <select className={adminInput} value={staffForm.roleId} onChange={(e) => setStaffForm({ ...staffForm, roleId: e.target.value })}>
                {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </Field>
          </div>
        ) : null}
      </Modal>
    </div>
  )
}
