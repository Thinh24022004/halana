'use client'
import HeroSection from '@/components/landingpage/HeroSection'
import FoodsSlideMenu from '@/components/landingpage/FoodsSlideMenu'
import RestaurantMenu from '@/components/landingpage/RestaurantMenu'
import SectionHeading, { Leaf } from '@/components/landingpage/SectionHeading'
import ScrollToTop from '@/components/landingpage/ScrollToTop'
import { LayoutGrid, Flame, Award, Zap, Trophy, Smartphone } from 'lucide-react'
import HealthChatbot from '@/components/health/HealthChatbot'
import React from 'react'
import { CategoryService, type CategoryDto } from '@/services/category.service'
import { getCategoryIcon, getCategoryTone } from '@/lib/app-constants'
import { useRouter } from 'next/navigation'
import { SAMPLE_FOODS } from '@/data/sample-foods'

export default function HomePage() {
  const [categories, setCategories] = React.useState<CategoryDto[]>([])
  const [loadingCategories, setLoadingCategories] = React.useState(true)
  const [selectedCategory, setSelectedCategory] = React.useState<string | null>(null)
  const [categoryPickerOpen, setCategoryPickerOpen] = React.useState(false)
  const router = useRouter()
  const popularFoodsRef = React.useRef<HTMLElement | null>(null)

  const handleSearch = (query: string) => {
    if (query.trim()) {
      router.push(`/search?q=${encodeURIComponent(query)}`)
    }
  };
  
  const handleOrderFood = (foodId: string) => {
    console.log('Ordering:', foodId);
  };

  const handleCategoryClick = (category: string) => {
    setSelectedCategory(category)
    setCategoryPickerOpen(false)
    window.requestAnimationFrame(() => {
      popularFoodsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  const clearCategory = () => {
    setSelectedCategory(null)
    setCategoryPickerOpen(false)
    window.requestAnimationFrame(() => {
      popularFoodsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  React.useEffect(() => {
    let mounted = true
    CategoryService.getAllDebounced().then(list => {
      if (!mounted) return
      setCategories(list.length > 0 || process.env.NODE_ENV !== 'development'
        ? list
        : Array.from(new Set(SAMPLE_FOODS.map(food => food.menu.category))).map((name, index) => ({
            id: `sample-category-${index}`,
            name,
            foodCount: SAMPLE_FOODS.filter(food => food.menu.category === name).length,
          })))
    }).finally(() => mounted && setLoadingCategories(false))
    return () => { mounted = false }
  }, [])

  const chipClass = (active: boolean) =>
    [
      'flex-shrink-0 h-[4.5rem] min-w-[96px] px-4 rounded-2xl border transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-orange-400',
      'flex flex-col items-center justify-center gap-1',
      active
        ? 'border-orange-400 bg-orange-500 text-white shadow-[0_10px_20px_-10px_rgba(249,115,22,0.9)]'
        : 'border-gray-100 bg-white text-gray-800 shadow-[0_8px_20px_-14px_rgba(15,23,42,0.35)] hover:-translate-y-0.5 hover:border-orange-300',
    ].join(' ')

  const whyItems = [
    {
      icon: <Zap className="h-7 w-7" />,
      tone: 'bg-green-50 text-green-600',
      title: 'Lightning Fast Delivery',
      text: 'Delivery in 30-45 minutes. We prioritize speed without compromising food quality.',
    },
    {
      icon: <Trophy className="h-7 w-7" />,
      tone: 'bg-orange-50 text-orange-500',
      title: 'Quality Restaurants',
      text: 'Partner with the best restaurants in the city. From local favorites to international cuisine.',
    },
    {
      icon: <Smartphone className="h-7 w-7" />,
      tone: 'bg-violet-50 text-violet-600',
      title: 'Easy Ordering',
      text: 'Simple and intuitive ordering process. Track your order in real-time from kitchen to doorstep.',
    },
  ]

  return (
    <div className="relative min-h-screen overflow-hidden bg-gradient-to-b from-orange-50/60 via-white to-orange-50/50">
      {/* Soft background blobs */}
      <div className="pointer-events-none absolute inset-0 -z-0" aria-hidden>
        <div className="absolute left-1/2 top-[520px] h-[28rem] w-[28rem] -translate-x-1/2 rounded-full bg-orange-100/50 blur-3xl" />
        <div className="absolute -right-32 top-[1100px] h-[26rem] w-[26rem] rounded-full bg-amber-100/50 blur-3xl" />
        <div className="absolute -left-32 bottom-40 h-[24rem] w-[24rem] rounded-full bg-orange-100/40 blur-3xl" />
      </div>

      {/* Hero Section with Search */}
      <HeroSection
        onSearch={handleSearch}
      />

      <div className="relative">
        {/* Food Categories - Quick Access */}
        <section id="categories" className="scroll-mt-28 pt-12 pb-6">
          <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-10">
            <SectionHeading
              className="mb-6"
              icon={<LayoutGrid className="h-7 w-7" />}
              title="Food"
              highlight="Categories"
              subtitle="Pick a category to explore dishes you love"
            />

            {loadingCategories ? (
              <div className="overflow-x-auto overflow-y-visible scrollbar-hide py-2 px-1">
                <div className="flex w-max gap-3">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div key={i} className="h-[4.5rem] w-24 flex-shrink-0 rounded-2xl bg-white animate-pulse" />
                  ))}
                </div>
              </div>
            ) : (
              <div className="relative">
                <div className="overflow-x-auto overflow-y-visible scrollbar-hide py-2 px-1">
                  <div className="flex w-max gap-3">
                    <button type="button" onClick={clearCategory} className={chipClass(selectedCategory == null)}>
                      <span className="text-xl leading-none">🍽️</span>
                      <span className="max-w-28 truncate text-xs font-semibold">All</span>
                    </button>

                    {categories.slice(0, 8).map((cat) => {
                      const active = selectedCategory === cat.name
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => handleCategoryClick(cat.name)}
                          className={chipClass(active)}
                          title={cat.name}
                        >
                          <span className="text-xl leading-none">{getCategoryIcon(cat.name)}</span>
                          <span className="max-w-32 truncate text-xs font-semibold">{cat.name}</span>
                        </button>
                      )
                    })}

                    {categories.length > 8 ? (
                      <button
                        type="button"
                        onClick={() => setCategoryPickerOpen(v => !v)}
                        className={chipClass(categoryPickerOpen)}
                      >
                        <span className="text-xl leading-none">⋯</span>
                        <span className="text-xs font-semibold">More</span>
                      </button>
                    ) : null}
                  </div>
                </div>

                {categoryPickerOpen ? (
                  <div className="absolute right-0 z-20 mt-2 w-[min(520px,calc(100vw-2rem))] rounded-2xl border border-orange-100 bg-white p-3 shadow-xl">
                    <div className="mb-2 flex items-center justify-between">
                      <div className="text-sm font-semibold text-gray-900">All categories</div>
                      <button
                        type="button"
                        onClick={() => setCategoryPickerOpen(false)}
                        className="text-xs font-semibold text-gray-500 hover:text-orange-600"
                      >
                        Close
                      </button>
                    </div>
                    <div className="max-h-56 overflow-auto pr-1">
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {categories.map((cat) => {
                          const active = selectedCategory === cat.name
                          return (
                            <button
                              key={`picker-${cat.id}`}
                              type="button"
                              onClick={() => handleCategoryClick(cat.name)}
                              className={[
                                'w-full rounded-xl border px-3 py-2 text-left transition-shadow hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-orange-400',
                                active ? 'border-orange-300 bg-orange-50' : getCategoryTone(cat.name),
                              ].join(' ')}
                            >
                              <div className="flex items-center gap-2">
                                <span className="text-base leading-none">{getCategoryIcon(cat.name)}</span>
                                <span className="truncate text-xs font-semibold text-gray-900">{cat.name}</span>
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </section>

        {/* Popular Foods Section */}
        <section ref={popularFoodsRef} className="scroll-mt-28 py-10">
          <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-10">
            <FoodsSlideMenu
              heading={
                <SectionHeading
                  className="w-full"
                  icon={<Flame className="h-7 w-7" />}
                  title="Popular"
                  highlight="Foods"
                  subtitle={selectedCategory ? `Top picks in ${selectedCategory}` : 'Dishes everyone is ordering right now'}
                />
              }
              onOrderFood={handleOrderFood}
              useDatabase={true}
              category={selectedCategory || undefined}
              limit={10}
              className="mb-0 overflow-visible"
            />
          </div>
        </section>

        {/* Restaurants Section */}
        <section className="py-12">
          <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-10">
            <RestaurantMenu className="mb-0" limit={8} showViewAll={true} />
          </div>
        </section>

        {/* Why Choose Us Section */}
        <section className="relative py-16">
          <Leaf className="pointer-events-none absolute left-6 top-10 hidden h-8 w-12 rotate-12 text-green-500/80 md:block" />
          <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-10">
            <SectionHeading
              align="center"
              className="mb-10"
              icon={<Award className="h-7 w-7" />}
              title="Why Choose"
              highlight="HanalaFood?"
              subtitle="Great food, fast delivery, every single time"
            />
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {whyItems.map((item) => (
                <div
                  key={item.title}
                  className="rounded-[1.4rem] border border-gray-100 bg-white p-8 text-center shadow-[0_10px_30px_-15px_rgba(15,23,42,0.25)] transition-all duration-300 hover:-translate-y-1.5 hover:border-orange-300 hover:shadow-[0_18px_40px_-18px_rgba(249,115,22,0.45)]"
                >
                  <div className={`mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl ${item.tone}`}>
                    {item.icon}
                  </div>
                  <h3 className="text-lg font-bold text-gray-900">{item.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-gray-500">{item.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      <ScrollToTop />

      {/* Health Chatbot */}
      <HealthChatbot />
    </div>
  )
}
