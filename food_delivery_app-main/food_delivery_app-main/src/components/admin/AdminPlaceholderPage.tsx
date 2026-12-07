import Link from 'next/link'
import { Construction, ArrowLeft } from 'lucide-react'
import AdminPageHeader, { adminPrimaryButton } from '@/components/admin/shared/AdminPageHeader'

export default function AdminPlaceholderPage({
  title,
  description,
}: {
  title: string
  description: string
}) {
  return (
    <div className="space-y-6">
      <AdminPageHeader icon={<Construction className="h-6 w-6" />} title={title} subtitle={description} />

      <div className="rounded-[1.4rem] border border-dashed border-orange-200 bg-white px-6 py-14 text-center shadow-[0_10px_30px_-18px_rgba(15,23,42,0.3)]">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-orange-50 text-orange-500">
          <Construction className="h-8 w-8" />
        </div>
        <h2 className="text-lg font-bold text-gray-900">This section is under construction</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-gray-500">
          The screen will be enabled once its backend API is available.
        </p>
        <Link href="/admin/dashboard" className={`${adminPrimaryButton} mt-6`}>
          <ArrowLeft className="h-4 w-4" />
          Back to dashboard
        </Link>
      </div>
    </div>
  )
}
