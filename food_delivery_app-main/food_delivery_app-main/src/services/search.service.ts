import { Food } from '@/types/models'
import { requestJson } from '@/lib/http'
import { API_BASE_URL } from '@/services/api'
import { SAMPLE_FOODS } from '@/data/sample-foods'

export interface SearchResult {
    foods: Food[]
    total: number
    query: string
    cached: boolean
}

const EMPTY_RESULT = (query: string): SearchResult => ({
    foods: [],
    total: 0,
    query,
    cached: false
})

function getFoodsSearchUrl(query: string, limit: number): string {
    const basePath = `${API_BASE_URL}/foods/search`

    const params = new URLSearchParams()
    params.set('q', query)
    params.set('limit', String(limit))

    return `${basePath}?${params.toString()}`
}

/** Lowercase + strip Vietnamese diacritics so "pho" matches "Phở". */
function normalize(text: string): string {
    return text
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/đ/g, 'd')
        .trim()
}

/** Local search over sample data, used in development when the API is unavailable. */
function searchSampleFoods(query: string, limit: number): SearchResult {
    const terms = normalize(query).split(/\s+/).filter(Boolean)
    const foods = SAMPLE_FOODS.filter((food) => {
        const haystack = normalize(`${food.dishName} ${food.description ?? ''} ${food.menu?.category ?? ''}`)
        return terms.every((t) => haystack.includes(t))
    }).slice(0, limit)
    return { foods, total: foods.length, query, cached: false }
}

function isValidResult(value: unknown): value is SearchResult {
    return !!value && typeof value === 'object' && Array.isArray((value as SearchResult).foods)
}

export class SearchService {
    static async searchFoods(query: string, limit: number = 20): Promise<SearchResult> {
        const useSampleFallback = process.env.NODE_ENV === 'development'
        try {
            const url = getFoodsSearchUrl(query, limit)
            const result = await requestJson<SearchResult>(url, {
                method: 'GET',
                cache: 'no-store'
            })
            if (!isValidResult(result)) {
                return useSampleFallback ? searchSampleFoods(query, limit) : EMPTY_RESULT(query)
            }
            if (result.foods.length === 0 && useSampleFallback) {
                return searchSampleFoods(query, limit)
            }
            return { ...result, query: result.query || query, total: result.total ?? result.foods.length }
        } catch {
            return useSampleFallback ? searchSampleFoods(query, limit) : EMPTY_RESULT(query)
        }
    }
}

// ---------------------------------------------------------------------------
// Unified search (dishes + restaurants): GET /search, /search/suggest, /search/trending
// ---------------------------------------------------------------------------

export type SearchType = 'all' | 'foods' | 'restaurants'
export type SearchSort = 'relevance' | 'price_asc' | 'price_desc' | 'rating' | 'popular' | 'newest'

export interface CatalogSearchParams {
    q?: string
    type?: SearchType
    sort?: SearchSort
    category?: string[]
    minPrice?: number
    maxPrice?: number
    minRating?: number
    openNow?: boolean
    page?: number
    limit?: number
}

export type SearchFood = Food & { soldCount?: number; restaurantOpen?: boolean; restaurantName?: string }

export interface SearchRestaurant {
    id: string
    name: string
    description: string
    address: string
    avatarUrl: string
    rating: number
    totalReviews: number
    deliveryTime: string
    isOpen: boolean
    isOpenNow: boolean
    openHours: string
    closeHours: string
    dishCount: number
    matchingDishes: string[]
}

export interface CatalogSearchResult {
    query: string
    type: SearchType
    sort: SearchSort
    page: number
    limit: number
    total: { foods: number; restaurants: number }
    partialMatch: boolean
    approximate: boolean
    didYouMean: string | null
    foods: SearchFood[]
    restaurants: SearchRestaurant[]
    facets: { categories: Array<{ name: string; count: number }>; price: { min: number; max: number } | null }
}

export interface SearchSuggestions {
    query: string
    foods: Array<{ id: string; name: string; price: number; imageUrl: string | null; restaurantId: string; restaurantName: string; category: string }>
    restaurants: Array<{ id: string; name: string; avatarUrl: string | null; address: string; rating: number; isOpenNow: boolean }>
    categories: Array<{ name: string; count: number }>
}

function catalogQuery(p: CatalogSearchParams): string {
    const qs = new URLSearchParams()
    if (p.q?.trim()) qs.set('q', p.q.trim())
    if (p.type && p.type !== 'all') qs.set('type', p.type)
    if (p.sort && p.sort !== 'relevance') qs.set('sort', p.sort)
    if (p.category?.length) qs.set('category', p.category.join(','))
    if (p.minPrice !== undefined) qs.set('minPrice', String(p.minPrice))
    if (p.maxPrice !== undefined) qs.set('maxPrice', String(p.maxPrice))
    if (p.minRating) qs.set('minRating', String(p.minRating))
    if (p.openNow) qs.set('openNow', 'true')
    if (p.page && p.page > 1) qs.set('page', String(p.page))
    if (p.limit) qs.set('limit', String(p.limit))
    return qs.toString()
}

export async function searchCatalog(params: CatalogSearchParams, signal?: AbortSignal): Promise<CatalogSearchResult> {
    const qs = catalogQuery(params)
    return requestJson<CatalogSearchResult>(`${API_BASE_URL}/search${qs ? `?${qs}` : ''}`, { method: 'GET', cache: 'no-store', signal })
}

export async function fetchSearchSuggestions(q: string, signal?: AbortSignal): Promise<SearchSuggestions> {
    return requestJson<SearchSuggestions>(`${API_BASE_URL}/search/suggest?q=${encodeURIComponent(q)}`, { method: 'GET', cache: 'no-store', signal })
}

export async function fetchTrendingSearches(): Promise<string[]> {
    try {
        const res = await requestJson<{ trending: Array<{ query: string }> }>(`${API_BASE_URL}/search/trending`, { method: 'GET', cache: 'no-store' })
        return res.trending.map((t) => t.query)
    } catch {
        return []
    }
}

// Recent searches (per browser)
const RECENT_KEY = 'hanala:recent-searches'
export function getRecentSearches(): string[] {
    try {
        const v = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')
        return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 6) : []
    } catch {
        return []
    }
}
export function addRecentSearch(q: string) {
    const term = q.trim()
    if (!term) return
    try {
        const next = [term, ...getRecentSearches().filter((x) => x.toLowerCase() !== term.toLowerCase())].slice(0, 6)
        localStorage.setItem(RECENT_KEY, JSON.stringify(next))
    } catch {
        // storage unavailable
    }
}
export function removeRecentSearch(q: string) {
    try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(getRecentSearches().filter((x) => x !== q)))
    } catch {
        // storage unavailable
    }
}
