'use client'
import React from 'react'
import Link from 'next/link'
import { KeyRound, Save, RotateCcw, Crown } from 'lucide-react'
import AdminPageHeader, { adminPrimaryButton } from '@/components/admin/shared/AdminPageHeader'
import { LoadingBlock, Pill, adminCard, adminSecondaryButton, errorMessage } from '@/components/admin/shared/admin-ui'
import { useToast } from '@/contexts/toast-context'
import { useAdminPermissions } from '@/hooks/use-admin-permissions'
import { can, fetchPermissionCatalog, fetchRoles, updateRole, type AdminRole, type PermissionModule } from '@/services/admin-access.service'

/** Matrix view: every permission (rows) x every role (columns). Edits are saved together. */
export default function PermissionsAdminPage() {
  const { showToast } = useToast()
  const { perms } = useAdminPermissions()
  const canManage = can(perms, 'access.manage')
  const [modules, setModules] = React.useState<PermissionModule[]>([])
  const [roles, setRoles] = React.useState<AdminRole[]>([])
  const [draft, setDraft] = React.useState<Record<string, Set<string>>>({})
  const [loading, setLoading] = React.useState(true)
  const [saving, setSaving] = React.useState(false)

  const load = React.useCallback(async () => {
    try {
      const [c, r] = await Promise.all([fetchPermissionCatalog(), fetchRoles()])
      setModules(c.modules)
      setRoles(r.roles)
      setDraft(Object.fromEntries(r.roles.map((role) => [role.id, new Set(role.permissions)])))
    } catch (e) {
      showToast(errorMessage(e, 'Failed to load permissions'), 'error')
    } finally {
      setLoading(false)
    }
  }, [showToast])
  React.useEffect(() => { void load() }, [load])

  const changedRoles = roles.filter((r) => {
    if (r.isSystem) return false
    const d = draft[r.id]
    return d && (d.size !== r.permissions.length || r.permissions.some((p) => !d.has(p)))
  })

  const toggle = (roleId: string, key: string) => {
    setDraft((prev) => {
      const next = new Set(prev[roleId])
      if (next.has(key)) {
        next.delete(key)
        if (key.endsWith('.view')) next.delete(key.replace(/\.view$/, '.manage'))
      } else {
        next.add(key)
        if (key.endsWith('.manage')) next.add(key.replace(/\.manage$/, '.view'))
      }
      return { ...prev, [roleId]: next }
    })
  }

  const save = async () => {
    setSaving(true)
    try {
      for (const r of changedRoles) await updateRole(r.id, { permissions: [...draft[r.id]] })
      showToast(`Saved permissions for ${changedRoles.length} role${changedRoles.length === 1 ? '' : 's'}`, 'success')
      await load()
    } catch (e) {
      showToast(errorMessage(e, 'Failed to save'), 'error')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <LoadingBlock label="Loading permissions…" />

  return (
    <div className="space-y-6">
      <AdminPageHeader
        icon={<KeyRound className="h-6 w-6" />}
        title="Permission"
        highlight="Matrix"
        subtitle="View lets a role open a section; Manage also lets it make changes. Changes apply on the staff member's next request."
        actions={
          canManage ? (
            <>
              <button type="button" className={adminSecondaryButton} disabled={!changedRoles.length || saving} onClick={() => setDraft(Object.fromEntries(roles.map((r) => [r.id, new Set(r.permissions)])))}>
                <RotateCcw className="h-4 w-4" /> Discard
              </button>
              <button type="button" className={adminPrimaryButton} disabled={!changedRoles.length || saving} onClick={() => void save()}>
                <Save className="h-4 w-4" /> {saving ? 'Saving…' : `Save${changedRoles.length ? ` (${changedRoles.length})` : ''}`}
              </button>
            </>
          ) : null
        }
      />

      <div className={`${adminCard} overflow-hidden`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="bg-orange-50/60">
                <th className="sticky left-0 z-10 bg-orange-50 px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">Section / permission</th>
                {roles.map((r) => (
                  <th key={r.id} className="px-4 py-3 text-center">
                    <div className="flex flex-col items-center gap-1">
                      <span className="inline-flex items-center gap-1 font-bold text-gray-900">{r.isSystem ? <Crown className="h-3.5 w-3.5 text-orange-500" /> : null}{r.name}</span>
                      <span className="text-[11px] font-normal text-gray-500">{r.memberCount} member{r.memberCount === 1 ? '' : 's'}</span>
                      {changedRoles.some((c) => c.id === r.id) ? <Pill tone="amber">unsaved</Pill> : null}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {modules.map((m) => (
                <React.Fragment key={m.key}>
                  <tr className="border-t border-gray-100 bg-gray-50/60">
                    <td colSpan={roles.length + 1} className="sticky left-0 px-5 py-2">
                      <span className="text-xs font-bold uppercase tracking-wide text-gray-700">{m.label}</span>
                      <span className="ml-2 text-xs text-gray-500">{m.description}</span>
                    </td>
                  </tr>
                  {m.permissions.map((p) => (
                    <tr key={p.key} className="border-t border-gray-50 hover:bg-orange-50/30">
                      <td className="sticky left-0 bg-white px-5 py-2.5 pl-8 text-gray-700">
                        {p.label} <code className="ml-1 text-[11px] text-gray-400">{p.key}</code>
                      </td>
                      {roles.map((r) => (
                        <td key={r.id} className="px-4 py-2.5 text-center">
                          <input
                            type="checkbox"
                            aria-label={`${r.name}: ${p.key}`}
                            className="h-4 w-4 accent-orange-500 disabled:opacity-60"
                            checked={r.isSystem || !!draft[r.id]?.has(p.key)}
                            disabled={r.isSystem || !canManage || saving}
                            onChange={() => toggle(r.id, p.key)}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className="text-xs text-gray-500">
        The Super Admin role always has every permission and cannot be edited. Create roles and assign staff on the{' '}
        <Link href="/admin/access/roles" className="font-semibold text-orange-600 hover:underline">Roles</Link> page.
      </p>
    </div>
  )
}
