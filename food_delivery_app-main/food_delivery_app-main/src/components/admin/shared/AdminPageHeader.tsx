import React from 'react'

interface AdminPageHeaderProps {
  icon: React.ReactNode
  title: string
  /** Part of the title shown in orange */
  highlight?: string
  subtitle?: string
  actions?: React.ReactNode
}

/** Compact admin page heading in the brand style (orange badge + two-tone title). */
export default function AdminPageHeader({ icon, title, highlight, subtitle, actions }: AdminPageHeaderProps) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-3">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-orange-100/80 text-orange-500 shadow-[inset_0_0_0_5px_rgba(255,237,213,0.7)]">
          {icon}
        </div>
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-gray-900 sm:text-2xl">
            {title}
            {highlight ? <span className="text-orange-500"> {highlight}</span> : null}
          </h1>
          {subtitle ? <p className="mt-0.5 text-sm text-gray-500">{subtitle}</p> : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  )
}

/** Primary orange pill button classes for admin actions. */
export const adminPrimaryButton =
  'inline-flex items-center gap-2 rounded-full bg-orange-500 px-5 py-2.5 text-sm font-semibold text-white shadow-[0_8px_16px_-8px_rgba(249,115,22,0.9)] transition hover:bg-orange-600 disabled:cursor-not-allowed disabled:bg-orange-300 disabled:shadow-none'
