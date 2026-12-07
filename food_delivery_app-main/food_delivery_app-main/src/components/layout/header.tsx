'use client'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { ChefHat, ClipboardList, ShoppingCart, LogIn, UserPlus } from 'lucide-react'
import { useCart } from '@/hooks/use-cart'
import { useAuth } from '@/hooks/auth-hooks'
import { CartSidebar } from '@/components/cart/cart-sidebar'
import { UserMenu } from '@/components/layout/user-menu'
import { useT } from '@/lib/ui-i18n'

const NAV_ITEMS = [
  { label: 'Home', href: '/' },
  { label: 'Restaurants', href: '/restaurants' },
  { label: 'Categories', href: '/#categories' },
  { label: 'About', href: '/about' },
]

const pillBtn =
  'inline-flex h-10 items-center gap-2 rounded-full border border-gray-200 bg-white px-4 text-sm font-semibold text-gray-800 shadow-sm transition hover:border-orange-300 hover:text-orange-600'

export function Header() {
  const router = useRouter()
  const pathname = usePathname()
  const { getTotalItems, openCart, closeCart, isOpen, cartItems, updateQuantity, removeFromCart } = useCart()
  const { isAuthenticated, user, isLoading, logout } = useAuth()
  const totalItems = getTotalItems()
  const { t } = useT()

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/'
    if (href.startsWith('/#')) return false
    return pathname === href || pathname.startsWith(`${href}/`)
  }

  const nav = (
    <>
      {NAV_ITEMS.map((item) => {
        const active = isActive(item.href)
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={[
              'shrink-0 rounded-full px-5 py-2 text-sm font-semibold transition',
              active
                ? 'bg-orange-500 text-white shadow-[0_8px_18px_-8px_rgba(249,115,22,0.8)]'
                : 'text-gray-800 hover:bg-orange-50 hover:text-orange-600',
            ].join(' ')}
          >
            {t(item.label)}
          </Link>
        )
      })}
    </>
  )

  return (
    <>
      <header className="sticky top-0 z-50 w-full bg-white/95 shadow-[0_6px_24px_-12px_rgba(15,23,42,0.18)] backdrop-blur">
        <div className="mx-auto flex h-[4.5rem] w-full max-w-[1400px] items-center gap-4 px-4 sm:px-6 lg:px-10">
          {/* Logo */}
          <Link href="/" className="flex shrink-0 items-center gap-2.5">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-orange-500 text-white shadow-[0_8px_18px_-8px_rgba(249,115,22,0.9)]">
              <ChefHat className="h-6 w-6" strokeWidth={2.2} />
            </span>
            <span className="text-xl font-extrabold tracking-tight text-gray-900 sm:text-2xl">
              Hanala <span className="text-orange-500">Food</span>
            </span>
          </Link>

          {/* Center navigation */}
          <nav className="hidden flex-1 items-center justify-center gap-1 md:flex">{nav}</nav>
          <div className="flex-1 md:hidden" />

          {/* Actions */}
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => router.push(isAuthenticated ? '/orders' : '/signin')}
              className={pillBtn}
              aria-label="Orders"
            >
              <ClipboardList className="h-4 w-4" />
              <span className="hidden sm:inline">{t('Orders')}</span>
            </button>
            <button type="button" onClick={openCart} className={`${pillBtn} relative`} aria-label="Cart">
              <ShoppingCart className="h-4 w-4" />
              <span className="hidden sm:inline">{t('Cart')}</span>
              {totalItems > 0 && (
                <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-orange-500 px-1 text-[11px] font-bold text-white ring-2 ring-white">
                  {totalItems}
                </span>
              )}
            </button>

            {!isLoading && (
              <>
                <span className="mx-1 hidden h-8 w-px bg-gray-200 sm:block" aria-hidden />
                {isAuthenticated ? (
                  <UserMenu user={user} onLogout={logout} />
                ) : (
                  <>
                    <button type="button" onClick={() => router.push('/signin')} className={pillBtn}>
                      <LogIn className="h-4 w-4" />
                      <span className="hidden sm:inline">{t('Sign In')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => router.push('/signup')}
                      className="inline-flex h-10 items-center gap-2 rounded-full bg-orange-500 px-4 text-sm font-semibold text-white shadow-[0_8px_18px_-8px_rgba(249,115,22,0.9)] transition hover:bg-orange-600"
                    >
                      <UserPlus className="h-4 w-4" />
                      <span className="hidden sm:inline">{t('Sign Up')}</span>
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        </div>

        {/* Mobile navigation */}
        <nav className="flex gap-1 overflow-x-auto border-t border-gray-100 px-4 py-2 md:hidden">{nav}</nav>
      </header>

      <CartSidebar
        isOpen={isOpen}
        onClose={closeCart}
        cartItems={cartItems}
        onUpdateQuantity={updateQuantity}
        onRemove={removeFromCart}
        onCheckout={() => {
          closeCart()
          router.push('/checkout')
        }}
      />
    </>
  )
}
