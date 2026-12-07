/**
 * Development seed: accounts, restaurants, menu, orders, reviews, vouchers.
 * Run with `npm run db:seed` (or `npm run db:reset` to wipe and reseed).
 *
 * Login accounts (password for all: Password123!)
 *   admin       -> Admin console
 *   customer    -> Customer with order history
 *   pizzapalace, sweetdreams, morningglory, sandwichstation, spicegarden -> Enterprise accounts
 */
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()
const PASSWORD = 'Password123!'
const img = (id: string, w = 600, h = 400) => `https://images.unsplash.com/${id}?w=${w}&h=${h}&fit=crop`
const DAY = 24 * 60 * 60 * 1000

// Deterministic pseudo-random so every seed produces the same data
let seed = 42
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
const pick = <T>(arr: T[]) => arr[Math.floor(rand() * arr.length)]

const CATEGORIES = [
  ['Main Dish', 'Rice, noodles, burgers and other filling meals'],
  ['Dessert', 'Cakes, pastries and sweet treats'],
  ['Breakfast', 'Pancakes, eggs and morning favourites'],
  ['Sandwich', 'Grilled, toasted and cold sandwiches'],
  ['Soup', 'Pho, Thai soups and broths'],
  ['Drinks', 'Coffee, milk tea, juices and smoothies'],
  ['Salad', 'Fresh and healthy bowls'],
] as const

type FoodSeed = [name: string, category: string, price: number, imageId: string, description: string]

const RESTAURANTS: Array<{
  username: string
  name: string
  address: string
  phone: string
  description: string
  avatar: string
  deliveryTime: string
  foods: FoodSeed[]
}> = [
  {
    username: 'pizzapalace',
    name: 'Pizza Palace',
    address: '123 Main St, Ho Chi Minh City',
    phone: '028 3823 4567',
    description: 'Authentic Italian pizza with fresh ingredients and traditional recipes, baked in a stone oven.',
    avatar: 'photo-1517248135467-4c7edcad34c4',
    deliveryTime: '30-45 min',
    foods: [
      ['Margherita Pizza', 'Main Dish', 8.5, 'photo-1513104890138-7c749659a591', 'Tomato, mozzarella and fresh basil on a thin crust'],
      ['Spaghetti Carbonara', 'Main Dish', 8.5, 'photo-1612874742237-6526221588e3', 'Classic Italian pasta with eggs, cheese and pancetta'],
      ['Caesar Salad', 'Salad', 5.99, 'photo-1512852939750-1305098529bf', 'Fresh romaine lettuce with parmesan cheese and croutons'],
      ['Chocolate Brownie', 'Dessert', 3.5, 'photo-1606313564200-e75d5e30476c', 'Rich and fudgy chocolate brownie with walnuts'],
      ['Iced Lemon Tea', 'Drinks', 1.8, 'photo-1544145945-f90425340c7e', 'Refreshing black tea with lemon and mint'],
    ],
  },
  {
    username: 'sweetdreams',
    name: 'Sweet Dreams Bakery',
    address: '456 Sweet Ave, Ho Chi Minh City',
    phone: '0909 654 321',
    description: 'Heavenly desserts and pastries. From rich chocolate cakes to delicate cupcakes made with love.',
    avatar: 'photo-1486427944299-d1955d23e34d',
    deliveryTime: '25-35 min',
    foods: [
      ["Toffee's Cake", 'Dessert', 4.0, 'photo-1578985545062-69928b1d9587', 'Rich chocolate cake with toffee sauce and fresh blueberries'],
      ['Rainbow Cupcakes (4 pcs)', 'Dessert', 5.5, 'photo-1486427944299-d1955d23e34d', 'Vanilla cupcakes with mint frosting and sprinkles'],
      ['Chocolate Brownie Box', 'Dessert', 6.0, 'photo-1606313564200-e75d5e30476c', 'Six fudgy brownies, perfect for sharing'],
      ['Caffe Latte', 'Drinks', 2.5, 'photo-1495474472287-4d71bcdd2085', 'Smooth espresso with steamed milk'],
    ],
  },
  {
    username: 'morningglory',
    name: 'Morning Glory Cafe',
    address: '789 Breakfast Blvd, Ho Chi Minh City',
    phone: '0938 123 456',
    description: 'Start your day right: fluffy pancakes, crispy bacon and aromatic coffee to fuel your morning.',
    avatar: 'photo-1495474472287-4d71bcdd2085',
    deliveryTime: '20-30 min',
    foods: [
      ['Blueberry Pancakes', 'Breakfast', 1.99, 'photo-1506084868230-bb9d95c24759', 'Fluffy pancakes served with maple syrup and butter'],
      ['Flat White', 'Drinks', 2.2, 'photo-1495474472287-4d71bcdd2085', 'Double ristretto with velvety microfoam'],
      ['Garden Salad Bowl', 'Salad', 4.5, 'photo-1512621776951-a57141f2eefd', 'Seasonal greens, avocado, quinoa and lemon dressing'],
      ['Club Sandwich', 'Sandwich', 4.2, 'photo-1528735602780-2552fd46c7af', 'Toasted triple-decker with chicken, bacon and egg'],
    ],
  },
  {
    username: 'sandwichstation',
    name: 'Sandwich Station',
    address: '321 Sandwich St, Ho Chi Minh City',
    phone: '028 3930 1234',
    description: 'Fresh, crispy sandwiches and burgers made to order with premium ingredients.',
    avatar: 'photo-1539252554453-80ab65ce3586',
    deliveryTime: '15-25 min',
    foods: [
      ['Crispy Sandwich', 'Sandwich', 3.0, 'photo-1528735602780-2552fd46c7af', 'Grilled sandwich with crispy bacon and melted cheese'],
      ['Hamburger', 'Main Dish', 3.98, 'photo-1568901346375-23c9450c58cd', 'Juicy beef patty with fresh lettuce, tomatoes and special sauce'],
      ['Fish & Chips', 'Main Dish', 7.25, 'photo-1544982503-9f984c14501a', 'Crispy battered fish served with golden french fries'],
      ['Fresh Orange Juice', 'Drinks', 1.9, 'photo-1544145945-f90425340c7e', 'Freshly squeezed, no added sugar'],
    ],
  },
  {
    username: 'spicegarden',
    name: 'Spice Garden Thai',
    address: '654 Thai Lane, Ho Chi Minh City',
    phone: '0977 222 111',
    description: 'Authentic Thai cuisine with bold flavors and aromatic spices from Bangkok street kitchens.',
    avatar: 'photo-1565557623262-b51c2513a641',
    deliveryTime: '35-45 min',
    foods: [
      ['Thai Soup', 'Soup', 2.79, 'photo-1569718212165-3a8278d5f624', 'Spicy and aromatic Thai soup with coconut milk and herbs'],
      ['Tom Yum Goong', 'Soup', 4.9, 'photo-1547592166-23ac45744acd', 'Hot and sour shrimp soup with lemongrass and lime'],
      ['Grilled Chicken', 'Main Dish', 6.5, 'photo-1532550907401-a500c9a57435', 'Lemongrass grilled chicken with jasmine rice'],
      ['Mixed Grill Platter', 'Main Dish', 12.0, 'photo-1555939594-58d7cb561ad1', 'Skewers, sausages and grilled vegetables for two'],
    ],
  },
]

const CUSTOMERS = [
  ['customer', 'customer@example.com', 'Nguyen Van An', '+84 901 234 567', '12 Nguyen Hue, District 1, Ho Chi Minh City'],
  ['tranbich', 'tran.bich@example.com', 'Tran Thi Bich', '+84 902 345 678', '45 Le Loi, District 1, Ho Chi Minh City'],
  ['hoangminh', 'hoang.minh@example.com', 'Le Hoang Minh', '+84 903 456 789', '78 Hai Ba Trung, District 3, Ho Chi Minh City'],
  ['thuha', 'thu.ha@example.com', 'Pham Thu Ha', '+84 904 567 890', '9 Vo Van Tan, District 3, Ho Chi Minh City'],
  ['quocbao', 'quoc.bao@example.com', 'Vo Quoc Bao', '+84 905 678 901', '210 Cach Mang Thang 8, District 10, Ho Chi Minh City'],
  ['ngoclan', 'ngoc.lan@example.com', 'Dang Ngoc Lan', '+84 906 789 012', '33 Phan Xich Long, Phu Nhuan, Ho Chi Minh City'],
] as const

const REVIEW_TEXT: Array<[number, string]> = [
  [5, 'Arrived hot and fresh, faster than expected!'],
  [4, 'Tasty and well packed. Will order again.'],
  [5, 'Best in the district, my go-to place for lunch.'],
  [3, 'Good food but delivery took a little long.'],
  [5, 'Excellent portion size and great value for money.'],
  [4, 'Nice flavours, the driver was very friendly.'],
  [2, 'Food was a bit cold when it arrived.'],
  [5, 'Absolutely delicious, highly recommended!'],
]

async function main() {
  console.log('Clearing existing data…')
  // Children first
  await prisma.searchQuery.deleteMany()
  await prisma.auditLog.deleteMany()
  await prisma.feeRule.deleteMany()
  await prisma.appSetting.deleteMany()
  await prisma.enterpriseInvitation.deleteMany()
  await prisma.supportMessage.deleteMany()
  await prisma.supportTicket.deleteMany()
  await prisma.otpCode.deleteMany()
  await prisma.payoutRequest.deleteMany()
  await prisma.ledgerEntry.deleteMany()
  await prisma.payoutDestination.deleteMany()
  await prisma.notification.deleteMany()
  await prisma.menu.deleteMany()
  await prisma.returnRequestItem.deleteMany()
  await prisma.returnRequest.deleteMany()
  await prisma.favoriteFood.deleteMany()
  await prisma.favoriteRestaurant.deleteMany()
  await prisma.cartItem.deleteMany()
  await prisma.payment.deleteMany()
  await prisma.orderDetail.deleteMany()
  await prisma.order.deleteMany()
  await prisma.review.deleteMany()
  await prisma.voucher.deleteMany()
  await prisma.food.deleteMany()
  await prisma.foodCategory.deleteMany()
  await prisma.refreshToken.deleteMany()
  await prisma.customer.deleteMany()
  await prisma.enterprise.deleteMany()
  await prisma.account.deleteMany()
  await prisma.adminRole.deleteMany()

  const hash = await bcrypt.hash(PASSWORD, 10)

  console.log('Creating admin roles and staff…')
  const superAdmin = await prisma.adminRole.create({
    data: { Name: 'Super Admin', Description: 'Full access to everything', IsSystem: true },
  })
  const supportRole = await prisma.adminRole.create({
    data: {
      Name: 'Customer Support',
      Description: 'Handles tickets, returns and reviews',
      Permissions: JSON.stringify([
        'dashboard.view', 'orders.view', 'returns.view', 'returns.manage', 'customers.view',
        'reviews.view', 'reviews.manage', 'support.view', 'support.manage',
      ]),
    },
  })
  const financeRole = await prisma.adminRole.create({
    data: {
      Name: 'Finance',
      Description: 'Fees, payment channels and refunds overview',
      Permissions: JSON.stringify(['dashboard.view', 'orders.view', 'returns.view', 'finance.view', 'finance.manage', 'audit.view']),
    },
  })
  await prisma.account.create({
    data: { Username: 'admin', Email: 'admin@hanala.food', PasswordHash: hash, Role: 'Admin', AdminRoleID: superAdmin.RoleID },
  })
  await prisma.account.create({
    data: { Username: 'support1', Email: 'support1@hanala.food', PasswordHash: hash, Role: 'Admin', AdminRoleID: supportRole.RoleID },
  })
  await prisma.account.create({
    data: { Username: 'finance1', Email: 'finance1@hanala.food', PasswordHash: hash, Role: 'Admin', AdminRoleID: financeRole.RoleID },
  })

  console.log('Creating categories…')
  const categoryId = new Map<string, string>()
  for (const [i, [name, description]] of CATEGORIES.entries()) {
    const c = await prisma.foodCategory.create({
      data: { CategoryName: name, Description: description, CreatedAt: new Date(Date.now() - (120 - i * 10) * DAY) },
    })
    categoryId.set(name, c.CategoryID)
  }

  console.log('Creating restaurants and menus…')
  const enterprises: Array<{ id: string; foods: Array<{ id: string; price: number }> }> = []
  for (const [i, r] of RESTAURANTS.entries()) {
    const acc = await prisma.account.create({
      data: {
        Username: r.username,
        Email: `${r.username}@hanala.food`,
        PasswordHash: hash,
        Role: 'Enterprise',
        CreatedAt: new Date(Date.now() - (150 - i * 15) * DAY),
        enterprise: {
          create: {
            EnterpriseName: r.name,
            PhoneNumber: r.phone,
            Address: r.address,
            Description: r.description,
            AvatarURL: img(r.avatar, 800, 400),
            DeliveryTime: r.deliveryTime,
            CreatedAt: new Date(Date.now() - (150 - i * 15) * DAY),
          },
        },
      },
      include: { enterprise: true },
    })
    const foods: Array<{ id: string; price: number }> = []
    for (const [name, cat, price, imageId, description] of r.foods) {
      const f = await prisma.food.create({
        data: {
          EnterpriseID: acc.enterprise!.EnterpriseID,
          FoodCategoryID: categoryId.get(cat)!,
          DishName: name,
          Description: description,
          Price: price,
          Stock: 200,
          ImageURL: img(imageId),
        },
      })
      foods.push({ id: f.FoodID, price })
    }
    enterprises.push({ id: acc.enterprise!.EnterpriseID, foods })
  }

  // A locked restaurant, to exercise admin filters
  await prisma.account.create({
    data: {
      Username: 'phosaigon',
      Email: 'phosaigon@hanala.food',
      PasswordHash: hash,
      Role: 'Enterprise',
      Status: 'Inactive',
      enterprise: {
        create: {
          EnterpriseName: 'Pho Saigon Corner',
          PhoneNumber: '028 3822 3344',
          Address: '12 Le Loi, District 1, Ho Chi Minh City',
          Description: 'Traditional Vietnamese pho (account locked for review)',
          AvatarURL: img('photo-1547592166-23ac45744acd', 800, 400),
          IsOpen: false,
        },
      },
    },
  })

  console.log('Creating customers…')
  const customers: string[] = []
  for (const [i, [username, email, fullName, phone, address]] of CUSTOMERS.entries()) {
    const acc = await prisma.account.create({
      data: {
        Username: username,
        Email: email,
        PasswordHash: hash,
        Role: 'Customer',
        Status: i === 5 ? 'Inactive' : 'Active',
        CreatedAt: new Date(Date.now() - (90 - i * 9) * DAY),
        customer: { create: { FullName: fullName, PhoneNumber: phone, Address: address } },
      },
      include: { customer: true },
    })
    customers.push(acc.customer!.CustomerID)
  }

  console.log('Creating vouchers…')
  const welcome = await prisma.voucher.create({
    data: { Code: 'WELCOME10', DiscountPercent: 10, MinOrderValue: 5, MaxUsage: 500, Status: 'Approved', ExpiryDate: new Date(Date.now() + 60 * DAY) },
  })
  await prisma.voucher.create({
    data: { Code: 'FREESHIP', DiscountAmount: 1.5, MinOrderValue: 8, MaxUsage: 1000, Status: 'Approved', ExpiryDate: new Date(Date.now() + 45 * DAY) },
  })
  await prisma.voucher.create({
    data: { Code: 'PIZZA20', DiscountPercent: 20, MinOrderValue: 10, MaxUsage: 100, Status: 'Pending', CreatedBy: 'Enterprise', EnterpriseID: enterprises[0].id, ExpiryDate: new Date(Date.now() + 30 * DAY) },
  })
  await prisma.voucher.create({
    data: { Code: 'SWEET15', DiscountPercent: 15, MaxUsage: 200, Status: 'Pending', CreatedBy: 'Enterprise', EnterpriseID: enterprises[1].id, ExpiryDate: new Date(Date.now() + 21 * DAY) },
  })
  await prisma.voucher.create({
    data: { Code: 'BREAKFAST5', DiscountAmount: 1, MinOrderValue: 4, MaxUsage: 50, Status: 'Pending', CreatedBy: 'Enterprise', EnterpriseID: enterprises[2].id, ExpiryDate: new Date(Date.now() + 10 * DAY) },
  })
  await prisma.voucher.create({
    data: { Code: 'THAI25', DiscountPercent: 25, MaxUsage: 80, Status: 'Rejected', CreatedBy: 'Enterprise', EnterpriseID: enterprises[4].id, ExpiryDate: new Date(Date.now() + 14 * DAY) },
  })

  console.log('Creating orders and reviews…')
  const STATUSES = ['Completed', 'Completed', 'Completed', 'Delivered', 'Completed', 'Cancelled', 'Completed', 'OutForDelivery', 'Preparing', 'Pending']
  let orderCount = 0
  let reviewCount = 0
  for (let n = 0; n < 72; n++) {
    const daysAgo = Math.floor(rand() * 60)
    // Newest orders are still in progress, older ones are finished
    const status = daysAgo < 1 ? pick(['Pending', 'Preparing', 'OutForDelivery']) : pick(STATUSES.slice(0, 7))
    const customerId = customers[n % 5] // the locked 6th customer has no orders
    const ent = pick(enterprises)
    const lines = [...ent.foods].sort(() => rand() - 0.5).slice(0, 1 + Math.floor(rand() * 3))
    const details = lines.map((f) => {
      const qty = 1 + Math.floor(rand() * 3)
      return { FoodID: f.id, Quantity: qty, UnitPrice: f.price, SubTotal: Math.round(f.price * qty * 100) / 100 }
    })
    const subtotal = Math.round(details.reduce((s, d) => s + d.SubTotal, 0) * 100) / 100
    const useVoucher = n % 9 === 0 && subtotal >= 5
    const discount = useVoucher ? Math.round(subtotal * 10) / 100 : 0
    const date = new Date(Date.now() - daysAgo * DAY - Math.floor(rand() * 10) * 60 * 60 * 1000)
    const method = pick(['Cash', 'Cash', 'Stripe', 'VNPay'])
    const paid = ['Completed', 'Delivered'].includes(status) || (method !== 'Cash' && status !== 'Cancelled')
    const customer = await prisma.customer.findUniqueOrThrow({ where: { CustomerID: customerId } })

    const created = await prisma.order.create({
      data: {
        CustomerID: customerId,
        EnterpriseID: ent.id,
        Status: status,
        Subtotal: subtotal,
        DeliveryFee: 1.5,
        VoucherDiscount: discount,
        TotalAmount: Math.round((subtotal + 1.5 - discount) * 100) / 100,
        VoucherID: useVoucher ? welcome.VoucherID : null,
        RecipientName: customer.FullName,
        RecipientPhone: customer.PhoneNumber ?? '',
        DeliveryAddress: customer.Address ?? '',
        OrderDate: date,
        DeliveredAt: ['Completed', 'Delivered'].includes(status) ? new Date(date.getTime() + 40 * 60 * 1000) : null,
        CancelledAt: status === 'Cancelled' ? new Date(date.getTime() + 5 * 60 * 1000) : null,
        CancelReason: status === 'Cancelled' ? 'Cancelled by customer' : null,
        orderDetails: { create: details },
        payments: {
          create: {
            PaymentMethod: method,
            PaymentStatus: status === 'Cancelled' ? 'Failed' : paid ? 'Paid' : 'Pending',
            PaymentDate: paid ? date : null,
          },
        },
      },
    })
    orderCount++

    // Restaurant side effects: income for delivered orders, notification for new ones
    if (['Completed', 'Delivered'].includes(status)) {
      await prisma.ledgerEntry.create({
        data: {
          EnterpriseID: ent.id,
          TransactionType: 'OrderIncome',
          Description: `Income from order #${created.OrderID.slice(-6).toUpperCase()}`,
          ReferenceType: 'Order',
          ReferenceID: created.OrderID,
          MoneyFlow: 'in',
          Amount: Math.round((subtotal - discount) * 100) / 100,
          CreatedAt: created.DeliveredAt ?? date,
        },
      })
    }
    if (['Pending', 'Preparing', 'OutForDelivery'].includes(status)) {
      await prisma.notification.create({
        data: {
          EnterpriseID: ent.id,
          Type: 'ORDER_CREATED',
          Title: 'New order received',
          Body: `${customer.FullName} placed an order ($${created.TotalAmount.toFixed(2)})`,
          Data: JSON.stringify({ orderId: created.OrderID }),
          CreatedAt: date,
          ReadAt: status === 'Pending' ? null : date,
        },
      })
    }

    if (status === 'Completed' && rand() < 0.45) {
      const [rating, comment] = pick(REVIEW_TEXT)
      await prisma.review.create({
        data: {
          CustomerID: customerId,
          EnterpriseID: ent.id,
          Rating: rating,
          Comment: comment,
          IsHidden: rating <= 2 && rand() < 0.5,
          CreatedAt: new Date(date.getTime() + 2 * 60 * 60 * 1000),
        },
      })
      reviewCount++
    }
  }
  await prisma.voucher.update({
    where: { VoucherID: welcome.VoucherID },
    data: { UsedCount: await prisma.order.count({ where: { VoucherID: welcome.VoucherID } }) },
  })

  console.log('Creating fee rules and support tickets…')
  const admin = await prisma.account.findUniqueOrThrow({ where: { Username: 'admin' } })
  const since = new Date(Date.now() - 90 * DAY)
  await prisma.feeRule.createMany({
    data: [
      { Kind: 'CommissionGlobal', RuleName: 'Standard commission', Percent: 10, IsActive: true, ActivatedAt: since, EffectiveFrom: since, UpdatedByLabel: 'admin' },
      { Kind: 'CommissionCategory', RuleName: 'Drinks promo', Percent: 5, FoodCategoryID: categoryId.get('Drinks')!, IsActive: true, ActivatedAt: since, EffectiveFrom: since, UpdatedByLabel: 'admin' },
      { Kind: 'TransactionGlobal', RuleName: 'Default gateway fee', Percent: 2, IsActive: true, ActivatedAt: since, EffectiveFrom: since, UpdatedByLabel: 'admin' },
      { Kind: 'TransactionChannel', RuleName: 'Stripe card fee', Percent: 2.9, PaymentMethod: 'Stripe', IsActive: true, ActivatedAt: since, EffectiveFrom: since, UpdatedByLabel: 'admin' },
      { Kind: 'TransactionChannel', RuleName: 'VNPay fee', Percent: 2.2, PaymentMethod: 'VNPay', IsActive: true, ActivatedAt: since, EffectiveFrom: since, UpdatedByLabel: 'admin' },
    ],
  })
  const customerAcc = await prisma.account.findUniqueOrThrow({ where: { Username: 'customer' } })
  const pizzaAcc = await prisma.account.findUniqueOrThrow({ where: { Username: 'pizzapalace' } })
  await prisma.supportTicket.create({
    data: {
      AccountID: customerAcc.AccountID,
      Subject: 'Charged twice for one order',
      Description: 'My card shows two payments for the same Stripe order yesterday. Please refund one of them.',
      Category: 'Payment',
      Status: 'InProgress',
      AssignedAdminID: admin.AccountID,
      CreatedAt: new Date(Date.now() - 2 * DAY),
      messages: { create: { SenderAccountID: admin.AccountID, SenderRole: 'Admin', Body: 'Thanks for reporting this. We are checking with Stripe and will refund the duplicate within 3 business days.' } },
    },
  })
  await prisma.supportTicket.create({
    data: { AccountID: customerAcc.AccountID, Subject: 'Cannot update my delivery address', Description: 'The profile page does not save my new address in District 7.', Category: 'Account' },
  })
  await prisma.supportTicket.create({
    data: { AccountID: pizzaAcc.AccountID, Subject: 'How do I change my opening hours for Tet?', Description: 'We close earlier during the Tet holiday. Is there a way to set special hours?', Category: 'Shop' },
  })

  console.log('Creating menus, a bank account and a return request…')
  const MENU_NAMES = [
    ['Best Sellers', 'Our most loved dishes'],
    ['Combo Deals', 'Great value sets for sharing'],
  ]
  for (const ent of enterprises) {
    for (const [MenuName, Description] of MENU_NAMES) {
      await prisma.menu.create({ data: { EnterpriseID: ent.id, MenuName, Description } })
    }
  }
  await prisma.payoutDestination.create({
    data: {
      EnterpriseID: enterprises[0].id,
      Kind: 'BankAccount',
      Label: 'Main account',
      IsDefault: true,
      BankName: 'Vietcombank',
      BankCode: 'VCB',
      AccountHolderName: 'PIZZA PALACE CO LTD',
      AccountNumber: '0123456789',
      VerifiedAt: new Date(),
    },
  })
  const recentDone = await prisma.order.findFirst({
    where: { Status: 'Completed', EnterpriseID: enterprises[0].id },
    include: { orderDetails: true },
    orderBy: { OrderDate: 'desc' },
  })
  if (recentDone) {
    const d = recentDone.orderDetails[0]
    await prisma.order.update({ where: { OrderID: recentDone.OrderID }, data: { DeliveredAt: new Date(Date.now() - DAY) } })
    await prisma.returnRequest.create({
      data: {
        OrderID: recentDone.OrderID,
        CustomerID: recentDone.CustomerID,
        EnterpriseID: recentDone.EnterpriseID,
        ReasonCode: 'quality_issue',
        ReasonText: 'The pizza arrived cold and the crust was soggy.',
        RequestedAmount: d.UnitPrice,
        items: { create: [{ OrderDetailID: d.OrderDetailID, Quantity: 1, LineAmount: d.UnitPrice }] },
      },
    })
  }

  console.log(`Done: ${RESTAURANTS.length + 1} restaurants, ${customers.length} customers, ${orderCount} orders, ${reviewCount} reviews.`)
  console.log(`All accounts use the password: ${PASSWORD}`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
