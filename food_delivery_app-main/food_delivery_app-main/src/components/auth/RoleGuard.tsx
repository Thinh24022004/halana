'use client'

import React from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { ShieldAlert } from 'lucide-react'
import { useAuth } from '@/hooks/auth-hooks'

interface RoleGuardProps {
  /** Roles allowed to see the children (case-insensitive), e.g. ['Admin'] */
  roles: string[]
  children: React.ReactNode
}

/**
 * Client-side gate for role-specific areas (admin, enterprise).
 * - not signed in  -> /signin?next=<current path>
 * - wrong role     -> home page
 * Children are never rendered until the role is confirmed, so protected UI
 * doesn't flash. Data itself is still protected by the backend API.
 */
export function RoleGuard({ roles, children }: RoleGuardProps) {
  const { isAuthenticated, isLoading, user } = useAuth()
  const router = useRouter()
  const pathname = usePathname()
  const skip = process.env.NEXT_PUBLIC_SKIP_AUTH === 'true'

  const role = (user?.role || '').toLowerCase()
  const allowed = roles.some((r) => r.toLowerCase() === role)

  React.useEffect(() => {
    if (skip || isLoading) return
    if (!isAuthenticated) {
      router.replace(`/signin?next=${encodeURIComponent(pathname || '/')}`)
    } else if (!allowed) {
      router.replace('/')
    }
  }, [skip, isLoading, isAuthenticated, allowed, router, pathname])

  if (skip || (isAuthenticated && allowed)) {
    return <>{children}</>
  }

  const denied = !isLoading && isAuthenticated && !allowed
  return (
    <div className="flex min-h-screen items-center justify-center bg-orange-50/40 p-6">
      <div className="text-center">
        {denied ? (
          <>
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-red-50 text-red-500">
              <ShieldAlert className="h-7 w-7" />
            </div>
            <p className="font-semibold text-gray-900">You don't have access to this area</p>
            <p className="mt-1 text-sm text-gray-500">Redirecting to the home page…</p>
          </>
        ) : (
          <>
            <div className="mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-4 border-orange-200 border-t-orange-500" />
            <p className="text-sm text-gray-500">Checking your access…</p>
          </>
        )}
      </div>
    </div>
  )
}
