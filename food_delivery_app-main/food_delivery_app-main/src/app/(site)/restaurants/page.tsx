'use client'

import React from 'react'
import { Search, X, Clock, Star, Store, SearchX, Loader2 } from 'lucide-react'
import RestaurantCard from '@/components/landingpage/RestaurantCard'
import SectionHeading from '@/components/landingpage/SectionHeading'
import { CategoryService, type CategoryDto } from '@/services/category.service'
import { searchCatalog, type CatalogSearchResult, type SearchSort } from '@/services/search.service'

const SORTS: Array<{ value: SearchSort; label: string }> = [
  { value: 'relevance', label: 'Recommended' },
  { value: 'rating', label: 'Top rated' },
  { value: 'newest', label: 'Newest' },
]

/** Restaurant directory with instant search and quick filters (uses GET /api/search?type=restaurants). */
export default function RestaurantsPage() {
  const [query, setQuery] = React.useState('')
  const [debounced, setDebounced] = React.useState('')
  const [openNow, setOpenNow] = React.useState(false)
  const [minRating, setMinRating] = React.useState<number | undefined>()
  const [category, setCategory] = React.useState<string | null>(null)
  const [sort, setSort] = React.useState<SearchSort>('relevance')
  const [categories, setCategories] = React.useState<CategoryDto[]>([])
  const [data, setData] = React.useState<CatalogSearchResult | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 250)
    return () => clearTimeout(t)
  }, [query])

  React.useEffect(() => {
    void CategoryService.getAll().then(setCategories)
  }, [])

  React.useEffect(() => {
    const ctrl = new AbortController()
    setLoading(true)
    setError(null)
    searchCatalog({ q: debounced, type: 'restaurants', sort, openNow, minRating, category: category ? [category] : [], limit: 48 }, ctrl.signal)
      .then(setData)
      .catch((e) => { if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : 'Failed to load restaurants') })
      .finally(() => { if (!ctrl.signal.aborted) setLoading(false) })
    return () => ctrl.abort()
  }, [debounced, sort, openNow, minRating, category])

  const restaurants = data?.restaurants ?? []
  const anyFilter = !!(debounced || openNow || minRating || category)
  const chip = (on: boolean) =>
    `inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-semibold transition ${on ? 'border-orange-500 bg-orange-500 text-white' : 'border-gray-200 bg-white text-gray-700 hover:border-orange-300'}`

  return (
    <div className="min-h-screen bg-gradient-to-b from-orange-50/60 via-white to-orange-50/40">
      <div className="mx-auto max-w-[1400px] space-y-6 px-4 py-10 sm:px-6 lg:px-10">
        <SectionHeading
          icon={<Store className="h-7 w-7" />}
          title="All"
          highlight="Restaurants"
          subtitle="Find a restaurant by name, dish or area"
        />

        {/* Search + filters */}
        <div className="space-y-4 rounded-[1.4rem] border border-gray-100 bg-white p-5 shadow-[0_10px_30px_-18px_rgba(15,23,42,0.3)]">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-orange-500" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                maxLength={100}
                placeholder='Try "pizza", "cà phê", "District 1"…'
                aria-label="Search restaurants"
                className="w-full rounded-full border border-gray-200 py-3 pl-12 pr-10 text-sm outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100 [&::-webkit-search-cancel-button]:hidden"
              />
              {query ? (
                <button type="button" aria-label="Clear" onClick={() => setQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-gray-400 hover:bg-gray-100">
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </div>
            <select value={sort} onChange={(e) => setSort(e.target.value as SearchSort)} aria-label="Sort restaurants" className="rounded-full border border-gray-200 bg-white px-4 py-3 text-sm font-semibold text-gray-800 outline-none focus:border-orange-400">
              {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={chip(openNow)} onClick={() => setOpenNow((v) => !v)}><Clock className="h-4 w-4" /> Open now</button>
            {[4, 4.5].map((r) => (
              <button key={r} type="button" className={chip(minRating === r)} onClick={() => setMinRating(minRating === r ? undefined : r)}>
                <Star className={`h-4 w-4 ${minRating === r ? 'fill-white' : 'fill-amber-400 text-amber-400'}`} /> {r}+
              </button>
            ))}
            <span className="mx-1 hidden h-9 w-px bg-gray-200 sm:block" aria-hidden />
            {categories.map((c) => (
              <button key={c.id} type="button" className={chip(category === c.name)} onClick={() => setCategory(category === c.name ? null : c.name)}>
                {c.name}
              </button>
            ))}
          </div>
        </div>

        {/* Results */}
        <div className="flex items-center justify-between text-sm text-gray-600">
          <span>{loading ? 'Searching…' : `${data?.total.restaurants ?? 0} restaurant${data?.total.restaurants === 1 ? '' : 's'}`}</span>
          {anyFilter ? (
            <button type="button" onClick={() => { setQuery(''); setOpenNow(false); setMinRating(undefined); setCategory(null) }} className="font-semibold text-orange-600 hover:underline">Clear filters</button>
          ) : null}
        </div>

        {error ? <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p> : null}

        {loading && !data ? (
          <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-orange-500" /></div>
        ) : restaurants.length === 0 ? (
          <div className="rounded-[1.4rem] border border-dashed border-orange-200 bg-white px-6 py-14 text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50 text-orange-500"><SearchX className="h-7 w-7" /></div>
            <p className="font-semibold text-gray-900">No restaurants match</p>
            <p className="mt-1 text-sm text-gray-500">
              {data?.didYouMean ? <>Did you mean <button type="button" className="font-bold text-orange-600 underline" onClick={() => setQuery(data.didYouMean!)}>{data.didYouMean}</button>? </> : null}
              Try fewer filters or another word.
            </p>
          </div>
        ) : (
          <div className={`grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4 transition-opacity ${loading ? 'opacity-60' : ''}`}>
            {restaurants.map((r) => (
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
                {r.matchingDishes.length ? <p className="px-2 text-xs text-gray-500">Serves: <span className="font-medium text-gray-700">{r.matchingDishes.join(', ')}</span></p> : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
