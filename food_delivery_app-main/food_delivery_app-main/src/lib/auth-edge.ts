/**
 * Edge Runtime compatible authentication utilities
 * Uses Web Crypto API instead of Node.js crypto module
 */
import { jwtVerify } from 'jose'

export interface TokenPayload {
    accountId: string
    role: string
    username?: string
    email?: string
    status?: string
    provider?: string
    userId?: string
    iat: number
    exp: number
}

function getJwtSecret(): Uint8Array | null {
    const secret = process.env.JWT_SECRET
    return secret && secret.trim() ? new TextEncoder().encode(secret) : null
}

function base64UrlDecode(segment: string): string {
    const base64 = segment.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
    return atob(padded)
}

/**
 * Decode a JWT payload WITHOUT checking its signature.
 * Only safe for non-security decisions (e.g. reading a display name).
 * Never use the result to grant access.
 */
export function decodeTokenUnverified(token: string): TokenPayload | null {
    try {
        if (!token || typeof token !== 'string') return null
        const parts = token.split('.')
        if (parts.length !== 3) return null
        const payload = JSON.parse(base64UrlDecode(parts[1])) as TokenPayload
        if (payload.exp && payload.exp < Date.now() / 1000) return null
        return payload
    } catch {
        return null
    }
}

/**
 * Verify a JWT signature (HS256 with JWT_SECRET) and expiry.
 *
 * - JWT_SECRET set   -> the signature must be valid, otherwise null.
 * - JWT_SECRET unset -> production: always null (fail closed);
 *                       development: falls back to an unverified decode so the
 *                       app stays usable without a backend secret.
 */
export async function verifyTokenEdge(token: string): Promise<TokenPayload | null> {
    if (!token || typeof token !== 'string' || token.trim() === '') return null

    const secret = getJwtSecret()
    if (secret) {
        try {
            const { payload } = await jwtVerify(token, secret)
            return payload as unknown as TokenPayload
        } catch {
            return null
        }
    }

    if (process.env.NODE_ENV === 'development') {
        return decodeTokenUnverified(token)
    }
    return null
}

/**
 * Generate a cryptographically secure random string using Web Crypto API
 */
export function generateRandomString(length: number = 32): string {
    const array = new Uint8Array(length)
    crypto.getRandomValues(array)
    return Array.from(array, byte => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * Generate UUID using Web Crypto API
 */
export function generateUUID(): string {
    return crypto.randomUUID()
}

/**
 * Hash a token using Web Crypto API (SHA-256)
 */
export async function hashTokenEdge(token: string): Promise<string> {
    const encoder = new TextEncoder()
    const data = encoder.encode(token)
    const hashBuffer = await crypto.subtle.digest('SHA-256', data)
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
}
