/**
 * Unified search for dishes and restaurants.
 *   GET /api/search            full results with filters, sorting, facets, "did you mean"
 *   GET /api/search/suggest    fast autocomplete (dishes, restaurants, categories)
 *   GET /api/search/trending   popular searches from the last 14 days
 */
import { Controller, Get, Query, Req } from '@nestjs/common'
import type { Request } from 'express'
import { resolveUser } from '../common/auth'
import { getSettings } from '../common/user-settings'
import { PrismaService } from '../prisma.service'
import { serializeFood, serializeRestaurant, type EnterpriseRow, type FoodRow } from '../common/mappers'
import { ratingStatsByEnterprise } from '../common/ratings'
import { normalizeText, round2, toInt } from '../common/util'
import { didYouMean, isOpenAt, parseQuery, scoreDocument, selectMatches, synonymWords, tokenize } from '../common/search-engine'
import type { RatingStats } from '../common/mappers'

const SORTS = ['relevance', 'price_asc', 'price_desc', 'rating', 'popular', 'newest'] as const
type Sort = (typeof SORTS)[number]

interface Catalog {
  foods: FoodRow[]
  restaurants: EnterpriseRow[]
  stats: Map<string, RatingStats>
  sold: Map<string, number>
  vocabulary: Set<string>
  loadedAt: number
}

/** Catalog snapshot cached briefly so typing in the search box doesn't hit the DB on every key. */
const CACHE_MS = 15_000

@Controller('search')
export class SearchController {
  private cache: Catalog | null = null
  private loading: Promise<Catalog> | null = null

  constructor(private readonly prisma: PrismaService) {}

  private async catalog(): Promise<Catalog> {
    if (this.cache && Date.now() - this.cache.loadedAt < CACHE_MS) return this.cache
    if (!this.loading) {
      this.loading = (async () => {
        const live = { IsDeleted: false, account: { Status: 'Active' } }
        const [foods, restaurants, stats, sold] = await Promise.all([
          this.prisma.food.findMany({ where: { enterprise: live }, include: { foodCategory: true, enterprise: true } }),
          this.prisma.enterprise.findMany({ where: live, include: { account: true } }),
          ratingStatsByEnterprise(this.prisma),
          this.prisma.orderDetail.groupBy({
            by: ['FoodID'],
            where: { order: { Status: { notIn: ['Cancelled', 'Refunded'] } } },
            _sum: { Quantity: true },
          }),
        ])
        const vocabulary = new Set<string>()
        for (const f of foods) for (const w of tokenize(`${f.DishName} ${f.foodCategory.CategoryName} ${f.Description ?? ''}`)) if (w.length >= 3) vocabulary.add(w)
        for (const r of restaurants) for (const w of tokenize(r.EnterpriseName)) if (w.length >= 3) vocabulary.add(w)
        for (const w of synonymWords()) vocabulary.add(w)
        const c: Catalog = {
          foods,
          restaurants,
          stats,
          sold: new Map(sold.map((s) => [s.FoodID, s._sum.Quantity ?? 0])),
          vocabulary,
          loadedAt: Date.now(),
        }
        this.cache = c
        return c
      })().finally(() => { this.loading = null })
    }
    return this.loading
  }

  // -------------------------------------------------------------------------
  // Full search
  // -------------------------------------------------------------------------

  @Get()
  async search(@Query() q: Record<string, string>, @Req() req: Request) {
    const query = (q.q ?? '').trim().slice(0, 100)
    const type = q.type === 'foods' || q.type === 'restaurants' ? q.type : 'all'
    const sort: Sort = (SORTS as readonly string[]).includes(q.sort) ? (q.sort as Sort) : 'relevance'
    const page = toInt(q.page, 1)
    const limit = toInt(q.limit, 12, { max: 48 })
    const minPrice = q.minPrice ? Number(q.minPrice) : undefined
    const maxPrice = q.maxPrice ? Number(q.maxPrice) : undefined
    const minRating = q.minRating ? Number(q.minRating) : undefined
    const openNow = q.openNow === 'true' || q.openNow === '1'
    const categories = (q.category ?? '').split(',').map((s) => s.trim()).filter(Boolean)

    const c = await this.catalog()
    const parsed = parseQuery(query)
    const restaurantOpen = (r: { IsOpen: boolean; OpenHours: string; CloseHours: string }) => r.IsOpen && isOpenAt(r.OpenHours, r.CloseHours)
    const rating = (enterpriseId: string) => c.stats.get(enterpriseId)?.avg ?? 0

    // ---- dishes
    const foodCandidates = c.foods.filter((f) => f.IsAvailable)
    const scoredFoods = foodCandidates.map((f) => ({
      item: f,
      m: query
        ? scoreDocument(parsed, [
            { text: f.DishName, weight: 10 },
            { text: f.foodCategory.CategoryName, weight: 6 },
            { text: f.enterprise.EnterpriseName, weight: 2.5 },
            { text: f.Description, weight: 1.5 },
          ], query)
        : { score: 0, matchedTerms: 0, totalTerms: 0, approximate: false },
    }))
    const foodSel = query ? selectMatches(scoredFoods) : { items: scoredFoods, partial: false }

    // Facets are computed before the category/price filters so users can switch freely
    const facetCategories = new Map<string, number>()
    let priceMin = Infinity
    let priceMax = 0
    for (const { item } of foodSel.items) {
      facetCategories.set(item.foodCategory.CategoryName, (facetCategories.get(item.foodCategory.CategoryName) ?? 0) + 1)
      priceMin = Math.min(priceMin, item.Price)
      priceMax = Math.max(priceMax, item.Price)
    }

    const foods = foodSel.items
      .filter(({ item }) => !categories.length || categories.includes(item.foodCategory.CategoryName))
      .filter(({ item }) => minPrice === undefined || item.Price >= minPrice)
      .filter(({ item }) => maxPrice === undefined || item.Price <= maxPrice)
      .filter(({ item }) => minRating === undefined || rating(item.EnterpriseID) >= minRating)
      .filter(({ item }) => !openNow || restaurantOpen(item.enterprise))
      .map(({ item, m }) => {
        const sold = c.sold.get(item.FoodID) ?? 0
        // relevance + a little popularity and rating so equally relevant dishes favour good sellers
        const rank = m.score + Math.log1p(sold) * 0.8 + rating(item.EnterpriseID) * 0.3
        return { item, m, rank, sold }
      })
    foods.sort((a, b) => {
      switch (sort) {
        case 'price_asc': return a.item.Price - b.item.Price
        case 'price_desc': return b.item.Price - a.item.Price
        case 'rating': return rating(b.item.EnterpriseID) - rating(a.item.EnterpriseID) || b.rank - a.rank
        case 'popular': return b.sold - a.sold || b.rank - a.rank
        case 'newest': return b.item.CreatedAt.getTime() - a.item.CreatedAt.getTime()
        default: return query ? b.rank - a.rank : b.sold - a.sold
      }
    })

    // ---- restaurants (match by name, cuisine, address and the dishes they serve)
    const dishesByShop = new Map<string, FoodRow[]>()
    for (const f of foodCandidates) dishesByShop.set(f.EnterpriseID, [...(dishesByShop.get(f.EnterpriseID) ?? []), f])
    const scoredShops = c.restaurants.map((r) => {
      const dishes = dishesByShop.get(r.EnterpriseID) ?? []
      return {
        item: r,
        m: query
          ? scoreDocument(parsed, [
              { text: r.EnterpriseName, weight: 10 },
              { text: dishes.map((d) => d.foodCategory.CategoryName).join(' '), weight: 4 },
              { text: dishes.map((d) => d.DishName).join(' '), weight: 3.5 },
              { text: r.Description, weight: 2 },
              { text: r.Address, weight: 2 },
            ], query)
          : { score: 0, matchedTerms: 0, totalTerms: 0, approximate: false },
      }
    })
    const shopSel = query ? selectMatches(scoredShops) : { items: scoredShops, partial: false }
    const shops = shopSel.items
      .filter(({ item }) => !categories.length || (dishesByShop.get(item.EnterpriseID) ?? []).some((d) => categories.includes(d.foodCategory.CategoryName)))
      .filter(({ item }) => minRating === undefined || rating(item.EnterpriseID) >= minRating)
      .filter(({ item }) => !openNow || restaurantOpen(item))
      .map(({ item, m }) => ({ item, m, rank: m.score + rating(item.EnterpriseID) * 0.5 + Math.log1p(c.stats.get(item.EnterpriseID)?.count ?? 0) * 0.3 }))
    shops.sort((a, b) =>
      sort === 'rating' ? rating(b.item.EnterpriseID) - rating(a.item.EnterpriseID) || b.rank - a.rank
      : sort === 'newest' ? b.item.CreatedAt.getTime() - a.item.CreatedAt.getTime()
      : b.rank - a.rank,
    )

    // Which dishes made a restaurant match (shown under the restaurant card)
    const matchingDishNames = (enterpriseId: string) => {
      if (!query) return []
      return (dishesByShop.get(enterpriseId) ?? [])
        .map((d) => ({ d, s: scoreDocument(parsed, [{ text: d.DishName, weight: 1 }, { text: d.foodCategory.CategoryName, weight: 1 }], query) }))
        .filter((x) => x.s.matchedTerms === x.s.totalTerms)
        .sort((a, b) => b.s.score - a.s.score)
        .slice(0, 3)
        .map((x) => x.d.DishName)
    }

    const total = { foods: foods.length, restaurants: shops.length }
    const nothing = total.foods + total.restaurants === 0
    const suggestion = query && (nothing || foodSel.partial) ? didYouMean(query, c.vocabulary) : null

    // Settings → Privacy: users who turned off data sharing are not counted in trending searches
    if (query) void this.recordFor(req, query, total.foods + total.restaurants)

    const pageOf = <T,>(list: T[]) => list.slice((page - 1) * limit, page * limit)
    return {
      query,
      type,
      sort,
      page,
      limit,
      total,
      partialMatch: foodSel.partial || shopSel.partial,
      approximate: foods.some((f) => f.m.approximate) || shops.some((s) => s.m.approximate),
      didYouMean: suggestion,
      foods: type === 'restaurants' ? [] : pageOf(foods).map(({ item, sold }) => ({
        ...serializeFood(item, c.stats.get(item.EnterpriseID)),
        soldCount: sold,
        restaurantOpen: restaurantOpen(item.enterprise),
      })),
      restaurants: type === 'foods' ? [] : pageOf(shops).map(({ item }) => ({
        ...serializeRestaurant(item, c.stats.get(item.EnterpriseID)),
        isOpenNow: restaurantOpen(item),
        dishCount: (dishesByShop.get(item.EnterpriseID) ?? []).length,
        matchingDishes: matchingDishNames(item.EnterpriseID),
      })),
      facets: {
        categories: [...facetCategories.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
        price: Number.isFinite(priceMin) ? { min: round2(priceMin), max: round2(priceMax) } : null,
      },
    }
  }

  // -------------------------------------------------------------------------
  // Autocomplete
  // -------------------------------------------------------------------------

  @Get('suggest')
  async suggest(@Query('q') raw = '') {
    const query = raw.trim().slice(0, 60)
    if (!query) return { query, foods: [], restaurants: [], categories: [] }
    const c = await this.catalog()
    const parsed = parseQuery(query)
    const top = <T,>(list: Array<{ item: T; s: number }>, n: number) => list.sort((a, b) => b.s - a.s).slice(0, n).map((x) => x.item)
    const rank = <T,>(items: T[], fields: (t: T) => Array<{ text: string | null; weight: number }>) =>
      items
        .map((item) => ({ item, m: scoreDocument(parsed, fields(item), query, { typing: true }) }))
        .filter((x) => x.m.matchedTerms === x.m.totalTerms)
        .map((x) => ({ item: x.item, s: x.m.score }))

    const foods = top(
      rank(c.foods.filter((f) => f.IsAvailable), (f) => [{ text: f.DishName, weight: 10 }, { text: f.foodCategory.CategoryName, weight: 3 }])
        .map((x) => ({ ...x, s: x.s + Math.log1p(c.sold.get(x.item.FoodID) ?? 0) * 0.5 })),
      5,
    )
    const restaurants = top(rank(c.restaurants, (r) => [{ text: r.EnterpriseName, weight: 10 }]), 3)
    const categoryNames = [...new Set(c.foods.map((f) => f.foodCategory.CategoryName))]
    const categories = top(rank(categoryNames, (n) => [{ text: n, weight: 10 }]), 3)

    return {
      query,
      foods: foods.map((f) => ({ id: f.FoodID, name: f.DishName, price: f.Price, imageUrl: f.ImageURL, restaurantId: f.EnterpriseID, restaurantName: f.enterprise.EnterpriseName, category: f.foodCategory.CategoryName })),
      restaurants: restaurants.map((r) => ({ id: r.EnterpriseID, name: r.EnterpriseName, avatarUrl: r.AvatarURL, address: r.Address, rating: round2(c.stats.get(r.EnterpriseID)?.avg ?? 0), isOpenNow: r.IsOpen && isOpenAt(r.OpenHours, r.CloseHours) })),
      categories: categories.map((name) => ({ name, count: c.foods.filter((f) => f.foodCategory.CategoryName === name).length })),
    }
  }

  // -------------------------------------------------------------------------
  // Trending
  // -------------------------------------------------------------------------

  @Get('trending')
  async trending() {
    const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000)
    const rows = await this.prisma.searchQuery.findMany({
      where: { LastAt: { gte: since }, ResultCount: { gt: 0 } },
      orderBy: [{ Count: 'desc' }, { LastAt: 'desc' }],
      take: 8,
    })
    if (rows.length >= 3) return { trending: rows.map((r) => ({ query: r.Display, count: r.Count })) }
    // Not enough history yet: suggest the best-selling dishes
    const c = await this.catalog()
    const best = [...c.foods].sort((a, b) => (c.sold.get(b.FoodID) ?? 0) - (c.sold.get(a.FoodID) ?? 0)).slice(0, 6)
    return { trending: best.map((f) => ({ query: f.DishName, count: c.sold.get(f.FoodID) ?? 0 })) }
  }

  private async recordFor(req: Request, display: string, resultCount: number) {
    const user = await resolveUser(req, this.prisma).catch(() => null)
    if (user && !(await getSettings(this.prisma, user.accountId)).dataSharing) return
    await this.record(display, resultCount)
  }

  private async record(display: string, resultCount: number) {
    const key = normalizeText(display).replace(/\s+/g, ' ')
    if (key.length < 2) return
    await this.prisma.searchQuery
      .upsert({
        where: { QueryKey: key },
        create: { QueryKey: key, Display: display, ResultCount: resultCount },
        update: { Display: display, Count: { increment: 1 }, ResultCount: resultCount, LastAt: new Date() },
      })
      .catch(() => undefined)
  }
}
