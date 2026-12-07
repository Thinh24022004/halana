/**
 * Serializers: database rows -> the JSON shapes the frontend expects.
 * Kept in one place so every endpoint returns identical shapes.
 */
import type { Prisma } from '@prisma/client'
import { config } from './config'
import { round2 } from './util'

export type RatingStats = { avg: number; count: number }

export type EnterpriseRow = Prisma.EnterpriseGetPayload<{ include: { account: true } }>

export function serializeRestaurant(e: EnterpriseRow, stats?: RatingStats) {
  return {
    id: e.EnterpriseID,
    accountId: e.AccountID,
    name: e.EnterpriseName,
    description: e.Description ?? '',
    address: e.Address,
    phone: e.PhoneNumber,
    avatarUrl: e.AvatarURL ?? '',
    rating: stats ? round2(stats.avg) : 0,
    totalReviews: stats?.count ?? 0,
    deliveryTime: e.DeliveryTime,
    deliveryFee: config.deliveryFee,
    distanceMeters: null,
    minimumOrder: 0,
    isOpen: e.IsOpen && e.account.Status === 'Active',
    openHours: e.OpenHours,
    closeHours: e.CloseHours,
    createdAt: e.CreatedAt,
    updatedAt: e.CreatedAt,
  }
}

export type FoodRow = Prisma.FoodGetPayload<{ include: { foodCategory: true; enterprise: true } }>

export function serializeFood(f: FoodRow, stats?: RatingStats) {
  return {
    foodId: f.FoodID,
    dishName: f.DishName,
    price: f.Price,
    stock: f.Stock,
    isAvailable: f.IsAvailable,
    description: f.Description ?? '',
    imageUrl: f.ImageURL ?? '',
    restaurantId: f.EnterpriseID,
    restaurantName: f.enterprise.EnterpriseName,
    menu: { menuId: f.FoodCategoryID, category: f.foodCategory.CategoryName },
    restaurant: {
      id: f.EnterpriseID,
      name: f.enterprise.EnterpriseName,
      avatarUrl: f.enterprise.AvatarURL ?? '',
      rating: stats ? round2(stats.avg) : 0,
      deliveryTime: f.enterprise.DeliveryTime,
    },
  }
}

export type OrderRow = Prisma.OrderGetPayload<{
  include: {
    enterprise: true
    customer: true
    voucher: true
    payments: true
    orderDetails: { include: { food: true } }
    returnRequests: true
  }
}>

export const ORDER_INCLUDE = {
  enterprise: true,
  customer: true,
  voucher: true,
  payments: { orderBy: { CreatedAt: 'desc' } },
  orderDetails: { include: { food: true } },
  returnRequests: { orderBy: { CreatedAt: 'desc' }, take: 1 },
} satisfies Prisma.OrderInclude

/** Customer-facing order (services/order.service.ts `Order`). */
export function serializeOrder(o: OrderRow) {
  const payment = o.payments[0]
  return {
    id: o.OrderID,
    customerId: o.CustomerID,
    recipientName: o.RecipientName ?? o.customer.FullName ?? null,
    recipientPhone: o.RecipientPhone,
    restaurantId: o.EnterpriseID,
    restaurantName: o.enterprise.EnterpriseName,
    restaurantAvatarUrl: o.enterprise.AvatarURL ?? null,
    items: o.orderDetails.map((d) => ({
      id: d.OrderDetailID,
      orderId: o.OrderID,
      foodId: d.FoodID,
      foodName: d.food.DishName,
      quantity: d.Quantity,
      price: d.UnitPrice,
      imageUrl: d.food.ImageURL ?? null,
      specialInstructions: d.Note ?? undefined,
    })),
    pricing: { subtotal: o.Subtotal, deliveryFee: o.DeliveryFee, voucherDiscount: o.VoucherDiscount },
    voucherCode: o.voucher?.Code ?? null,
    totalAmount: o.TotalAmount,
    status: o.Status,
    cancelReason: o.CancelReason,
    deliveredAt: o.DeliveredAt,
    cancelledAt: o.CancelledAt,
    deliveryAddress: o.DeliveryAddress,
    deliveryInstructions: o.DeliveryNote ?? undefined,
    paymentMethod: payment?.PaymentMethod ?? 'Cash',
    paymentStatus: payment?.PaymentStatus ?? null,
    createdAt: o.OrderDate,
    updatedAt: o.UpdatedAt,
    estimatedDeliveryTime: o.enterprise.DeliveryTime,
    statusHistory: null,
    returnRequestStatus: o.returnRequests[0]?.Status ?? null,
    refundPending: o.returnRequests[0]?.Status === 'PendingReview',
  }
}

export type VoucherRow = Prisma.VoucherGetPayload<{ include: { enterprise: true } }>

/** Admin voucher list item (types/admin-api.types.ts `AdminVoucherListItem`). */
export function serializeAdminVoucher(v: VoucherRow) {
  const expired = v.ExpiryDate ? v.ExpiryDate.getTime() < Date.now() : false
  return {
    id: v.VoucherID,
    enterpriseId: v.EnterpriseID,
    adminId: null,
    code: v.Code,
    discountPercent: v.DiscountPercent,
    discountAmount: v.DiscountAmount,
    createdBy: v.CreatedBy,
    status: expired && v.Status === 'Approved' ? 'Expired' : v.Status,
    expiryDate: v.ExpiryDate,
    maxUsage: v.MaxUsage,
    usedCount: v.UsedCount,
    minOrderValue: v.MinOrderValue,
    createdAt: v.CreatedAt,
    updatedAt: v.UpdatedAt,
    enterpriseName: v.enterprise?.EnterpriseName ?? null,
    createdByLabel: v.enterprise?.EnterpriseName ?? 'Admin',
  }
}

export function parseImages(json: string): string[] {
  try {
    const v = JSON.parse(json)
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}
