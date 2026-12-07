import type { ReactNode } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'

export const unsplash = (id: string, w = 1200, h = 800) =>
  `https://images.unsplash.com/${id}?w=${w}&h=${h}&fit=crop&q=80`

interface InfoHeroProps {
  /** Small pill above the title. */
  eyebrow: string
  eyebrowIcon: ReactNode
  title: ReactNode
  subtitle: string
  /** Unsplash photo id used as the background. */
  imageId: string
  /** Breadcrumb label for the current page. */
  crumb: string
  /** Optional extra row under the subtitle (stats, buttons…). */
  children?: ReactNode
}

/** Orange photo hero shared by the company / contact / legal pages. */
export default function InfoHero({ eyebrow, eyebrowIcon, title, subtitle, imageId, crumb, children }: InfoHeroProps) {
  return (
    <section data-keep-colors className="relative isolate overflow-hidden bg-orange-600">
      <div className="absolute inset-0 -z-10 bg-orange-700" aria-hidden>
        <Image src={unsplash(imageId, 1920, 760)} alt="" fill priority sizes="100vw" className="object-cover" />
        <div className="absolute inset-0 hf-overlay-hero" />
        <div
          className="absolute inset-0 opacity-20"
          style={{ backgroundImage: 'radial-gradient(rgba(255,255,255,0.7) 1px, transparent 1px)', backgroundSize: '22px 22px' }}
        />
        <div className="absolute -left-20 -top-20 h-72 w-72 rounded-full border-[30px] border-white/10" />
        <div className="absolute -bottom-10 right-[20%] h-40 w-40 rounded-full bg-yellow-300/25 blur-2xl" />
      </div>

      <div className="mx-auto max-w-[1200px] px-4 pb-24 pt-10 sm:px-6 lg:px-10 lg:pb-28 lg:pt-12">
        <nav aria-label="Breadcrumb" className="mb-8 flex items-center gap-1.5 text-sm font-medium text-white/95">
          <Link href="/" className="hover:text-white hover:underline">Home</Link>
          <ChevronRight className="h-4 w-4" aria-hidden />
          <span className="font-semibold text-white">{crumb}</span>
        </nav>
        <span className="mb-5 inline-flex items-center gap-2 rounded-full bg-black/25 px-4 py-1.5 text-sm font-semibold text-white ring-1 ring-white/30 backdrop-blur">
          <span className="text-yellow-200">{eyebrowIcon}</span>
          {eyebrow}
        </span>
        <h1 className="max-w-3xl text-4xl font-extrabold leading-tight tracking-tight text-white [text-shadow:0_2px_12px_rgba(0,0,0,0.3)] sm:text-5xl lg:text-6xl">
          {title}
        </h1>
        <p className="mt-4 max-w-2xl text-lg font-medium text-white [text-shadow:0_1px_8px_rgba(0,0,0,0.35)]">{subtitle}</p>
        {children ? <div className="mt-8">{children}</div> : null}
      </div>

      <svg className="absolute bottom-0 left-0 w-full text-[#fffaf5]" viewBox="0 0 1440 80" preserveAspectRatio="none" aria-hidden>
        <path fill="currentColor" d="M0 48C240 88 480 88 720 56C960 24 1200 16 1440 40V80H0Z" />
      </svg>
    </section>
  )
}
