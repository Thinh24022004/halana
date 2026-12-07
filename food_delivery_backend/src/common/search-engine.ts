/**
 * In-memory search over the catalog: diacritic-insensitive, typo-tolerant, synonym-aware,
 * relevance-ranked. Fine for a catalog of a few thousand dishes; for much larger data swap
 * this module for a dedicated engine (Meilisearch / Elasticsearch / MySQL FULLTEXT).
 */
import { normalizeText } from './util'

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

export function tokenize(text: string | null | undefined): string[] {
  return normalizeText(text).split(/[^a-z0-9]+/).filter(Boolean)
}

/** Levenshtein distance with an early exit once it exceeds `max`. */
export function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    let rowMin = i
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost)
      // transposition ("cofee" vs "ocffee" style swaps)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], (prev[j - 2] ?? 0) + 1)
      rowMin = Math.min(rowMin, cur[j])
    }
    if (rowMin > max) return max + 1
    prev = cur
  }
  return prev[b.length]
}

/** Allowed typos grow with word length: 0 for very short words, 1 from 4 letters, 2 from 8. */
const typoBudget = (len: number) => (len >= 8 ? 2 : len >= 4 ? 1 : 0)

// ---------------------------------------------------------------------------
// Synonyms (Vietnamese <-> English, after diacritic normalisation)
// ---------------------------------------------------------------------------

const SYNONYM_GROUPS: string[][] = [
  ['ca phe', 'cafe', 'coffee', 'latte', 'espresso', 'cappuccino'],
  ['tra sua', 'milk tea', 'bubble tea', 'boba'],
  ['tra', 'tea'],
  ['nuoc', 'drink', 'drinks', 'beverage', 'juice', 'nuoc ep'],
  ['ga', 'chicken'],
  ['bo', 'beef'],
  ['heo', 'lon', 'pork'],
  ['ca', 'fish'],
  ['tom', 'shrimp', 'prawn'],
  ['com', 'rice'],
  ['bun', 'pho', 'mi', 'noodle', 'noodles', 'pasta', 'spaghetti', 'ramen'],
  ['banh mi', 'sandwich', 'bread'],
  ['banh ngot', 'cake', 'cakes', 'dessert', 'trang mieng', 'che', 'sweet', 'pastry', 'cupcake', 'brownie'],
  ['sup', 'canh', 'soup'],
  ['rau', 'salad', 'healthy', 'vegan', 'chay'],
  ['nuong', 'grill', 'grilled', 'bbq'],
  ['chien', 'fried', 'crispy'],
  ['cay', 'spicy', 'hot'],
  ['bua sang', 'an sang', 'breakfast', 'pancake'],
  ['pizza', 'pizzas'],
  ['burger', 'hamburger'],
  ['khoai tay chien', 'fries', 'chips'],
]

/** term -> alternatives (multi-word terms included) */
const SYNONYMS = new Map<string, string[]>()
for (const group of SYNONYM_GROUPS) {
  for (const term of group) SYNONYMS.set(term, group.filter((t) => t !== term))
}

/**
 * Split a query into terms, joining known multi-word phrases ("tra sua", "banh mi").
 * Each term carries its synonyms so "ca phe" also finds "coffee".
 */
export function parseQuery(query: string): Array<{ term: string; alternatives: string[][] }> {
  const words = tokenize(query)
  const terms: string[] = []
  for (let i = 0; i < words.length; i++) {
    const three = words.slice(i, i + 3).join(' ')
    const two = words.slice(i, i + 2).join(' ')
    if (words.length - i >= 3 && SYNONYMS.has(three)) { terms.push(three); i += 2 }
    else if (words.length - i >= 2 && SYNONYMS.has(two)) { terms.push(two); i += 1 }
    else terms.push(words[i])
  }
  return terms.map((term) => {
    let synonyms = SYNONYMS.get(term)
    // Typo in a known word ("capuchino" -> cappuccino, "burgr" -> burger): borrow its synonym group
    if (!synonyms && !term.includes(' ')) {
      const budget = typoBudget(term.length)
      if (budget) {
        for (const key of SYNONYMS.keys()) {
          if (!key.includes(' ') && Math.abs(key.length - term.length) <= budget && editDistance(term, key, budget) <= budget) {
            synonyms = [key, ...(SYNONYMS.get(key) ?? [])]
            break
          }
        }
      }
    }
    return {
      term,
      // every alternative is a list of words that must all appear
      alternatives: [term, ...(synonyms ?? [])].map((t) => t.split(' ')),
    }
  })
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

export interface SearchField {
  text: string | null | undefined
  weight: number
}

/**
 * Quality of one query word against a list of document words: 1 exact … 0 none.
 * `strict` (used for synonyms): only whole words or word prefixes count, so "latte"
 * doesn't match inside "platter" and "tea" doesn't match inside "steamed".
 */
function wordMatch(q: string, docWords: string[], typing = false, strict = false): number {
  let best = 0
  // Short words ("ca", "ga") only prefix-match while being typed, to avoid noise like "ca" -> "cake"
  const minPrefix = typing ? 1 : 3
  for (const w of docWords) {
    if (w === q) return 1
    if (q.length >= minPrefix && w.startsWith(q)) best = Math.max(best, 0.85)
    else if (strict) continue
    else if (q.length >= 4 && w.includes(q)) best = Math.max(best, 0.6)
    else {
      const budget = typoBudget(q.length)
      if (budget && Math.abs(w.length - q.length) <= budget && editDistance(q, w, budget) <= budget) best = Math.max(best, 0.55)
    }
  }
  return best
}

export interface ScoredMatch {
  score: number
  /** query terms that matched somewhere */
  matchedTerms: number
  totalTerms: number
  /** true when at least one term only matched through a typo or synonym */
  approximate: boolean
}

/**
 * Score a document. A term matches a field when all words of one of its alternatives
 * match; the term's contribution is field weight x match quality (best field wins).
 */
export function scoreDocument(
  query: ReturnType<typeof parseQuery>,
  fields: SearchField[],
  rawQuery: string,
  opts: { typing?: boolean } = {},
): ScoredMatch {
  const fieldWords = fields.map((f) => ({ words: tokenize(f.text), weight: f.weight, norm: normalizeText(f.text) }))
  let score = 0
  let matched = 0
  let approximate = false

  query.forEach(({ alternatives }, termIndex) => {
    let best = 0
    let bestApprox = false
    const lastTerm = termIndex === query.length - 1
    alternatives.forEach((altWords, altIndex) => {
      for (const f of fieldWords) {
        let quality = 1
        altWords.forEach((w, wi) => {
          if (!quality) return
          const typing = !!opts.typing && lastTerm && altIndex === 0 && wi === altWords.length - 1
          // synonyms (altIndex > 0) must match whole words / prefixes only
          quality = Math.min(quality, wordMatch(w, f.words, typing, altIndex > 0))
        })
        // synonyms count slightly less than what the user literally typed
        const value = quality * f.weight * (altIndex === 0 ? 1 : 0.8)
        if (value > best) {
          best = value
          bestApprox = altIndex > 0 || quality < 0.6
        }
      }
    })
    if (best > 0) {
      matched++
      score += best
      approximate ||= bestApprox
    }
  })

  // Phrase bonuses on the primary (first) field, usually the name
  const phrase = normalizeText(rawQuery)
  const primary = fieldWords[0]?.norm ?? ''
  if (phrase && primary) {
    if (primary === phrase) score += 12
    else if (primary.startsWith(phrase)) score += 7
    else if (primary.includes(phrase)) score += 4
  }
  return { score, matchedTerms: matched, totalTerms: query.length, approximate }
}

/**
 * Keep documents that match every term; if none do, fall back to documents matching
 * at least half of the terms (flagged as partial).
 */
export function selectMatches<T>(scored: Array<{ item: T; m: ScoredMatch }>): { items: Array<{ item: T; m: ScoredMatch }>; partial: boolean } {
  // Relevance floor: once something matches strongly (e.g. by name), drop results that only
  // match weakly (e.g. same restaurant, or a word in the description).
  const floor = (list: Array<{ item: T; m: ScoredMatch }>) => {
    const top = Math.max(0, ...list.map((s) => s.m.score))
    return list.filter((s) => s.m.score >= top * RELEVANCE_FLOOR)
  }
  const all = scored.filter((s) => s.m.totalTerms > 0 && s.m.matchedTerms === s.m.totalTerms)
  if (all.length) return { items: floor(all), partial: false }
  const half = scored.filter((s) => s.m.totalTerms > 1 && s.m.matchedTerms >= Math.ceil(s.m.totalTerms / 2))
  return { items: floor(half), partial: half.length > 0 }
}

/** Results scoring below this share of the best result are dropped. */
const RELEVANCE_FLOOR = 0.3

/**
 * "Did you mean": replace each unknown query word with the closest vocabulary word.
 * Returns null when nothing better is found.
 */
export function didYouMean(query: string, vocabulary: Set<string>): string | null {
  const words = tokenize(query)
  let changed = false
  const fixed = words.map((w) => {
    if (vocabulary.has(w)) return w
    let best: string | null = null
    let bestDist = Math.min(2, Math.max(1, Math.floor(w.length / 3)))
    for (const v of vocabulary) {
      if (Math.abs(v.length - w.length) > bestDist) continue
      const d = editDistance(w, v, bestDist)
      if (d < bestDist || (d === bestDist && best === null)) {
        best = v
        bestDist = d
      }
    }
    if (best && best !== w) {
      changed = true
      return best
    }
    return w
  })
  return changed ? fixed.join(' ') : null
}

/** Is a shop open at `now` given HH:MM hours (supports overnight, e.g. 18:00-02:00)? */
export function isOpenAt(open: string, close: string, now = new Date()): boolean {
  const toMin = (s: string) => {
    const m = /^(\d{2}):(\d{2})$/.exec(s)
    return m ? Number(m[1]) * 60 + Number(m[2]) : null
  }
  const o = toMin(open)
  const c = toMin(close)
  if (o === null || c === null) return true
  // Vietnam time (UTC+7)
  const local = new Date(now.getTime() + 7 * 3600 * 1000)
  const minutes = local.getUTCHours() * 60 + local.getUTCMinutes()
  return o < c ? minutes >= o && minutes < c : minutes >= o || minutes < c
}

/** Single-word synonym terms, added to the "did you mean" vocabulary (e.g. "burger"). */
export function synonymWords(): string[] {
  return [...SYNONYMS.keys()].filter((k) => !k.includes(' ') && k.length >= 3)
}
