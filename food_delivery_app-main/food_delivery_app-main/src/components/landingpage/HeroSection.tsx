'use client'
import React from 'react';
import { Flame, Store, Bike, Star, Clock } from 'lucide-react';
import { HERO_BACKGROUND_IMAGE } from '@/lib/fallback-images';
import Image from 'next/image';
import SearchBox from '@/components/search/SearchBox';
import { useT } from '@/lib/ui-i18n';

interface HeroSectionProps {
  onSearch?: (query: string) => void;
  placeholder?: string;
  className?: string;
  /** Pre-fill the search box (e.g. the current query on the search page). */
  initialQuery?: string;
}

const HeroSection: React.FC<HeroSectionProps> = ({
  onSearch,
  placeholder,
  className = "",
  initialQuery = "",
}) => {
  const { t } = useT();
  return (
    // overflow-x-clip (not overflow-hidden) so the search suggestions can drop below the hero
    <section data-keep-colors className={`relative z-10 isolate overflow-x-clip bg-orange-500 ${className}`}>
      {/* Background layers, clipped to the hero */}
      <div className="absolute inset-0 -z-10 overflow-hidden" aria-hidden>
        <Image
          src={HERO_BACKGROUND_IMAGE}
          alt=""
          fill
          priority
          sizes="100vw"
          className="object-cover"
        />
        {/* Warm overlays: strong on the left for legible text, lighter on the right to show the photo */}
        <div className="absolute inset-0 bg-gradient-to-r from-orange-600/95 via-orange-500/85 to-amber-500/55" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(255,255,255,0.18),transparent_45%)]" />
        <div
          className="absolute inset-0 opacity-20"
          style={{ backgroundImage: 'radial-gradient(rgba(255,255,255,0.7) 1px, transparent 1px)', backgroundSize: '22px 22px' }}
        />
        <div className="absolute -left-16 -top-16 h-64 w-64 rounded-full border-[28px] border-white/10" />
        <div className="absolute bottom-16 right-[38%] h-24 w-24 rounded-full bg-yellow-300/30 blur-xl" />
      </div>

      <div className="relative mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-10">
        <div className="grid min-h-[460px] grid-cols-1 items-center gap-8 pb-20 pt-12 lg:grid-cols-2 lg:pb-24 lg:pt-10">
          {/* Left Content */}
          <div className="text-left">
            <span className="mb-5 inline-flex items-center gap-2 rounded-full bg-white/20 px-4 py-1.5 text-sm font-semibold text-white ring-1 ring-white/30 backdrop-blur">
              <Flame className="h-4 w-4 text-yellow-200" />
              {t('Hot meals delivered in 30 minutes')}
            </span>
            <h1 className="mb-4 text-4xl font-extrabold leading-tight tracking-tight text-white drop-shadow-sm lg:text-5xl xl:text-6xl">
              {t('Are you')} <span className="text-yellow-200">{t('starving?')}</span>
            </h1>
            <p className="mb-8 max-w-xl text-lg text-white/90 lg:text-xl">
              {t('Within a few clicks, find meals that are accessible near you')}
            </p>

            {/* Search Form */}
            {/* Live suggestions: dishes, restaurants, categories, recent & trending searches */}
            <SearchBox
              className="relative z-20 max-w-xl"
              variant="hero"
              placeholder={placeholder ?? t('Enter your food...')}
              initialQuery={initialQuery}
              onSubmit={onSearch}
            />

            {/* Quick stats */}
            <div className="mt-8 flex flex-wrap gap-3">
              {[
                { icon: <Store className="h-4 w-4" />, label: t('50+ Restaurants') },
                { icon: <Bike className="h-4 w-4" />, label: t('Free delivery') },
                { icon: <Star className="h-4 w-4 fill-current" />, label: t('4.8 Avg rating') },
              ].map((s) => (
                <span
                  key={s.label}
                  className="inline-flex items-center gap-2 rounded-full bg-black/15 px-4 py-2 text-sm font-semibold text-white ring-1 ring-white/20 backdrop-blur"
                >
                  <span className="text-yellow-200">{s.icon}</span>
                  {s.label}
                </span>
              ))}
            </div>
          </div>

          {/* Right Content - Food Image */}
          <div className="relative hidden justify-center lg:flex">
            <div className="absolute top-1/2 left-1/2 h-[440px] w-[440px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/15 ring-1 ring-white/30" aria-hidden />
            <div className="absolute top-1/2 left-1/2 h-[540px] w-[540px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-white/30" aria-hidden />
            <Image
              src="/images/hero-image.png"
              alt="Delicious food"
              width={460}
              height={460}
              priority
              className="relative drop-shadow-[0_30px_40px_rgba(0,0,0,0.35)]"
            />

            {/* Floating cards */}
            <div className="absolute left-4 top-12 flex items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-xl xl:left-10">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-500">
                <Star className="h-5 w-5 fill-current" />
              </span>
              <div>
                <div className="text-sm font-bold text-gray-900">4.8 Rating</div>
                <div className="text-xs text-gray-500">From happy customers</div>
              </div>
            </div>
            <div className="absolute bottom-10 right-2 flex items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-xl xl:right-8">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-green-50 text-green-600">
                <Clock className="h-5 w-5" />
              </span>
              <div>
                <div className="text-sm font-bold text-gray-900">30 min</div>
                <div className="text-xs text-gray-500">Fast delivery</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Wave transition into the page */}
      <svg
        className="absolute bottom-0 left-0 w-full text-[#fffaf5]"
        viewBox="0 0 1440 80"
        preserveAspectRatio="none"
        aria-hidden
      >
        <path fill="currentColor" d="M0 48C240 88 480 88 720 56C960 24 1200 16 1440 40V80H0Z" />
      </svg>
    </section>
  );
};

export default HeroSection;
