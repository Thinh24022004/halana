'use client'
/**
 * Search input with live suggestions (dishes, restaurants, categories), recent and
 * trending searches, and full keyboard support (↑ ↓ Enter Esc). ARIA combobox pattern.
 */
import React from 'react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { Search, Clock, TrendingUp, X, Store, Tag, Loader2, Star } from 'lucide-react'
import { useT } from '@/lib/ui-i18n'
import {
  addRecentSearch,
  fetchSearchSuggestions,
  fetchTrendingSearches,
  getRecentSearches,
  removeRecentSearch,
  type SearchSuggestions,
} from '@/services/search.service'

type Option =
  | { kind: 'query'; label: string; icon: 'recent' | 'trending' | 'search' }
  | { kind: 'food'; id: string; label: string; sub: string; price: number; imageUrl: string | null }
  | { kind: 'restaurant'; id: string; label: string; sub: string; imageUrl: string | null; rating: number; open: boolean }
  | { kind: 'category'; label: string; count: number }

interface SearchBoxProps {
  initialQuery?: string
  placeholder?: string
  /** Called on submit instead of navigating to /search (e.g. to keep other filters) */
  onSubmit?: (query: string) => void
  variant?: 'hero' | 'page'
  autoFocus?: boolean
  className?: string
}

const fmt = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n)

/** Bold the parts of `text` that match the query words (accent-insensitive). */
function Highlight({ text, query }: { text: string; query: string }) {
  const strip = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase()
  const words = strip(query).split(/\s+/).filter((w) => w.length > 0)
  if (!words.length) return <>{text}</>
  const plain = strip(text)
  const marks = new Array(text.length).fill(false)
  for (const w of words) {
    let i = plain.indexOf(w)
    while (i !== -1) {
      for (let k = i; k < i + w.length; k++) marks[k] = true
      i = plain.indexOf(w, i + w.length)
    }
  }
  const parts: React.ReactNode[] = []
  let start = 0
  for (let i = 1; i <= text.length; i++) {
    if (i === text.length || marks[i] !== marks[start]) {
      const chunk = text.slice(start, i)
      parts.push(marks[start] ? <mark key={start} className="bg-transparent font-bold text-orange-600">{chunk}</mark> : chunk)
      start = i
    }
  }
  return <>{parts}</>
}

export default function SearchBox({
  initialQuery = '',
  placeholder = 'Search dishes or restaurants…',
  onSubmit,
  variant = 'hero',
  autoFocus,
  className = '',
}: SearchBoxProps) {
  const router = useRouter()
  const [query, setQuery] = React.useState(initialQuery)
  const { t } = useT()
  const [open, setOpen] = React.useState(false)
  const [active, setActive] = React.useState(-1)
  const [loading, setLoading] = React.useState(false)
  const [suggestions, setSuggestions] = React.useState<SearchSuggestions | null>(null)
  const [recent, setRecent] = React.useState<string[]>([])
  const [trending, setTrending] = React.useState<string[]>([])
  const [emptyHint, setEmptyHint] = React.useState(false)
  const wrapRef = React.useRef<HTMLDivElement | null>(null)
  const inputRef = React.useRef<HTMLInputElement | null>(null)
  const listId = React.useId()

  React.useEffect(() => setQuery(initialQuery), [initialQuery])

  // Recent + trending (loaded once, refreshed when the box opens)
  const trendingLoaded = React.useRef(false)
  const openBox = () => {
    setRecent(getRecentSearches())
    if (!trendingLoaded.current) {
      trendingLoaded.current = true
      void fetchTrendingSearches().then(setTrending)
    }
    setOpen(true)
  }

  // Debounced suggestions; stale requests are aborted
  React.useEffect(() => {
    const q = query.trim()
    if (!q) {
      setSuggestions(null)
      setLoading(false)
      return
    }
    const ctrl = new AbortController()
    setLoading(true)
    const t = setTimeout(() => {
      fetchSearchSuggestions(q, ctrl.signal)
        .then((s) => setSuggestions(s))
        .catch(() => { if (!ctrl.signal.aborted) setSuggestions(null) })
        .finally(() => { if (!ctrl.signal.aborted) setLoading(false) })
    }, 160)
    return () => {
      clearTimeout(t)
      ctrl.abort()
    }
  }, [query])

  // Close when clicking outside
  React.useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [])

  const q = query.trim()
  const options: Option[] = React.useMemo(() => {
    if (!q) {
      return [
        ...recent.map((label) => ({ kind: 'query' as const, label, icon: 'recent' as const })),
        ...trending.filter((t) => !recent.some((r) => r.toLowerCase() === t.toLowerCase())).slice(0, 6).map((label) => ({ kind: 'query' as const, label, icon: 'trending' as const })),
      ]
    }
    const s = suggestions
    return [
      { kind: 'query', label: q, icon: 'search' },
      ...(s?.foods ?? []).map((f) => ({ kind: 'food' as const, id: f.id, label: f.name, sub: `${f.restaurantName} · ${f.category}`, price: f.price, imageUrl: f.imageUrl })),
      ...(s?.restaurants ?? []).map((r) => ({ kind: 'restaurant' as const, id: r.id, label: r.name, sub: r.address, imageUrl: r.avatarUrl, rating: r.rating, open: r.isOpenNow })),
      ...(s?.categories ?? []).map((c) => ({ kind: 'category' as const, label: c.name, count: c.count })),
    ]
  }, [q, suggestions, recent, trending])

  React.useEffect(() => setActive(-1), [options.length, q])

  const go = (text: string) => {
    const term = text.trim()
    if (!term) {
      setEmptyHint(true)
      inputRef.current?.focus()
      return
    }
    addRecentSearch(term)
    setOpen(false)
    setQuery(term)
    if (onSubmit) onSubmit(term)
    else router.push(`/search?q=${encodeURIComponent(term)}`)
  }

  const choose = (o: Option) => {
    if (o.kind === 'query') return go(o.label)
    setOpen(false)
    if (o.kind === 'food') {
      addRecentSearch(o.label)
      router.push(`/search?q=${encodeURIComponent(o.label)}&type=foods`)
    } else if (o.kind === 'restaurant') {
      addRecentSearch(o.label)
      router.push(`/restaurants/${encodeURIComponent(o.id)}`)
    } else {
      router.push(`/search?type=foods&category=${encodeURIComponent(o.label)}`)
    }
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!open) openBox()
      setActive((i) => (options.length ? (i + 1) % options.length : -1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => (options.length ? (i <= 0 ? options.length - 1 : i - 1) : -1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (open && active >= 0 && options[active]) choose(options[active])
      else go(query)
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  const hero = variant === 'hero'
  const showPanel = open && options.length > 0

  // group headers
  let lastGroup = ''
  const groupOf = (o: Option) =>
    o.kind === 'query' ? (o.icon === 'recent' ? 'Recent searches' : o.icon === 'trending' ? 'Trending now' : '') : o.kind === 'food' ? 'Dishes' : o.kind === 'restaurant' ? 'Restaurants' : 'Categories'

  return (
    <div ref={wrapRef} className={`relative ${className}`}>
      <div
        className={`flex items-center rounded-full bg-white p-1.5 transition ${hero ? 'shadow-[0_20px_40px_-20px_rgba(0,0,0,0.5)]' : 'border border-gray-200 shadow-sm focus-within:border-orange-400 focus-within:ring-2 focus-within:ring-orange-100'} ${emptyHint ? 'ring-4 ring-yellow-200' : ''}`}
      >
        <div className="flex flex-1 items-center px-4">
          <Search className="mr-2 h-5 w-5 shrink-0 text-orange-500" />
          <input
            ref={inputRef}
            type="search"
            role="combobox"
            aria-expanded={showPanel}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
            aria-label="Search dishes or restaurants"
            autoComplete="off"
            autoFocus={autoFocus}
            maxLength={100}
            placeholder={placeholder}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setEmptyHint(false); if (!open) openBox() }}
            onFocus={openBox}
            onKeyDown={onKeyDown}
            className="min-w-0 flex-1 bg-transparent py-2 text-gray-800 placeholder-gray-400 outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {loading && q ? <Loader2 className="ml-2 h-4 w-4 animate-spin text-orange-400" /> : null}
          {query ? (
            <button type="button" aria-label="Clear search" onClick={() => { setQuery(''); inputRef.current?.focus() }} className="ml-1 rounded-full p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600">
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => go(query)}
          className="flex items-center gap-2 rounded-full bg-orange-500 px-6 py-3 font-semibold text-white shadow-md transition-colors hover:bg-orange-600"
          aria-label="Search"
        >
          <Search className="h-4 w-4" />
          <span className="hidden sm:inline">{hero ? t('Find Food') : t('Search')}</span>
        </button>
      </div>
      {emptyHint ? <p className={`mt-2 pl-4 text-sm font-medium ${hero ? 'text-yellow-100' : 'text-orange-600'}`} role="alert">Type a dish, restaurant or category, e.g. “pizza”, “phở”, “cà phê”.</p> : null}

      {showPanel ? (
        <ul id={listId} role="listbox" className="absolute left-0 right-0 z-50 mt-2 max-h-[70vh] overflow-y-auto rounded-2xl border border-orange-100 bg-white py-2 text-left shadow-2xl">
          {options.map((o, i) => {
            const group = groupOf(o)
            const header = group && group !== lastGroup ? group : null
            lastGroup = group
            const isActive = i === active
            return (
              <React.Fragment key={`${o.kind}-${'id' in o ? o.id : o.label}-${i}`}>
                {header ? <li role="presentation" className="px-4 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wide text-gray-400">{header}</li> : null}
                <li
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={isActive}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => { e.preventDefault(); choose(o) }}
                  className={`flex cursor-pointer items-center gap-3 px-4 py-2 ${isActive ? 'bg-orange-50' : ''}`}
                >
                  {o.kind === 'query' ? (
                    <>
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-100 text-gray-500">
                        {o.icon === 'recent' ? <Clock className="h-4 w-4" /> : o.icon === 'trending' ? <TrendingUp className="h-4 w-4 text-orange-500" /> : <Search className="h-4 w-4" />}
                      </span>
                      <span className="flex-1 truncate text-sm text-gray-800">
                        {o.icon === 'search' ? <>Search for “<b>{o.label}</b>”</> : o.label}
                      </span>
                      {o.icon === 'recent' ? (
                        <button
                          type="button"
                          aria-label={`Remove ${o.label} from recent searches`}
                          onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); removeRecentSearch(o.label); setRecent(getRecentSearches()) }}
                          className="rounded-full p-1 text-gray-400 hover:bg-gray-200 hover:text-gray-600"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </>
                  ) : o.kind === 'category' ? (
                    <>
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-orange-50 text-orange-500"><Tag className="h-4 w-4" /></span>
                      <span className="flex-1 truncate text-sm text-gray-800"><Highlight text={o.label} query={q} /></span>
                      <span className="text-xs text-gray-400">{o.count} dishes</span>
                    </>
                  ) : (
                    <>
                      <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-orange-50">
                        {o.imageUrl ? (
                          <Image src={o.imageUrl} alt="" fill sizes="40px" className="object-cover" />
                        ) : (
                          <span className="flex h-full w-full items-center justify-center text-orange-400">{o.kind === 'restaurant' ? <Store className="h-4 w-4" /> : '🍽️'}</span>
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-gray-900"><Highlight text={o.label} query={q} /></span>
                        <span className="block truncate text-xs text-gray-500">{o.sub}</span>
                      </span>
                      {o.kind === 'food' ? (
                        <span className="text-sm font-bold text-orange-600">{fmt(o.price)}</span>
                      ) : (
                        <span className="flex flex-col items-end gap-0.5 text-xs">
                          {o.rating > 0 ? <span className="flex items-center gap-0.5 font-semibold text-gray-700"><Star className="h-3 w-3 fill-amber-400 text-amber-400" />{o.rating.toFixed(1)}</span> : null}
                          <span className={o.open ? 'text-green-600' : 'text-gray-400'}>{o.open ? 'Open' : 'Closed'}</span>
                        </span>
                      )}
                    </>
                  )}
                </li>
              </React.Fragment>
            )
          })}
          {q && !loading && suggestions && !suggestions.foods.length && !suggestions.restaurants.length && !suggestions.categories.length ? (
            <li role="presentation" className="px-4 py-2 text-xs text-gray-500">No instant matches. Press Enter to search anyway — we also try spelling fixes.</li>
          ) : null}
        </ul>
      ) : null}
    </div>
  )
}
