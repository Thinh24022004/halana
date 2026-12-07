/**
 * Development-only sample data for the admin console.
 *
 * Used when NODE_ENV === 'development' and the backend is unreachable or returns
 * nothing, so the admin UI can be viewed and styled without the Nest API.
 * Never used in production builds' runtime paths (guarded by isDevFallbackEnabled).
 */
import type {
  AdminCustomerListItem,
  AdminCustomersListResponse,
  AdminDashboardSummaryResponse,
  AdminEnterpriseListItem,
  AdminEnterprisesListResponse,
  AdminOrderListItem,
  AdminOrdersListResponse,
  AdminVoucherListItem,
  AdminVouchersListResponse,
} from '@/types/admin-api.types'

export function isDevFallbackEnabled(): boolean {
  return process.env.NODE_ENV === 'development'
}

/**
 * Run `fetcher`; in development, return `mock()` instead when the backend cannot be
 * reached (network error / non-JSON reply) or when `isEmpty(result)` is true.
 * Real HTTP errors from the API (401, 403, 404, 500…) are re-thrown, never hidden
 * behind sample data. In production the fetcher's result/error always passes through.
 */
export async function withDevFallback<T>(
  fetcher: () => Promise<T>,
  mock: () => T,
  isEmpty: (value: T) => boolean = () => false,
): Promise<T> {
  if (!isDevFallbackEnabled()) return fetcher()
  try {
    const result = await fetcher()
    return isEmpty(result) ? mock() : result
  } catch (error) {
    const status = (error as { status?: unknown } | null)?.status
    if (typeof status === 'number') throw error
    return mock()
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const DAY = 24 * 60 * 60 * 1000
const daysAgo = (n: number) => new Date(Date.now() - n * DAY).toISOString()
const daysAhead = (n: number) => new Date(Date.now() + n * DAY).toISOString()
const matches = (q: string | undefined, ...fields: Array<string | null | undefined>) =>
  !q || fields.some((f) => (f ?? '').toLowerCase().includes(q.trim().toLowerCase()))

// ---------------------------------------------------------------------------
// Enterprises
// ---------------------------------------------------------------------------

const ENTERPRISES: AdminEnterpriseListItem[] = [
  ['ent-1', 'Pizza Palace', '123 Main St, Ho Chi Minh City', 'Active', false, 120],
  ['ent-2', 'Sweet Dreams Bakery', '456 Sweet Ave, Ho Chi Minh City', 'Active', false, 96],
  ['ent-3', 'Morning Glory Cafe', '789 Breakfast Blvd, Ho Chi Minh City', 'Active', false, 80],
  ['ent-4', 'Sandwich Station', '321 Sandwich St, Ho Chi Minh City', 'Active', false, 61],
  ['ent-5', 'Spice Garden Thai', '654 Thai Lane, Ho Chi Minh City', 'Active', false, 45],
  ['ent-6', 'Pho Saigon Corner', '12 Le Loi, District 1, Ho Chi Minh City', 'Inactive', true, 3],
].map(([id, name, address, status, pending, age], i) => ({
  EnterpriseID: id as string,
  EnterpriseName: name as string,
  PhoneNumber: `+84 90${i} 123 45${i}`,
  Address: address as string,
  OpenHours: '08:00',
  CloseHours: '22:00',
  CreatedAt: daysAgo(age as number),
  hasPendingInvitation: pending as boolean,
  account: {
    AccountID: `acc-${id}`,
    Email: `${(name as string).toLowerCase().replace(/[^a-z]+/g, '.')}@hanala.food`,
    Status: status as 'Active' | 'Inactive',
  },
}))

export function mockEnterprisesList(params: { status?: string; search?: string } = {}): AdminEnterprisesListResponse {
  const status = (params.status || 'all').toLowerCase()
  return {
    items: ENTERPRISES.filter((e) =>
      (status === 'all'
        || (status === 'active' && e.account.Status === 'Active')
        || (status === 'locked' && e.account.Status === 'Inactive'))
      && matches(params.search, e.EnterpriseName, e.Address, e.account.Email),
    ),
  }
}

// ---------------------------------------------------------------------------
// Customers
// ---------------------------------------------------------------------------

const CUSTOMER_NAMES = [
  'Nguyen Van An', 'Tran Thi Bich', 'Le Hoang Minh', 'Pham Thu Ha', 'Vo Quoc Bao',
  'Dang Ngoc Lan', 'Bui Gia Huy', 'Do Thanh Tam', 'Hoang Mai Anh', 'Ngo Duc Thinh',
  'Ly Khanh Linh', 'Phan Tuan Kiet',
]

const CUSTOMERS: AdminCustomerListItem[] = CUSTOMER_NAMES.map((name, i) => {
  const slug = name.toLowerCase().split(' ').slice(-2).join('.')
  return {
    CustomerID: `cus-${i + 1}`,
    FullName: name,
    PhoneNumber: `+84 9${(10 + i) % 100} ${String(100 + i * 7).padStart(3, '0')} ${String(200 + i * 13).slice(0, 3)}`,
    Address: `${10 + i * 3} Nguyen Hue, District ${(i % 7) + 1}, Ho Chi Minh City`,
    account: {
      AccountID: `acc-cus-${i + 1}`,
      Email: `${slug}@example.com`,
      Status: i === 4 || i === 9 ? 'Inactive' : 'Active',
      CreatedAt: daysAgo(3 + i * 9),
    },
  }
})

export function mockCustomersList(params: { status?: string; search?: string } = {}): AdminCustomersListResponse {
  const status = (params.status || 'all').toLowerCase()
  return {
    items: CUSTOMERS.filter((c) =>
      (status === 'all'
        || (status === 'active' && c.account.Status === 'Active')
        || (status === 'locked' && c.account.Status === 'Inactive'))
      && matches(params.search, c.FullName, c.PhoneNumber, c.account.Email),
    ),
    nextCursor: null,
  }
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

const ORDER_STATUSES = ['Pending', 'Confirmed', 'Preparing', 'OutForDelivery', 'Delivered', 'Completed', 'Completed', 'Cancelled']
const PAYMENT_METHODS = ['Stripe', 'VNPay', 'COD']

const ORDERS: AdminOrderListItem[] = Array.from({ length: 18 }, (_, i) => {
  const customer = CUSTOMERS[i % CUSTOMERS.length]
  const seller = ENTERPRISES[i % 5]
  const status = ORDER_STATUSES[i % ORDER_STATUSES.length]
  const method = PAYMENT_METHODS[i % PAYMENT_METHODS.length]
  const paid = status !== 'Pending' && status !== 'Cancelled' && method !== 'COD'
  const orderDate = daysAgo(i * 1.6 + 0.2)
  return {
    OrderID: `ORD-${String(240100 + i * 37)}`,
    TotalAmount: Math.round((8 + ((i * 7.31) % 42)) * 100) / 100,
    Status: status,
    OrderDate: orderDate,
    sellers: [seller.EnterpriseName],
    payments: [{
      PaymentMethod: method,
      PaymentDate: paid ? orderDate : null,
      PaymentStatus: status === 'Cancelled' ? 'Failed' : paid ? 'Paid' : 'Pending',
    }],
    customer: {
      FullName: customer.FullName,
      PhoneNumber: customer.PhoneNumber,
      account: { Email: customer.account.Email, Username: customer.account.Email.split('@')[0] },
    },
  }
})

export function mockOrdersList(params: {
  orderId?: string
  buyerSearch?: string
  status?: string
  paymentMethod?: string
  paymentStatus?: string
  enterpriseId?: string
} = {}): AdminOrdersListResponse {
  const status = params.status && params.status !== 'all' ? params.status : ''
  const sellerName = params.enterpriseId
    ? ENTERPRISES.find((e) => e.EnterpriseID === params.enterpriseId)?.EnterpriseName
    : undefined
  return {
    items: ORDERS.filter((o) =>
      (!status || o.Status === status)
      && (!params.orderId || o.OrderID.toLowerCase().includes(params.orderId.toLowerCase()))
      && matches(params.buyerSearch, o.customer.FullName, o.customer.PhoneNumber, o.customer.account.Email)
      && (!params.paymentMethod || params.paymentMethod === 'all' || o.payments[0]?.PaymentMethod === params.paymentMethod)
      && (!params.paymentStatus || params.paymentStatus === 'all' || o.payments[0]?.PaymentStatus === params.paymentStatus)
      && (!sellerName || o.sellers.includes(sellerName)),
    ),
    nextCursor: null,
  }
}

// ---------------------------------------------------------------------------
// Vouchers
// ---------------------------------------------------------------------------

const VOUCHERS: AdminVoucherListItem[] = [
  ['vch-1', 'PIZZA20', 20, null, 'Pending', 30, 100, 0, 'ent-1'],
  ['vch-2', 'SWEET15', 15, null, 'Pending', 21, 200, 0, 'ent-2'],
  ['vch-3', 'BREAKFAST5', null, 5, 'Pending', 10, 50, 0, 'ent-3'],
  ['vch-4', 'WELCOME10', 10, null, 'Approved', 60, 500, 184, null],
  ['vch-5', 'FREESHIP', null, 2, 'Approved', 45, 1000, 412, null],
  ['vch-6', 'THAI25', 25, null, 'Rejected', 14, 80, 0, 'ent-5'],
  ['vch-7', 'SUMMER30', 30, null, 'Expired', -5, 300, 300, null],
].map(([id, code, pct, amt, status, days, max, used, entId], i) => {
  const ent = ENTERPRISES.find((e) => e.EnterpriseID === entId)
  return {
    id: id as string,
    enterpriseId: (entId as string | null) ?? null,
    code: code as string,
    discountPercent: pct as number | null,
    discountAmount: amt as number | null,
    status: status as string,
    expiryDate: (days as number) >= 0 ? daysAhead(days as number) : daysAgo(-(days as number)),
    maxUsage: max as number,
    usedCount: used as number,
    minOrderValue: 10,
    createdAt: daysAgo(2 + i * 3),
    enterpriseName: ent?.EnterpriseName ?? null,
    createdByLabel: ent ? ent.EnterpriseName : 'Admin',
  }
})

export function mockVouchersList(params: {
  status?: string
  q?: string
  page?: number
  limit?: number
} = {}): AdminVouchersListResponse {
  const status = (params.status || 'all').toLowerCase()
  const filtered = VOUCHERS.filter((v) =>
    (status === 'all' || v.status.toLowerCase() === status) && matches(params.q, v.code, v.enterpriseName),
  )
  const page = params.page ?? 1
  const limit = params.limit ?? 10
  return {
    items: filtered.slice((page - 1) * limit, page * limit),
    total: filtered.length,
    page,
    limit,
  }
}

// ---------------------------------------------------------------------------
// Categories (shape of GET /categories used by the admin categories page)
// ---------------------------------------------------------------------------

export function mockCategories() {
  return [
    ['Main Dish', 'Rice, noodles, burgers and other filling meals', 42],
    ['Dessert', 'Cakes, pastries and sweet treats', 18],
    ['Breakfast', 'Pancakes, eggs, bánh mì and morning favourites', 15],
    ['Sandwich', 'Grilled, toasted and cold sandwiches', 9],
    ['Soup', 'Phở, Thai soups and broths', 11],
    ['Drinks', 'Coffee, milk tea, juices and smoothies', 27],
    ['Salad', 'Fresh and healthy bowls', 7],
  ].map(([name, description, foodCount], i) => ({
    id: `cat-${i + 1}`,
    name: name as string,
    description: description as string,
    foodCount: foodCount as number,
    createdAt: daysAgo(120 - i * 14),
  }))
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

export function mockDashboardSummary(range = '30d'): AdminDashboardSummaryResponse {
  const days = range === '1y' ? 365 : range === '90d' ? 90 : 30
  // Deterministic daily revenue with a gentle upward trend and weekend peaks
  const revenueOrders = Array.from({ length: days }, (_, i) => {
    const d = new Date(Date.now() - (days - 1 - i) * DAY)
    const weekend = d.getDay() === 0 || d.getDay() === 6 ? 1.35 : 1
    const base = 180 + i * (240 / days) + ((i * 37) % 60)
    return { orderDate: d.toISOString(), totalAmount: Math.round(base * weekend * 100) / 100 }
  })
  const revenueInRange = Math.round(revenueOrders.reduce((s, r) => s + r.totalAmount, 0) * 100) / 100
  const pending = VOUCHERS.filter((v) => v.status === 'Pending')
  return {
    activeEnterpriseCount: ENTERPRISES.filter((e) => e.account.Status === 'Active').length,
    customerCount: 1248,
    categoriesCount: mockCategories().length,
    pendingVouchersCount: pending.length,
    revenueInRange,
    ordersCount: Math.round(revenueInRange / 23.4),
    revenueOrders,
    pendingVouchersTop: pending.slice(0, 3),
  }
}

// ---------------------------------------------------------------------------
// Reviews (shape of GET /admin/reviews)
// ---------------------------------------------------------------------------

export type MockAdminReview = {
  id: string
  customerName: string
  customerEmail: string
  enterpriseId: string
  enterpriseName: string
  rating: number
  comment: string
  images: string[]
  createdAt: string
  updatedAt: string | null
  isHidden: boolean
}

const REVIEW_COMMENTS: Array<[number, string]> = [
  [5, 'Pizza arrived hot and crispy, delivery was faster than expected!'],
  [4, 'Cupcakes were lovely, a bit too sweet for me but the kids loved them.'],
  [5, 'Best latte in the district. Will order again tomorrow morning.'],
  [3, 'Sandwich was good but the bread got a little soggy on the way.'],
  [5, 'Tom yum soup was perfectly spicy and sour. Great portion size.'],
  [2, 'Order came 25 minutes late and the fries were cold.'],
  [4, 'Nice packaging, food tasted fresh. Driver was friendly.'],
  [1, 'Wrong item delivered and nobody answered the support chat.'],
  [5, 'Excellent as always, my go-to place for lunch.'],
  [4, 'Good value for money, the discount voucher worked fine.'],
]

const REVIEWS: MockAdminReview[] = REVIEW_COMMENTS.map(([rating, comment], i) => {
  const customer = CUSTOMERS[i % CUSTOMERS.length]
  const ent = ENTERPRISES[i % 5]
  const createdAt = daysAgo(i * 2.3 + 0.4)
  return {
    id: `rev-${i + 1}`,
    customerName: customer.FullName,
    customerEmail: customer.account.Email,
    enterpriseId: ent.EnterpriseID,
    enterpriseName: ent.EnterpriseName,
    rating,
    comment,
    images: [],
    createdAt,
    updatedAt: null,
    // Low-rated abusive-looking review hidden by moderation, as an example
    isHidden: i === 7,
  }
})

export function mockReviewsList(params: {
  q?: string
  enterpriseId?: string
  status?: string
  startDate?: string
  endDate?: string
} = {}): { reviews: MockAdminReview[]; total: number } {
  const status = (params.status || 'all').toLowerCase()
  const start = params.startDate ? new Date(params.startDate).getTime() : -Infinity
  const end = params.endDate ? new Date(params.endDate).getTime() + DAY : Infinity
  const reviews = REVIEWS.filter((r) => {
    const t = new Date(r.createdAt).getTime()
    return (status === 'all'
      || (status === 'active' && !r.isHidden)
      || (status === 'hidden' && r.isHidden))
      && (!params.enterpriseId || r.enterpriseId === params.enterpriseId)
      && matches(params.q, r.customerName, r.customerEmail, r.comment, r.enterpriseName)
      && t >= start && t < end
  })
  return { reviews, total: reviews.length }
}
