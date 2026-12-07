import React from 'react'

interface SectionHeadingProps {
  icon: React.ReactNode
  title: string
  highlight?: string
  subtitle?: string
  actions?: React.ReactNode
  className?: string
  align?: 'left' | 'center'
}

/**
 * Section heading in the "Popular Restaurants" style:
 * round orange icon badge, two-tone bold title, muted subtitle and a short orange underline.
 */
export default function SectionHeading({
  icon,
  title,
  highlight,
  subtitle,
  actions,
  className = '',
  align = 'left',
}: SectionHeadingProps) {
  const centered = align === 'center'
  return (
    <div
      className={[
        'relative flex flex-col gap-4 md:flex-row md:items-center',
        centered ? 'md:justify-center text-center' : 'md:justify-between',
        className,
      ].join(' ')}
    >
      <div className={['flex items-center gap-4 sm:gap-5', centered ? 'justify-center' : ''].join(' ')}>
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-orange-100/70 text-orange-500 shadow-[inset_0_0_0_6px_rgba(255,237,213,0.6)] sm:h-16 sm:w-16">
          {icon}
        </div>
        <div className={centered ? 'text-left' : ''}>
          <h2 className="text-2xl font-extrabold leading-tight tracking-tight text-gray-900 sm:text-3xl lg:text-4xl">
            {title}
            {highlight ? <span className="text-orange-500"> {highlight}</span> : null}
          </h2>
          {subtitle ? (
            <p className="mt-1 text-sm text-gray-500 sm:text-base">{subtitle}</p>
          ) : null}
          <span className="mt-3 block h-1 w-12 rounded-full bg-orange-500" aria-hidden />
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-3">{actions}</div> : null}
    </div>
  )
}

export function Leaf({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 24" className={className} aria-hidden>
      <path d="M2 20C8 4 26 0 38 3 33 16 18 25 2 20Z" fill="currentColor" />
      <path d="M4 19C14 13 24 8 34 5" stroke="white" strokeOpacity=".35" strokeWidth="1.2" fill="none" />
    </svg>
  )
}
