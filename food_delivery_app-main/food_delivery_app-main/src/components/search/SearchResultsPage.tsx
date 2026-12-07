'use client'
/**
 * Full search page: dishes + restaurants with tabs, filters, sorting, "did you mean",
 * load-more, and all state kept in the URL (shareable, back/forward friendly).
 */
import React from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { SlidersHorizontal, X, Sparkles, SearchX, Utensils, Store, LayoutGrid, Star, Clock, Loader2, TrendingUp } from 'lucide-react'
import SearchBox from './SearchBox'
import FoodCard from '@/components/landingpage/FoodCard'
import RestaurantCard from '@/components/landingpage/RestaurantCard'
import { OrderModal } from '@/components/ui/order-modal'
import {
  addRecentSearch,
  fetchTrendingSearches,
  searchCatalog,
  type CatalogSearchParams,
  type CatalogSearchResult,
  type SearchFood,
  type SearchSort,
  type SearchType,
} from '@/services/search.service'

const PAGE_SIZE = 12
const SORT_OPTIONS: Array<{ value: SearchSort; label: string }> = [
  { value: 'relevance', label: 'Best match' },
  { value: 'popular', label: 'Most ordered' },
  { value: 'rating', label: 'Top rated' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
  { value: 'newest', label: 'Newest' },
]
const RATING_OPTIONS = [0, 3, 4, 4.5]

function readParams(sp: URLSearchParams): CatalogSearchParams {
  const num = (k: string) => {
    const v = sp.get(k)
    return v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined
  }
  const type = sp.get('type')
  const sort = sp.get('sort') as SearchSort | null
  return {
    q: sp.get('q') ?? '',
    type: type === 'foods' || type === 'restaurants' ? type : 'all',
    sort: sort && SORT_OPTIONS.some((o) => o.value === sort) ? sort : 'relevance',
    category: (sp.get('category') ?? '').split(',').filter(Boolean),
    minPrice: num('minPrice'),
    maxPrice: num('maxPrice'),
    minRating: num('minRating'),
    openNow: sp.get('openNow') === 'true',
  }
}

function toQueryString(p: CatalogSearchParams): string {
  const qs = new URLSearchParams()
  if (p.q) qs.set('q', p.q)
  if (p.type && p.type !== 'all') qs.set('type', p.type)
  if (p.sort && p.sort !== 'relevance') qs.set('sort', p.sort)
  if (p.category?.length) qs.set('category', p.category.join(','))
  if (p.minPrice !== undefined) qs.set('minPrice', String(p.minPrice))
  if (p.maxPrice !== undefined) qs.set('maxPrice', String(p.maxPrice))
  if (p.minRating) qs.set('minRating', String(p.minRating))
  if (p.openNow) qs.set('openNow', 'true')
  return qs.toString()
}

export default function SearchResultsPage() {
  const router = useRouter()
  const sp = useSearchParams()
  const params = React.useMemo(() => readParams(new URLSearchParams(sp.toString())), [sp])
  const key = toQueryString(params)

  const [data, setData] = React.useState<CatalogSearchResult | null>(null)
  const [foods, setFoods] = React.useState<SearchFood[]>([])
  const [restaurants, setRestaurants] = React.useState<CatalogSearchResult['restaurants']>([])
  const [page, setPage] = React.useState(1)
  const [loading, setLoading] = React.useState(true)
  const [loadingMore, setLoadingMore] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [filtersOpen, setFiltersOpen] = React.useState(false)
  const [priceDraft, setPriceDraft] = React.useState({ min: '', max: '' })
  const [trending, setTrending] = React.useState<string[]>([])
  const [orderFood, setOrderFood] = React.useState<SearchFood | null>(null)

  // Fetch page 1 whenever the URL changes
  React.useEffect(() => {
    const ctrl = new AbortController()
    setLoading(true)
    setError(null)
    setPage(1)
    setPriceDraft({ min: params.minPrice !== undefined ? String(params.minPrice) : '', max: params.maxPrice !== undefined ? String(params.maxPrice) : '' })
    searchCatalog({ ...params, page: 1, limit: PAGE_SIZE }, ctrl.signal)
      .then((res) => {
        setData(res)
        setFoods(res.foods)
        setRestaurants(res.restaurants)
        if (params.q) addRecentSearch(params.q)
      })
      .catch((e) => {
        if (ctrl.signal.aborted) return
        setError(e instanceof Error ? e.message : 'Search failed')
        setData(null)
      })
      .finally(() => { if (!ctrl.signal.aborted) setLoading(false) })
    return () => ctrl.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  React.useEffect(() => {
    void fetchTrendingSearches().then(setTrending)
  }, [])

  const update = (patch: Partial<CatalogSearchParams>) => {
    const next = { ...params, ...patch }
    router.push(`/search${toQueryString(next) ? `?${toQueryString(next)}` : ''}`, { scroll: false })
  }

  const loadMore = async () => {
    setLoadingMore(true)
    try {
      const res = await searchCatalog({ ...params, page: page + 1, limit: PAGE_SIZE })
      setFoods((f) => [...f, ...res.foods])
      setRestaurants((r) => [...r, ...res.restaurants])
      setPage(page + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load more results')
    } finally {
      setLoadingMore(false)
    }
  }

  const total = data?.total ?? { foods: 0, restaurants: 0 }
  const showFoods = params.type !== 'restaurants'
  const showShops = params.type !== 'foods'
  const shownFoods = params.type === 'all' ? foods.slice(0, 8) : foods
  const shownShops = params.type === 'all' ? restaurants.slice(0, 4) : restaurants
  const canLoadMore =
    (params.type === 'foods' && foods.length < total.foods) || (params.type === 'restaurants' && restaurants.length < total.restaurants)
  const activeFilterCount =
    (params.category?.length ?? 0) + (params.minPrice !== undefined || params.maxPrice !== undefined ? 1 : 0) + (params.minRating ? 1 : 0) + (params.openNow ? 1 : 0)
  const nothing = !loading && data && total.foods + total.restaurants === 0

  const filters = (
    <div className="space-y-6">
      <div>
        <h4 className="mb-2 text-sm font-bold text-gray-900">Category</h4>
        <div className="flex flex-wrap gap-2">
          {(data?.facets.categories ?? []).map((c) => {
            const on = params.category?.includes(c.name)
            return (
              <button
                key={c.name}
                type="button"
                onClick={() => update({ category: on ? params.category!.filter((x) => x !== c.name) : [...(params.category ?? []), c.name] })}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${on ? 'border-orange-500 bg-orange-500 text-white' : 'border-gray-200 bg-white text-gray-700 hover:border-orange-300'}`}
              >
                {c.name} <span className={on ? 'text-white/80' : 'text-gray-400'}>{c.count}</span>
              </button>
            )
          })}
          {!data?.facets.categories.length ? <p className="text-xs text-gray-400">No categories for this search</p> : null}
        </div>
      </div>

      <div>
        <h4 className="mb-2 text-sm font-bold text-gray-900">Price (USD)</h4>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            const min = priceDraft.min === '' ? undefined : Math.max(0, Number(priceDraft.min))
            const max = priceDraft.max === '' ? undefined : Math.max(0, Number(priceDraft.max))
            update(min !== undefined && max !== undefined && min > max ? { minPrice: max, maxPrice: min } : { minPrice: min, maxPrice: max })
          }}
        >
          <input type="number" min={0} step={0.5} inputMode="decimal" aria-label="Minimum price" placeholder={data?.facets.price ? `${data.facets.price.min}` : 'Min'} value={priceDraft.min} onChange={(e) => setPriceDraft({ ...priceDraft, min: e.target.value })} className="w-full rounded-xl border border-gray-200 px-3 py-1.5 text-sm outline-none focus:border-orange-400" />
          <span className="text-gray-400">–</span>
          <input type="number" min={0} step={0.5} inputMode="decimal" aria-label="Maximum price" placeholder={data?.facets.price ? `${data.facets.price.max}` : 'Max'} value={priceDraft.max} onChange={(e) => setPriceDraft({ ...priceDraft, max: e.target.value })} className="w-full rounded-xl border border-gray-200 px-3 py-1.5 text-sm outline-none focus:border-orange-400" />
          <button type="submit" className="rounded-xl bg-orange-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-orange-600">Go</button>
        </form>
        {data?.facets.price ? <p className="mt-1 text-xs text-gray-400">Dishes here cost ${data.facets.price.min} – ${data.facets.price.max}</p> : null}
      </div>

      <div>
        <h4 className="mb-2 text-sm font-bold text-gray-900">Restaurant rating</h4>
        <div className="flex flex-wrap gap-2">
          {RATING_OPTIONS.map((r) => {
            const on = (params.minRating ?? 0) === r
            return (
              <button key={r} type="button" onClick={() => update({ minRating: r || undefined })} className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold transition ${on ? 'border-orange-500 bg-orange-500 text-white' : 'border-gray-200 bg-white text-gray-700 hover:border-orange-300'}`}>
                {r ? <><Star className={`h-3 w-3 ${on ? 'fill-white' : 'fill-amber-400 text-amber-400'}`} />{r}+</> : 'Any'}
              </button>
            )
          })}
        </div>
      </div>

      <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl bg-orange-50/60 px-4 py-3">
        <span className="flex items-center gap-2 text-sm font-semibold text-gray-800"><Clock className="h-4 w-4 text-orange-500" /> Open now</span>
        <input type="checkbox" className="h-4 w-4 accent-orange-500" checked={!!params.openNow} onChange={(e) => update({ openNow: e.target.checked })} />
      </label>

      {activeFilterCount ? (
        <button type="button" onClick={() => update({ category: [], minPrice: undefined, maxPrice: undefined, minRating: undefined, openNow: false })} className="text-sm font-semibold text-orange-600 hover:underline">
          Clear all filters
        </button>
      ) : null}
    </div>
  )

  const tabs: Array<{ key: SearchType; label: string; icon: React.ReactNode; count?: number }> = [
    { key: 'all', label: 'All', icon: <LayoutGrid className="h-4 w-4" /> },
    { key: 'foods', label: 'Dishes', icon: <Utensils className="h-4 w-4" />, count: total.foods },
    { key: 'restaurants', label: 'Restaurants', icon: <Store className="h-4 w-4" />, count: total.restaurants },
  ]

  return (
    <div className="min-h-screen bg-gradient-to-b from-orange-50/60 via-white to-orange-50/40">
      {/* Search header */}
      <div className="border-b border-orange-100 bg-white/80 backdrop-blur">
        <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-10">
          <SearchBox variant="page" initialQuery={params.q} onSubmit={(q) => update({ q, page: undefined })} className="max-w-2xl" />
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-1 rounded-full bg-orange-50 p-1">
              {tabs.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => update({ type: t.key })}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-semibold transition ${params.type === t.key ? 'bg-orange-500 text-white shadow' : 'text-gray-600 hover:text-orange-600'}`}
                >
                  {t.icon}
                  {t.label}
                  {t.count !== undefined && data ? <span className={`rounded-full px-1.5 text-xs ${params.type === t.key ? 'bg-white/25' : 'bg-white text-gray-500'}`}>{t.count}</span> : null}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setFiltersOpen(true)} className="inline-flex items-center gap-2 rounded-full border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-700 lg:hidden">
                <SlidersHorizontal className="h-4 w-4" /> Filters{activeFilterCount ? ` (${activeFilterCount})` : ''}
              </button>
              <label className="flex items-center gap-2 text-sm text-gray-600">
                <span className="hidden sm:inline">Sort by</span>
                <select value={params.sort} onChange={(e) => update({ sort: e.target.value as SearchSort })} className="rounded-full border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-800 outline-none focus:border-orange-400">
                  {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </label>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto grid max-w-[1400px] grid-cols-1 gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[260px_1fr] lg:px-10">
        {/* Filters (desktop) */}
        <aside className="hidden lg:block">
          <div className="sticky top-24 rounded-[1.4rem] border border-gray-100 bg-white p-5 shadow-[0_10px_30px_-18px_rgba(15,23,42,0.3)]">
            <h3 className="mb-4 flex items-center gap-2 font-bold text-gray-900"><SlidersHorizontal className="h-4 w-4 text-orange-500" /> Filters</h3>
            {filters}
          </div>
        </aside>

        <main className="min-w-0 space-y-8">
          {/* Status line */}
          {data && !loading ? (
            <div className="space-y-2">
              <p className="text-sm text-gray-600">
                {params.q ? <>Results for <b className="text-gray-900">“{params.q}”</b>: </> : 'Browsing: '}
                {total.foods} dish{total.foods === 1 ? '' : 'es'} · {total.restaurants} restaurant{total.restaurants === 1 ? '' : 's'}
              </p>
              {data.didYouMean ? (
                <p className="text-sm text-gray-700">
                  Did you mean{' '}
                  <button type="button" onClick={() => update({ q: data.didYouMean! })} className="font-bold text-orange-600 underline underline-offset-2">{data.didYouMean}</button>?
                </p>
              ) : null}
              {data.partialMatch ? (
                <p className="flex items-center gap-1.5 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800"><Sparkles className="h-3.5 w-3.5" /> Nothing matched every word, so these results match some of them.</p>
              ) : data.approximate ? (
                <p className="flex items-center gap-1.5 text-xs text-gray-500"><Sparkles className="h-3.5 w-3.5 text-orange-400" /> Including similar spellings and related words (e.g. “cà phê” ↔ coffee).</p>
              ) : null}
            </div>
          ) : null}

          {error ? <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p> : null}

          {loading ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-72 animate-pulse rounded-[1.4rem] bg-white" />)}
            </div>
          ) : nothing ? (
            <div className="rounded-[1.4rem] border border-dashed border-orange-200 bg-white px-6 py-14 text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-orange-50 text-orange-500"><SearchX className="h-8 w-8" /></div>
              <h3 className="text-lg font-bold text-gray-900">No dishes or restaurants found{params.q ? <> for “{params.q}”</> : null}</h3>
              <p className="mx-auto mt-1 max-w-md text-sm text-gray-500">
                {activeFilterCount ? 'Try removing some filters, ' : 'Try '}a shorter word, or the dish in English or Vietnamese (e.g. “gà” or “chicken”).
              </p>
              {data?.didYouMean ? (
                <button type="button" onClick={() => update({ q: data.didYouMean! })} className="mt-4 rounded-full bg-orange-500 px-5 py-2 text-sm font-semibold text-white hover:bg-orange-600">Search “{data.didYouMean}” instead</button>
              ) : null}
              {trending.length ? (
                <div className="mt-6">
                  <p className="mb-2 flex items-center justify-center gap-1 text-xs font-semibold uppercase tracking-wide text-gray-400"><TrendingUp className="h-3.5 w-3.5" /> Popular right now</p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {trending.map((t) => <button key={t} type="button" onClick={() => update({ q: t, category: [] })} className="rounded-full border border-orange-200 bg-white px-3 py-1 text-sm text-orange-700 hover:bg-orange-50">{t}</button>)}
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <>
              {showShops && shownShops.length ? (
                <section>
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="flex items-center gap-2 text-lg font-extrabold text-gray-900"><Store className="h-5 w-5 text-orange-500" /> Restaurants</h2>
                    {params.type === 'all' && total.restaurants > shownShops.length ? <button type="button" onClick={() => update({ type: 'restaurants' })} className="text-sm font-semibold text-orange-600 hover:underline">See all {total.restaurants}</button> : null}
                  </div>
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
                    {shownShops.map((r) => (
                      <div key={r.id} className="flex flex-col gap-2">
                        <RestaurantCard
                          restaurant={{
                            enterpriseId: r.id,
                            accountId: '',
                            enterpriseName: r.name,
                            address: r.address,
                            description: r.description,
                            avatarUrl: r.avatarUrl,
                            status: r.isOpenNow ? 'open' : 'closed',
                            rating: r.rating,
                            totalReviews: r.totalReviews,
                            deliveryTime: r.deliveryTime,
                          }}
                        />
                        {r.matchingDishes.length ? (
                          <p className="px-2 text-xs text-gray-500">Serves: <span className="font-medium text-gray-700">{r.matchingDishes.join(', ')}</span></p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}

              {showFoods && shownFoods.length ? (
                <section>
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="flex items-center gap-2 text-lg font-extrabold text-gray-900"><Utensils className="h-5 w-5 text-orange-500" /> Dishes</h2>
                    {params.type === 'all' && total.foods > shownFoods.length ? <button type="button" onClick={() => update({ type: 'foods' })} className="text-sm font-semibold text-orange-600 hover:underline">See all {total.foods}</button> : null}
                  </div>
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
                    {shownFoods.map((f) => (
                      <div key={f.foodId} className="relative">
                        <FoodCard food={f} searchQuery={params.q} onOrderNow={() => setOrderFood(f)} />
                        {f.restaurantOpen === false ? <span className="absolute left-2 top-2 rounded-full bg-gray-900/70 px-2 py-0.5 text-[11px] font-semibold text-white">Restaurant closed</span> : null}
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}

              {canLoadMore ? (
                <div className="flex justify-center">
                  <button type="button" onClick={() => void loadMore()} disabled={loadingMore} className="inline-flex items-center gap-2 rounded-full border border-orange-200 bg-white px-6 py-2.5 text-sm font-semibold text-orange-600 shadow-sm hover:bg-orange-500 hover:text-white disabled:opacity-60">
                    {loadingMore ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Show more ({params.type === 'foods' ? total.foods - foods.length : total.restaurants - restaurants.length} left)
                  </button>
                </div>
              ) : null}

              {params.q ? null : (
                <p className="text-center text-xs text-gray-400">
                  Tip: search works in English and Vietnamese, with or without accents. <Link href="/restaurants" className="text-orange-600 hover:underline">Browse all restaurants</Link>
                </p>
              )}
            </>
          )}
        </main>
      </div>

      {/* Filters (mobile sheet) */}
      {filtersOpen ? (
        <div className="fixed inset-0 z-[60] lg:hidden">
          <button type="button" aria-label="Close filters" className="absolute inset-0 bg-black/40" onClick={() => setFiltersOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-[1.4rem] bg-white p-5">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-bold text-gray-900">Filters</h3>
              <button type="button" onClick={() => setFiltersOpen(false)} aria-label="Close" className="rounded-full p-1.5 hover:bg-gray-100"><X className="h-5 w-5" /></button>
            </div>
            {filters}
            <button type="button" onClick={() => setFiltersOpen(false)} className="mt-6 w-full rounded-full bg-orange-500 py-3 font-semibold text-white">
              Show {total.foods + total.restaurants} results
            </button>
          </div>
        </div>
      ) : null}

      {orderFood ? (
        <OrderModal
          isOpen
          onClose={() => setOrderFood(null)}
          food={orderFood}
          restaurant={{
            id: orderFood.restaurantId,
            name: (orderFood as SearchFood & { restaurant?: { name?: string } }).restaurant?.name ?? orderFood.restaurantName ?? 'Restaurant',
            rating: (orderFood as SearchFood & { restaurant?: { rating?: number } }).restaurant?.rating ?? 0,
            deliveryTime: (orderFood as SearchFood & { restaurant?: { deliveryTime?: string } }).restaurant?.deliveryTime ?? '30-45 min',
            logo: (orderFood as SearchFood & { restaurant?: { avatarUrl?: string } }).restaurant?.avatarUrl ?? null,
          }}
        />
      ) : null}
    </div>
  )
}
