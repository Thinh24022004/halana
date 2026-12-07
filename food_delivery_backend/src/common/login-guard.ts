/**
 * Brute-force protection for POST /auth/login.
 *
 * Counts failed logins per identifier (username/email, existing or not, so it does not reveal
 * which accounts exist) and per client IP, in a sliding window. Past the limit the caller gets
 * 429 with Retry-After until the window has passed. A successful login clears the identifier.
 *
 * In-memory: fine for a single API process. With several instances, move this to Redis/DB.
 */
import { HttpException, HttpStatus } from '@nestjs/common'

const WINDOW_MS = 15 * 60 * 1000
const MAX_PER_IDENTIFIER = 5
const MAX_PER_IP = 30

const failures = new Map<string, number[]>() // key -> timestamps of failed attempts

function recent(key: string, now: number): number[] {
  const list = (failures.get(key) ?? []).filter((t) => now - t < WINDOW_MS)
  if (list.length) failures.set(key, list)
  else failures.delete(key)
  return list
}

const idKey = (identifier: string) => `id:${identifier.trim().toLowerCase()}`
const ipKey = (ip: string | undefined) => `ip:${ip || 'unknown'}`

export const loginGuard = {
  /** Throws 429 if this identifier or IP has failed too often recently. */
  assertAllowed(identifier: string, ip: string | undefined, now = Date.now()) {
    for (const [key, max] of [[idKey(identifier), MAX_PER_IDENTIFIER], [ipKey(ip), MAX_PER_IP]] as const) {
      const list = recent(key, now)
      if (list.length >= max) {
        const retryAfter = Math.max(1, Math.ceil((list[0] + WINDOW_MS - now) / 1000))
        throw new HttpException(
          {
            message: `Too many failed sign-in attempts. Try again in ${Math.ceil(retryAfter / 60)} minute(s) or reset your password.`,
            code: 'LOGIN_THROTTLED',
            retryAfter,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        )
      }
    }
  },

  recordFailure(identifier: string, ip: string | undefined, now = Date.now()) {
    for (const key of [idKey(identifier), ipKey(ip)]) failures.set(key, [...recent(key, now), now])
    // Keep memory bounded if someone sprays random usernames
    if (failures.size > 50_000) {
      for (const k of failures.keys()) if (!recent(k, now).length) failures.delete(k)
    }
  },

  recordSuccess(identifier: string) {
    failures.delete(idKey(identifier))
  },
}
