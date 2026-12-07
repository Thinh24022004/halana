'use client'
import type { ReactNode } from 'react'
import Link from 'next/link'
import { ChefHat } from 'lucide-react'
import { useT } from '@/lib/ui-i18n'

type Social = { label: string; href?: string; icon: ReactNode }

// Set the real profile URLs in .env (NEXT_PUBLIC_SOCIAL_*). Unset ones render as disabled.
const SOCIALS: Social[] = [
  {
    label: 'Instagram',
    href: process.env.NEXT_PUBLIC_SOCIAL_INSTAGRAM,
    icon: (
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
        <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
        <line x1="17.5" y1="6.5" x2="17.5" y2="6.51" />
      </svg>
    ),
  },
  {
    label: 'Facebook',
    href: process.env.NEXT_PUBLIC_SOCIAL_FACEBOOK,
    icon: (
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
      </svg>
    ),
  },
  {
    label: 'YouTube',
    href: process.env.NEXT_PUBLIC_SOCIAL_YOUTUBE,
    icon: (
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="5" width="18" height="14" rx="3" />
        <path d="M10 15l5-3-5-3v6z" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    label: 'LinkedIn',
    href: process.env.NEXT_PUBLIC_SOCIAL_LINKEDIN,
    icon: (
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-4 0v7h-4v-7a6 6 0 0 1 6-6z" />
        <rect x="2" y="9" width="4" height="12" />
        <circle cx="4" cy="4" r="2" />
      </svg>
    ),
  },
]

const COLUMNS = [
  {
    title: 'Explore',
    links: [
      { label: 'Home', href: '/' },
      { label: 'Restaurants', href: '/restaurants' },
      { label: 'Categories', href: '/#categories' },
    ],
  },
  {
    title: 'About us',
    links: [
      { label: 'Our company', href: '/about' },
      { label: 'Contact us', href: '/contact' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { label: 'Accessibility', href: '/accessibility' },
      { label: 'Privacy policy', href: '/privacy' },
      { label: 'Terms of use', href: '/terms' },
    ],
  },
]

export function Footer() {
  const { t } = useT()
  return (
    <footer className="border-t border-orange-100 bg-white">
      <div className="mx-auto max-w-[1400px] px-4 pb-6 pt-10 sm:px-6 lg:px-10">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-5">
          {/* Brand */}
          <div className="lg:col-span-2">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-orange-500 text-white">
                <ChefHat className="h-5 w-5" strokeWidth={2.2} />
              </span>
              <span className="text-xl font-extrabold tracking-tight text-gray-900">
                Hanala <span className="text-orange-500">Food</span>
              </span>
            </Link>
            <p className="mt-3 max-w-sm text-sm leading-6 text-gray-500">
              {t('Order delicious food from the best restaurants in Ho Chi Minh City, delivered fast to your door.')}
            </p>
            <div className="mt-4 flex gap-2">
              {SOCIALS.map((s) =>
                s.href ? (
                  <a
                    key={s.label}
                    href={s.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={s.label}
                    title={s.label}
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-orange-50 text-orange-500 transition hover:bg-orange-500 hover:text-white"
                  >
                    {s.icon}
                  </a>
                ) : (
                  <span
                    key={s.label}
                    aria-label={`${s.label} (not available yet)`}
                    title={`${s.label} — coming soon`}
                    className="flex h-10 w-10 cursor-not-allowed items-center justify-center rounded-full bg-gray-100 text-gray-400"
                  >
                    {s.icon}
                  </span>
                ),
              )}
            </div>
          </div>

          {COLUMNS.map((col) => (
            <div key={col.title}>
              <h4 className="mb-3 text-sm font-bold text-gray-900">{t(col.title)}</h4>
              <ul className="space-y-2 text-sm">
                {col.links.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className="text-gray-500 transition hover:text-orange-600">
                      {t(l.label)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-8 border-t border-gray-100 pt-4 text-center text-xs text-gray-500">
          &copy; {new Date().getFullYear()} Hanala Food. {t('All rights reserved.')}
        </div>
      </div>
    </footer>
  )
}
