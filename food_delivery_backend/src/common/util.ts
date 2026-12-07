/** Small shared helpers. */

export function toInt(value: unknown, fallback: number, { min = 1, max = 1000 } = {}): number {
  const n = Number.parseInt(String(value ?? ''), 10)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

export function pagination(page: number, limit: number, total: number) {
  return { page, limit, total, totalPages: Math.ceil(total / limit) }
}

/** Lowercase + strip Vietnamese diacritics so "pho" matches "Phở". */
export function normalizeText(text: string | null | undefined): string {
  return (text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .trim()
}

export function matchesAll(query: string | undefined, ...fields: Array<string | null | undefined>): boolean {
  const terms = normalizeText(query).split(/\s+/).filter(Boolean)
  if (!terms.length) return true
  const haystack = normalizeText(fields.join(' '))
  return terms.every((t) => haystack.includes(t))
}

export const round2 = (n: number) => Math.round(n * 100) / 100

export function isTruthyParam(v: unknown): boolean | undefined {
  if (v === undefined || v === null || v === '') return undefined
  return String(v).toLowerCase() === 'true' || String(v) === '1'
}
