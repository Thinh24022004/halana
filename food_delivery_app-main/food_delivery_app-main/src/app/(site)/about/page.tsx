import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { Building2, Target, Eye, Bike, UtensilsCrossed, Smartphone, Store, Users, Star, Clock, ArrowRight, Mail, Phone, MapPin, Flag, Rocket, Sparkles } from 'lucide-react'
import InfoHero, { unsplash } from '@/components/info/InfoHero'

export const metadata: Metadata = {
  title: 'About Us | Hanala Food',
  description: 'Hanala Food connects you with the best restaurants in Ho Chi Minh City.',
}

const STATS = [
  { icon: <Store className="h-5 w-5" />, value: '50+', label: 'Partner restaurants' },
  { icon: <Users className="h-5 w-5" />, value: '10k+', label: 'Happy customers' },
  { icon: <Clock className="h-5 w-5" />, value: '30 min', label: 'Average delivery' },
  { icon: <Star className="h-5 w-5 fill-current" />, value: '4.8', label: 'Average rating' },
]

const FEATURES = [
  { icon: <Bike className="h-6 w-6" />, title: 'Fast delivery', text: 'Hot meals at your door in 30–45 minutes, tracked in real time.', image: 'photo-1526367790999-0150786686a2' },
  { icon: <UtensilsCrossed className="h-6 w-6" />, title: 'Quality food', text: 'We partner with trusted kitchens that meet our quality and safety standards.', image: 'photo-1565299624946-b28f40a0ae38' },
  { icon: <Smartphone className="h-6 w-6" />, title: 'Easy ordering', text: 'Smart search, saved addresses and secure payments in a few taps.', image: 'photo-1600891964599-f61ba0e24092' },
]

const TIMELINE = [
  { icon: <Flag className="h-5 w-5" />, year: '2024', title: 'The idea', text: 'A small team in District 1 sets out to make ordering local food effortless.' },
  { icon: <Store className="h-5 w-5" />, year: '2025', title: 'First partners', text: 'Our first restaurants join, from Vietnamese favourites to international kitchens.' },
  { icon: <Rocket className="h-5 w-5" />, year: '2026', title: 'Growing together', text: 'Online payments, smart search and a portal for restaurants to grow their business.' },
]

export default function AboutPage() {
  return (
    <div className="bg-[#fffaf5] text-gray-800">
      <InfoHero
        crumb="Our company"
        eyebrow="About Hanala Food"
        eyebrowIcon={<Building2 className="h-4 w-4" />}
        title={<>Bringing the city’s <span className="text-yellow-200">best food</span> to your door</>}
        subtitle="We connect hungry people with the restaurants they love across Ho Chi Minh City — quickly, reliably and with a smile."
        imageId="photo-1517248135467-4c7edcad34c4"
      >
        <div className="flex flex-wrap gap-3">
          <Link href="/restaurants" className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-bold text-orange-600 shadow-lg hover:bg-orange-50">
            Explore restaurants <ArrowRight className="h-4 w-4" />
          </Link>
          <Link href="/contact" className="inline-flex items-center gap-2 rounded-full bg-white/15 px-6 py-3 text-sm font-bold text-white ring-1 ring-white/40 backdrop-blur hover:bg-white/25">
            Contact us
          </Link>
        </div>
      </InfoHero>

      <div className="mx-auto max-w-[1200px] space-y-20 px-4 pb-20 sm:px-6 lg:px-10">
        {/* Stats */}
        <div className="relative z-10 -mt-14 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {STATS.map((s) => (
            <div key={s.label} className="rounded-2xl border border-orange-100 bg-white p-5 text-center shadow-[0_18px_40px_-24px_rgba(234,88,12,0.45)]">
              <span className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-orange-50 text-orange-500">{s.icon}</span>
              <div className="text-3xl font-extrabold text-gray-900">{s.value}</div>
              <div className="text-sm text-gray-500">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Story */}
        <section className="grid items-center gap-12 lg:grid-cols-2">
          <div className="relative mx-auto h-[420px] w-full max-w-[520px]">
            <div className="absolute left-0 top-0 h-[300px] w-[68%] overflow-hidden rounded-3xl shadow-xl">
              <Image src={unsplash('photo-1556910103-1c02745aae4d', 700, 800)} alt="Chefs preparing food in a kitchen" fill sizes="(min-width:1024px) 360px, 70vw" className="object-cover" />
            </div>
            <div className="absolute bottom-0 right-0 h-[260px] w-[58%] overflow-hidden rounded-3xl border-[6px] border-[#fffaf5] shadow-xl">
              <Image src={unsplash('photo-1504674900247-0877df9cc836', 600, 600)} alt="A table of freshly cooked dishes" fill sizes="(min-width:1024px) 300px, 60vw" className="object-cover" />
            </div>
            <div className="absolute bottom-10 left-4 flex items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-xl">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-600 hf-grad-tile text-white"><Sparkles className="h-5 w-5" /></span>
              <div>
                <div className="text-sm font-bold text-gray-900">Since 2024</div>
                <div className="text-xs text-gray-500">Made in Saigon</div>
              </div>
            </div>
          </div>

          <div>
            <p className="text-sm font-bold uppercase tracking-wider text-orange-500">Our story</p>
            <h2 className="mt-2 text-3xl font-extrabold text-gray-900 sm:text-4xl">From a small idea to the city’s food companion</h2>
            <div className="mt-5 space-y-4 leading-relaxed text-gray-600">
              <p>
                Hanala Food was founded in 2024 with a simple mission: to make food delivery faster, more reliable, and more convenient
                for everyone in Ho Chi Minh City.
              </p>
              <p>
                We started as a small team passionate about connecting local restaurants with customers who love great food. Today we
                partner with restaurants across the city, from traditional Vietnamese eateries to international cuisine.
              </p>
              <p>
                Our commitment to quality, speed and customer satisfaction drives everything we build — for our customers and for the
                restaurant partners who grow with us.
              </p>
            </div>
          </div>
        </section>

        {/* Mission / vision */}
        <section className="grid gap-6 md:grid-cols-2">
          {[
            { icon: <Target className="h-6 w-6" />, title: 'Our mission', text: 'Provide a seamless food delivery experience that connects customers with their favourite local restaurants, with fast delivery and exceptional service.', bg: 'linear-gradient(135deg, #ea580c 0%, #f97316 100%)' },
            { icon: <Eye className="h-6 w-6" />, title: 'Our vision', text: 'Become the most loved food delivery platform in Vietnam, known for reliability and care, while supporting local businesses and communities.', bg: 'linear-gradient(135deg, #c2410c 0%, #ea580c 100%)' },
          ].map((c) => (
            <div key={c.title} className="relative overflow-hidden rounded-3xl bg-orange-600 p-8 text-white shadow-lg shadow-orange-200" style={{ backgroundImage: c.bg, color: '#ffffff' }}>
              <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full border-[20px] border-white/15" aria-hidden />
              <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20">{c.icon}</span>
              <h3 className="text-2xl font-bold">{c.title}</h3>
              <p className="mt-2 leading-relaxed text-white/95">{c.text}</p>
            </div>
          ))}
        </section>

        {/* Why choose us */}
        <section>
          <div className="mb-10 text-center">
            <p className="text-sm font-bold uppercase tracking-wider text-orange-500">Why Hanala Food</p>
            <h2 className="mt-2 text-3xl font-extrabold text-gray-900 sm:text-4xl">Why people choose us</h2>
          </div>
          <div className="grid gap-6 md:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="group overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-xl">
                <div className="relative h-48 overflow-hidden">
                  <Image src={unsplash(f.image, 600, 400)} alt="" fill sizes="(min-width:768px) 33vw, 100vw" className="object-cover transition duration-500 group-hover:scale-105" />
                  <div className="absolute inset-0 hf-overlay-dark" />
                </div>
                <div className="relative p-6 pt-9">
                  <span className="absolute -top-7 left-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-600 hf-grad-tile text-white shadow-lg shadow-orange-200">
                    {f.icon}
                  </span>
                  <h3 className="text-lg font-bold text-gray-900">{f.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-gray-600">{f.text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Timeline */}
        <section className="rounded-3xl border border-orange-100 bg-white p-8 shadow-sm sm:p-10">
          <h2 className="mb-8 text-center text-2xl font-extrabold text-gray-900 sm:text-3xl">Our journey</h2>
          <ol className="grid gap-8 md:grid-cols-3">
            {TIMELINE.map((t, i) => (
              <li key={t.year} className="relative">
                {i < TIMELINE.length - 1 ? <span className="absolute left-14 right-0 top-6 hidden h-0.5 hf-grad-line md:block" aria-hidden /> : null}
                <span className="relative flex h-12 w-12 items-center justify-center rounded-full bg-orange-500 text-white ring-8 ring-orange-50">{t.icon}</span>
                <p className="mt-4 text-sm font-bold text-orange-500">{t.year}</p>
                <h3 className="text-lg font-bold text-gray-900">{t.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-gray-600">{t.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Get in touch */}
        <section className="relative overflow-hidden rounded-3xl bg-orange-700">
          <Image src={unsplash('photo-1414235077428-338989a2e8c0', 1400, 600)} alt="" fill sizes="100vw" className="object-cover" />
          <div className="absolute inset-0 hf-overlay-band" />
          <div className="relative grid gap-8 p-8 text-white sm:p-12 lg:grid-cols-[1.2fr_1fr] lg:items-center">
            <div>
              <h2 className="text-3xl font-extrabold">Get in touch</h2>
              <p className="mt-2 max-w-md text-white/95">Have questions or feedback? We’d love to hear from you.</p>
              <Link href="/contact" className="mt-6 inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-bold text-orange-600 shadow-lg hover:bg-orange-50">
                Send us a message <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            <ul className="space-y-3">
              {[
                { icon: <Mail className="h-5 w-5" />, label: 'support@hanala.food' },
                { icon: <Phone className="h-5 w-5" />, label: '+84 123 456 789' },
                { icon: <MapPin className="h-5 w-5" />, label: '123 Nguyen Hue, District 1, Ho Chi Minh City' },
              ].map((c) => (
                <li key={c.label} className="flex items-center gap-3 rounded-2xl bg-white/15 px-4 py-3 ring-1 ring-white/25 backdrop-blur">
                  <span className="text-yellow-200">{c.icon}</span>
                  <span className="font-medium">{c.label}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>
    </div>
  )
}
