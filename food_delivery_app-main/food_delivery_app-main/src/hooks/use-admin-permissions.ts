'use client'
import React from 'react'
import { fetchMyPermissions, type MyPermissions } from '@/services/admin-access.service'

let cache: { value: MyPermissions; at: number } | null = null
const TTL = 60 * 1000

/** Permissions of the signed-in admin (cached for a minute). null while loading. */
export function useAdminPermissions(): { perms: MyPermissions | null; reload: () => void } {
  const [perms, setPerms] = React.useState<MyPermissions | null>(cache && Date.now() - cache.at < TTL ? cache.value : null)

  const load = React.useCallback((force = false) => {
    if (!force && cache && Date.now() - cache.at < TTL) {
      setPerms(cache.value)
      return
    }
    fetchMyPermissions()
      .then((value) => {
        cache = { value, at: Date.now() }
        setPerms(value)
      })
      // Backend unavailable (dev without API): don't hide anything
      .catch(() => setPerms({ fullAccess: true, roleName: null, permissions: [] }))
  }, [])

  React.useEffect(() => load(), [load])
  return { perms, reload: () => load(true) }
}

export function clearAdminPermissionsCache() {
  cache = null
}
