import 'dotenv/config'

function required(name: string, fallbackForDev?: string): string {
  const value = process.env[name]
  if (value && value.trim()) return value
  if (process.env.NODE_ENV !== 'production' && fallbackForDev !== undefined) {
    console.warn(`[config] ${name} is not set; using a development default`)
    return fallbackForDev
  }
  throw new Error(`Missing required environment variable ${name}`)
}

export const config = {
  port: Number(process.env.PORT || 3001),
  /** Public base URL of this API server (used for uploaded image links) */
  publicUrl: (process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 3001}`).replace(/\/$/, ''),
  appUrl: (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, ''),
  jwtSecret: required('JWT_SECRET', 'dev-only-insecure-secret'),
  accessTokenTtl: process.env.ACCESS_TOKEN_TTL || '15m',
  refreshTokenTtlDays: Number(process.env.REFRESH_TOKEN_TTL_DAYS || 7),
  deliveryFee: Number(process.env.DELIVERY_FEE || 1.5),
  isProduction: process.env.NODE_ENV === 'production',
}
