import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { Headset, Mail, Phone, MapPin, Clock, Store, LifeBuoy, ArrowRight } from 'lucide-react'
import InfoHero, { unsplash } from '@/components/info/InfoHero'
import ContactForm from '@/components/info/ContactForm'

export const metadata: Metadata = {
  title: 'Contact Us | Hanala Food',
  description: 'Get in touch with Hanala Food. We would love to hear from you.',
}

const CHANNELS = [
  { icon: <Mail className="h-5 w-5" />, title: 'Email us', value: 'support@hanala.food', href: 'mailto:support@hanala.food', note: 'Reply within 1 business day' },
  { icon: <Phone className="h-5 w-5" />, title: 'Call us', value: '+84 123 456 789', href: 'tel:+84123456789', note: 'Daily, 8:00 – 22:00' },
  { icon: <MapPin className="h-5 w-5" />, title: 'Visit us', value: '123 Nguyen Hue, District 1', href: 'https://maps.google.com/?q=123+Nguyen+Hue+District+1+Ho+Chi+Minh+City', note: 'Ho Chi Minh City' },
]

export default function ContactPage() {
  return (
    <div className="bg-[#fffaf5] text-gray-800">
      <InfoHero
        crumb="Contact us"
        eyebrow="We're here to help"
        eyebrowIcon={<Headset className="h-4 w-4" />}
        title={<>Let’s <span className="text-yellow-200">talk</span></>}
        subtitle="Questions about an order, a partnership or just want to say hi? Send us a message and our team will get back to you."
        imageId="photo-1552566626-52f8b828add9"
      />

      <div className="mx-auto max-w-[1200px] space-y-12 px-4 pb-20 sm:px-6 lg:px-10">
        {/* Contact channels */}
        <div className="relative z-10 -mt-14 grid gap-4 md:grid-cols-3">
          {CHANNELS.map((c) => (
            <a
              key={c.title}
              href={c.href}
              target={c.href.startsWith('http') ? '_blank' : undefined}
              rel={c.href.startsWith('http') ? 'noopener noreferrer' : undefined}
              className="group flex items-start gap-4 rounded-2xl border border-orange-100 bg-white p-5 shadow-[0_18px_40px_-24px_rgba(234,88,12,0.45)] transition hover:-translate-y-0.5 hover:border-orange-300"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-orange-600 hf-grad-tile text-white shadow-md shadow-orange-200">{c.icon}</span>
              <span>
                <span className="block text-sm font-semibold text-gray-500">{c.title}</span>
                <span className="block font-bold text-gray-900 group-hover:text-orange-600">{c.value}</span>
                <span className="mt-0.5 block text-xs text-gray-500">{c.note}</span>
              </span>
            </a>
          ))}
        </div>

        {/* Form + side panel */}
        <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
          <div className="rounded-3xl border border-gray-100 bg-white p-6 shadow-sm sm:p-10">
            <h2 className="text-2xl font-extrabold text-gray-900 sm:text-3xl">Send us a message</h2>
            <p className="mt-1 mb-8 text-gray-500">Fill in the form and we’ll reply to your email.</p>
            <ContactForm />
          </div>

          <div className="space-y-6">
            <div className="relative overflow-hidden rounded-3xl bg-orange-700 shadow-lg">
              <Image src={unsplash('photo-1600880292203-757bb62b4baf', 700, 520)} alt="Our support team at work" width={700} height={520} className="h-64 w-full object-cover" />
              <div className="absolute inset-0 hf-overlay-card" />
              <div className="absolute inset-x-0 bottom-0 flex items-center gap-3 p-5 text-white [text-shadow:0_1px_6px_rgba(0,0,0,0.4)]">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/20 backdrop-blur"><Clock className="h-5 w-5" /></span>
                <div>
                  <p className="font-bold">Support hours</p>
                  <p className="text-sm text-white/95">Every day · 8:00 – 22:00 (GMT+7)</p>
                </div>
              </div>
            </div>

            <Link href="/profile/support" className="group flex items-center gap-4 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm transition hover:border-orange-300">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-orange-50 text-orange-600"><LifeBuoy className="h-6 w-6" /></span>
              <span className="flex-1">
                <span className="block font-bold text-gray-900">Problem with an order?</span>
                <span className="block text-sm text-gray-500">Track your support tickets in your profile.</span>
              </span>
              <ArrowRight className="h-5 w-5 text-orange-500 transition group-hover:translate-x-1" />
            </Link>

            <Link href="/signup" className="group flex items-center gap-4 rounded-2xl bg-orange-600 hf-grad-cta p-5 text-white shadow-lg shadow-orange-200">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/20"><Store className="h-6 w-6" /></span>
              <span className="flex-1">
                <span className="block font-bold">Own a restaurant?</span>
                <span className="block text-sm text-white/95">Partner with Hanala Food and reach more customers.</span>
              </span>
              <ArrowRight className="h-5 w-5 transition group-hover:translate-x-1" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
