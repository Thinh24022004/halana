"use client"
import { Suspense } from 'react'
import SearchResultsPage from '@/components/search/SearchResultsPage'

// useSearchParams() needs a Suspense boundary for static rendering (Next.js 15)
export default function SearchPage() {
  return (
    <Suspense fallback={null}>
      <SearchResultsPage />
    </Suspense>
  )
}
