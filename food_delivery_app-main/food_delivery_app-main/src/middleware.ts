import { NextRequest, NextResponse } from 'next/server'
import { verifyTokenEdge, generateUUID } from '@/lib/auth-edge'

const ALL_ROLES = ['Customer', 'Admin', 'Enterprise']

// Route patterns and the roles allowed to access them.
// An empty array means public. Matching is per path segment, longest route wins.
const ROUTE_PERMISSIONS: Record<string, string[]> = {
    // Admin routes - only admin can access
    '/admin': ['Admin'],
    '/api/admin': ['Admin'],

    // Enterprise routes - only enterprise can access
    '/enterprise': ['Enterprise'],
    '/api/enterprise': ['Enterprise'],

    // Customer routes - only customer can access
    '/orders': ['Customer'],
    '/api/orders': ['Customer'],
    '/api/payments/create-checkout-session': ['Customer'],
    '/api/payments/process-checkout-success': ['Customer'],
    '/api/payments/store-cart-data': ['Customer'],
    '/api/auth/profile': ['Customer'],

    // Signed-in pages whose UI handles the redirect itself
    '/profile': ALL_ROLES,
    '/favorites': ALL_ROLES,
    '/settings': ALL_ROLES,
    '/checkout': ALL_ROLES,
    '/order-success': ALL_ROLES,

    // Public routes - no authentication required
    '/': [],
    '/signin': [],
    '/signup': [],
    '/forgot-password': [],
    '/restaurants': [],
    '/search': [],
    '/about': [],
    '/contact': [],
    '/privacy': [],
    '/terms': [],
    '/accessibility': [],
    '/api/auth/login': [],
    '/api/auth/register': [],
    '/api/auth/refresh': [],
    '/api/restaurants': [],
    '/api/categories': [],
    '/api/menu-items': [],
    // Cart APIs are public (guest supported)
    '/api/cart': [],
}

/** Most specific matching route; unknown routes require authentication. */
function getRoutePermissions(pathname: string): string[] {
    let best: string | null = null
    for (const route of Object.keys(ROUTE_PERMISSIONS)) {
        const matches = route === '/'
            ? pathname === '/'
            : pathname === route || pathname.startsWith(`${route}/`)
        if (matches && (best === null || route.length > best.length)) {
            best = route
        }
    }
    return best !== null ? ROUTE_PERMISSIONS[best] : ALL_ROLES
}

function hasRequiredRole(userRole: string | null, requiredRoles: string[]): boolean {
    if (requiredRoles.length === 0) return true
    if (!userRole) return false
    return requiredRoles.some((r) => r.toLowerCase() === userRole.toLowerCase())
}

/** Ensure a guest_token cookie exists (guest cart, pre-login cart merge). */
function withGuestToken(request: NextRequest, response: NextResponse): NextResponse {
    if (!request.cookies.get('guest_token')?.value) {
        response.cookies.set('guest_token', generateUUID(), {
            httpOnly: true,
            sameSite: 'lax',
            secure: process.env.NODE_ENV === 'production',
            path: '/',
            maxAge: 60 * 60 * 24, // 1 day
        })
    }
    return response
}

export async function middleware(request: NextRequest) {
    const { pathname } = request.nextUrl

    // Skip static files
    if (
        pathname.startsWith('/_next') ||
        pathname.startsWith('/favicon') ||
        pathname.startsWith('/images') ||
        pathname.startsWith('/public') ||
        pathname.includes('.')
    ) {
        return NextResponse.next()
    }

    // Auth pages are always reachable. A refresh_token cookie with a valid signature may still
    // have been revoked on the server (logout elsewhere, password reset, locked account,
    // database reset) and the edge cannot check that, so redirecting here would trap
    // users who need to sign in again.
    if (pathname === '/signin' || pathname === '/signup') {
        return NextResponse.next()
    }

    const requiredRoles = getRoutePermissions(pathname)

    // Public route
    if (requiredRoles.length === 0) {
        return withGuestToken(request, NextResponse.next())
    }

    // Page routes: tokens live in client storage, so the page's AuthGuard
    // shows the sign-in UI. Real data access is enforced by the API.
    if (!pathname.startsWith('/api/')) {
        return withGuestToken(request, NextResponse.next())
    }

    // API routes: require a valid, signature-verified token
    const authHeader = request.headers.get('authorization')
    const token = authHeader?.replace(/^Bearer\s+/i, '')
        || request.cookies.get('refresh_token')?.value

    if (!token) {
        return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const decoded = await verifyTokenEdge(token)
    if (!decoded?.role) {
        const response = NextResponse.json({ error: 'Invalid or expired token' }, { status: 401 })
        response.cookies.delete('refresh_token')
        return response
    }

    if (!hasRequiredRole(decoded.role, requiredRoles)) {
        return NextResponse.json(
            { error: 'Access denied. Insufficient permissions.' },
            { status: 403 }
        )
    }

    const response = NextResponse.next()
    response.headers.set('x-user-role', decoded.role)
    response.headers.set('x-user-id', decoded.accountId || decoded.userId || '')
    return withGuestToken(request, response)
}

export const config = {
    matcher: [
        /*
         * Match all request paths except for the ones starting with:
         * - _next/static (static files)
         * - _next/image (image optimization files)
         * - favicon.ico (favicon file)
         * - public files
         */
        '/((?!_next/static|_next/image|favicon.ico|.*\\.).*)',
    ],
    runtime: 'experimental-edge',
}
