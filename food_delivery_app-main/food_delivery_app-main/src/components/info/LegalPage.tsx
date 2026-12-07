import type { ReactNode } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { CalendarDays, Mail, ArrowRight } from 'lucide-react'
import InfoHero, { unsplash } from './InfoHero'

export interface LegalSection {
  id: string
  title: string
  icon: ReactNode
  body: ReactNode
}

interface LegalPageProps {
  crumb: string
  eyebrow: string
  eyebrowIcon: ReactNode
  title: ReactNode
  subtitle: string
  heroImageId: string
  sideImageId: string
  updated: string
  /** Short highlight cards shown above the sections. */
  highlights: Array<{ icon: ReactNode; title: string; text: string }>
  sections: LegalSection[]
}

/** Shared layout for Privacy / Terms / Accessibility: hero, highlights, sticky table of contents, section cards. */
export default function LegalPage(p: LegalPageProps) {
  return (
    <div className="bg-[#fffaf5] text-gray-800">
      <InfoHero crumb={p.crumb} eyebrow={p.eyebrow} eyebrowIcon={p.eyebrowIcon} title={p.title} subtitle={p.subtitle} imageId={p.heroImageId}>
        <span className="inline-flex items-center gap-2 rounded-full bg-black/20 px-4 py-2 text-sm font-semibold text-white ring-1 ring-white/20 backdrop-blur">
          <CalendarDays className="h-4 w-4 text-yellow-200" /> Last updated {p.updated}
        </span>
      </InfoHero>

      <div className="mx-auto max-w-[1200px] px-4 pb-20 sm:px-6 lg:px-10">
        {/* Highlights overlap the hero wave */}
        <div className="relative z-10 -mt-14 grid gap-4 sm:grid-cols-3">
          {p.highlights.map((h) => (
            <div key={h.title} className="rounded-2xl border border-orange-100 bg-white p-5 shadow-[0_18px_40px_-24px_rgba(234,88,12,0.45)]">
              <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-orange-600 hf-grad-tile text-white shadow-md shadow-orange-200">
                {h.icon}
              </span>
              <h3 className="font-bold text-gray-900">{h.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-gray-600">{h.text}</p>
            </div>
          ))}
        </div>

        <div className="mt-12 grid gap-8 lg:grid-cols-[260px_1fr]">
          {/* Table of contents */}
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <nav aria-label="On this page" className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
              <p className="mb-3 text-xs font-bold uppercase tracking-wider text-orange-600">On this page</p>
              <ol className="space-y-1">
                {p.sections.map((s, i) => (
                  <li key={s.id}>
                    <a href={`#${s.id}`} className="group flex items-center gap-3 rounded-lg px-2 py-2 text-sm text-gray-600 transition hover:bg-orange-50 hover:text-orange-700">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-orange-100 text-xs font-bold text-orange-700 group-hover:bg-orange-500 group-hover:text-white">
                        {i + 1}
                      </span>
                      {s.title}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>

            <div className="relative mt-6 hidden overflow-hidden rounded-2xl bg-orange-700 lg:block">
              <Image src={unsplash(p.sideImageId, 520, 640)} alt="" width={260} height={320} className="h-72 w-full object-cover" />
              <div className="absolute inset-0 hf-overlay-card" />
              <div className="absolute inset-x-0 bottom-0 p-5 text-white [text-shadow:0_1px_6px_rgba(0,0,0,0.4)]">
                <p className="font-bold">Questions?</p>
                <p className="mt-1 text-sm text-white/95">Our team answers within one business day.</p>
                <Link href="/contact" className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-yellow-200 hover:underline">
                  Contact us <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </aside>

          {/* Sections */}
          <div className="space-y-5">
            {p.sections.map((s, i) => (
              <section
                key={s.id}
                id={s.id}
                className="scroll-mt-24 rounded-2xl border border-gray-100 bg-white p-6 shadow-sm transition hover:border-orange-200 hover:shadow-md sm:p-8"
              >
                <div className="mb-4 flex items-center gap-4">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-orange-50 text-orange-600 ring-1 ring-orange-100">
                    {s.icon}
                  </span>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-orange-500">Section {i + 1}</p>
                    <h2 className="text-xl font-bold text-gray-900">{s.title}</h2>
                  </div>
                </div>
                <div className="space-y-3 leading-relaxed text-gray-600 [&_li]:relative [&_li]:pl-6 [&_li]:before:absolute [&_li]:before:left-0 [&_li]:before:top-[0.6em] [&_li]:before:h-2 [&_li]:before:w-2 [&_li]:before:rounded-full [&_li]:before:bg-orange-400 [&_strong]:text-gray-900 [&_ul]:space-y-2">
                  {s.body}
                </div>
              </section>
            ))}

            <div className="flex flex-col items-start gap-4 rounded-2xl bg-orange-600 hf-grad-cta p-6 text-white shadow-lg shadow-orange-200 sm:flex-row sm:items-center sm:justify-between sm:p-8">
              <div className="flex items-center gap-4">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20"><Mail className="h-6 w-6" /></span>
                <div>
                  <p className="text-lg font-bold">Still have a question?</p>
                  <p className="text-sm text-white/95">Write to support@hanala.food or send us a message.</p>
                </div>
              </div>
              <Link href="/contact" className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-orange-600 shadow hover:bg-orange-50">
                Contact us <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
