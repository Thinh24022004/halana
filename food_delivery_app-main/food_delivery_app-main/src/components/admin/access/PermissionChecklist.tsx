'use client'
import type { PermissionModule } from '@/services/admin-access.service'

/** Grouped View / Manage checkboxes. Ticking Manage also ticks View; unticking View clears Manage. */
export default function PermissionChecklist({
  modules,
  value,
  onChange,
  disabled,
}: {
  modules: PermissionModule[]
  value: string[]
  onChange: (next: string[]) => void
  disabled?: boolean
}) {
  const set = new Set(value)
  const toggle = (key: string) => {
    const next = new Set(set)
    if (next.has(key)) {
      next.delete(key)
      if (key.endsWith('.view')) next.delete(key.replace(/\.view$/, '.manage'))
    } else {
      next.add(key)
      if (key.endsWith('.manage')) next.add(key.replace(/\.manage$/, '.view'))
    }
    onChange([...next])
  }
  const allKeys = modules.flatMap((m) => m.permissions.map((p) => p.key))

  return (
    <div className="space-y-2">
      {!disabled ? (
        <div className="flex justify-end gap-3 text-xs font-semibold">
          <button type="button" className="text-orange-600 hover:underline" onClick={() => onChange(allKeys)}>Select all</button>
          <button type="button" className="text-gray-500 hover:underline" onClick={() => onChange([])}>Clear</button>
        </div>
      ) : null}
      <div className="divide-y divide-gray-100 rounded-2xl border border-gray-100">
        {modules.map((m) => (
          <div key={m.key} className="flex items-center justify-between gap-4 px-4 py-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-gray-900">{m.label}</div>
              <div className="truncate text-xs text-gray-500">{m.description}</div>
            </div>
            <div className="flex shrink-0 gap-4">
              {m.permissions.map((p) => (
                <label key={p.key} className={`flex items-center gap-1.5 text-sm ${disabled ? 'opacity-60' : 'cursor-pointer'}`}>
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-orange-500"
                    checked={set.has(p.key)}
                    disabled={disabled}
                    onChange={() => toggle(p.key)}
                  />
                  {p.label}
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
