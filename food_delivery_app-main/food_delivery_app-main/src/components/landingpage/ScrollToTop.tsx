'use client'
import React from 'react'
import { ArrowUp } from 'lucide-react'

/** Floating orange "back to top" button that appears after scrolling down. */
export default function ScrollToTop() {
  const [visible, setVisible] = React.useState(false)

  React.useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 400)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <button
      type="button"
      aria-label="Back to top"
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      className={[
        'fixed bottom-6 left-6 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-orange-500 text-white ring-4 ring-white shadow-[0_12px_24px_-10px_rgba(249,115,22,0.9)] transition-all duration-300 hover:bg-orange-600',
        visible ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-4 opacity-0',
      ].join(' ')}
    >
      <ArrowUp className="h-5 w-5" />
    </button>
  )
}
