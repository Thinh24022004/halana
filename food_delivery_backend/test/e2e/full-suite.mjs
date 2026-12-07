/**
 * HanalaFood — end-to-end API test suite.
 *
 * Requirements: backend running on :3001 with a freshly seeded database.
 *   npm run db:seed
 *   node test/e2e/full-suite.mjs
 *
 * Every case has an ID (see test/TEST_CASES.md). Results are written to test/e2e/results.json.
 * The suite changes data (orders, vouchers…), so re-seed before running it again.
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { createRequire } from 'module'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const require = createRequire(path.join(root, 'package.json'))
const { PrismaClient } = require('@prisma/client')
const prisma = new PrismaClient({ datasources: { db: { url: `file:${path.join(root, 'prisma', 'dev.db')}` } } })

const API = process.env.API_URL || 'http://localhost:3001/api'
const PW = 'Password123!'
const results = []
let section = ''

function check(id, title, cond, detail = '') {
  const status = cond ? 'PASS' : 'FAIL'
  results.push({ id, section, title, status, detail: String(detail ?? '').slice(0, 300) })
  console.log(`  ${status} ${id} ${title}${detail && !cond ? `  -> ${String(detail).slice(0, 200)}` : ''}`)
}
const group = (name) => {
  section = name
  console.log(`\n=== ${name}`)
}

async function call(method, url, body, token, extra = {}) {
  const headers = { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(extra.headers || {}) }
  let payload
  if (body instanceof FormData) payload = body
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }
  const r = await fetch(API + url, { method, headers, body: payload })
  const text = await r.text()
  let json = null
  try {
    json = JSON.parse(text)
  } catch {
    /* non-JSON */
  }
  return { status: r.status, body: json, text, headers: r.headers }
}
const login = async (u, p = PW) => (await call('POST', '/auth/login', { username: u, password: p })).body?.accessToken
const msg = (r) => `${r.status} ${r.body?.message ?? r.text?.slice(0, 120)}`

// ---------------------------------------------------------------------------
const tokens = {}
for (const u of ['customer', 'tranbich', 'hoangminh', 'admin', 'support1', 'finance1', 'pizzapalace', 'sweetdreams', 'morningglory']) {
  tokens[u] = await login(u)
}
const C = tokens.customer
const C2 = tokens.tranbich
const A = tokens.admin
const E = tokens.pizzapalace
const E2 = tokens.sweetdreams

const accounts = Object.fromEntries(
  (await prisma.account.findMany({ include: { enterprise: true, customer: true } })).map((a) => [a.Username, a]),
)
const pizzaId = accounts.pizzapalace.enterprise.EnterpriseID
const sweetId = accounts.sweetdreams.enterprise.EnterpriseID
const pizzaFood = await prisma.food.findFirst({ where: { EnterpriseID: pizzaId, IsAvailable: true } })
const sweetFood = await prisma.food.findFirst({ where: { EnterpriseID: sweetId, IsAvailable: true } })
const deliveryInfo = { phone: '0901234567', address: '12 Nguyen Hue, District 1', name: 'Test Buyer' }

// ===========================================================================
group('1. Authentication')
{
  const stamp = Date.now() % 1e6
  let r = await call('POST', '/auth/register', { username: `u${stamp}`, email: `u${stamp}@gmail.com`, password: 'abc12345', confirmPassword: 'abc12345' })
  check('AUTH-01', 'Register a new customer account', r.status === 201 || r.status === 200, msg(r))
  r = await call('POST', '/auth/register', { username: `u${stamp}`, email: `x${stamp}@gmail.com`, password: 'abc12345' })
  check('AUTH-02', 'Duplicate username is rejected (409)', r.status === 409, msg(r))
  r = await call('POST', '/auth/register', { username: `v${stamp}`, email: `u${stamp}@gmail.com`, password: 'abc12345' })
  check('AUTH-03', 'Duplicate email is rejected (409)', r.status === 409, msg(r))
  r = await call('POST', '/auth/register', { username: `w${stamp}`, email: 'bad-email', password: 'abc12345' })
  check('AUTH-04', 'Invalid email is rejected (400)', r.status === 400, msg(r))
  r = await call('POST', '/auth/register', { username: `w${stamp}`, email: `w${stamp}@gmail.com`, password: '123' })
  check('AUTH-05', 'Too-short password is rejected (400)', r.status === 400, msg(r))
  r = await call('POST', '/auth/register', { username: `w${stamp}`, email: `w${stamp}@gmail.com`, password: 'abc12345', confirmPassword: 'zzz12345' })
  check('AUTH-06', 'Mismatched confirm password is rejected', r.status === 400, msg(r))
  r = await call('POST', '/auth/register', { username: `w${stamp}`, email: `w${stamp}@gmail.com`, password: 'abcdefgh' })
  check('AUTH-07', 'Password without a digit is rejected at registration', r.status === 400, msg(r))
  r = await call('POST', '/auth/register', { username: `<script>${stamp}`, email: `s${stamp}@gmail.com`, password: 'abc12345' })
  check('AUTH-08', 'Username with HTML/special characters is rejected', r.status === 400, msg(r))

  r = await call('POST', '/auth/login', { username: 'customer', password: PW })
  check('AUTH-09', 'Login with username', r.status === 200 && !!r.body.accessToken, msg(r))
  r = await call('POST', '/auth/login', { username: 'customer@example.com', password: PW })
  check('AUTH-10', 'Login with email', r.status === 200 && !!r.body.accessToken, msg(r))
  r = await call('POST', '/auth/login', { username: 'customer', password: 'wrong-pass1' })
  const r2 = await call('POST', '/auth/login', { username: 'nobody-xyz', password: 'wrong-pass1' })
  check('AUTH-11', 'Wrong password and unknown user give the same 401 message', r.status === 401 && r2.status === 401 && r.body?.message === r2.body?.message, `${msg(r)} | ${msg(r2)}`)
  r = await call('POST', '/auth/login', { username: 'ngoclan', password: PW })
  check('AUTH-12', 'Locked account cannot log in (403)', r.status === 403, msg(r))
  r = await call('POST', '/auth/login', {})
  check('AUTH-13', 'Empty login body is rejected (400)', r.status === 400, msg(r))

  r = await call('GET', '/auth/me', undefined, C)
  check('AUTH-14', '/auth/me returns the current user', r.status === 200 && JSON.stringify(r.body).includes('customer'), msg(r))
  r = await call('GET', '/orders', undefined, 'not-a-jwt')
  check('AUTH-15', 'Garbage token is rejected (401)', r.status === 401, msg(r))
  const [h, p] = C.split('.')
  const forged = `${h}.${Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, 'base64url').toString()), role: 'Admin' })).toString('base64url')}.${C.split('.')[2]}`
  r = await call('GET', '/admin/customers', undefined, forged)
  check('AUTH-16', 'Token with a tampered role is rejected', r.status === 401, msg(r))
  const unsigned = `${Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')}.${p}.`
  r = await call('GET', '/orders', undefined, unsigned)
  check('AUTH-17', 'alg=none token is rejected', r.status === 401, msg(r))

  // refresh + logout
  const lr = await fetch(API + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'hoangminh', password: PW }) })
  const cookie = (lr.headers.get('set-cookie') || '').split(';')[0]
  check('AUTH-18', 'Login sets an httpOnly refresh cookie', /refresh_token=/.test(cookie) && /HttpOnly/i.test(lr.headers.get('set-cookie') || ''), lr.headers.get('set-cookie'))
  r = await call('POST', '/auth/refresh', undefined, undefined, { headers: { Cookie: cookie } })
  check('AUTH-19', 'Refresh cookie issues a new access token', r.status === 200 && !!r.body?.accessToken, msg(r))
  await call('POST', '/auth/logout', undefined, undefined, { headers: { Cookie: cookie } })
  r = await call('POST', '/auth/refresh', undefined, undefined, { headers: { Cookie: cookie } })
  check('AUTH-20', 'Refresh token no longer works after logout', r.status === 401, msg(r))

  r = await call('POST', '/auth/forgot-password', { email: 'nobody-here@gmail.com' })
  const r3 = await call('POST', '/auth/forgot-password', { email: 'customer@example.com' })
  check('AUTH-21', 'Forgot-password answers the same for unknown and known emails', r.status === 200 && r3.status === 200, `${msg(r)} | ${msg(r3)}`)
  r = await call('POST', '/auth/verify-reset-code', { email: 'customer@example.com', code: '000000' })
  check('AUTH-22', 'Wrong reset code is rejected', r.status === 400, msg(r))
  r = await call('POST', '/auth/reset-password', { tokenId: 'fake', newPassword: 'abc12345' })
  check('AUTH-23', 'Reset password without a verified code is rejected', r.status === 400, msg(r))
  r = await call('POST', '/auth/change-password', { currentPassword: 'wrong-pass1', newPassword: 'abc12345' }, C2)
  check('AUTH-24', 'Change password needs the correct current password', r.status === 401, msg(r))

  // brute force
  const tries = []
  for (let i = 0; i < 12; i++) tries.push((await call('POST', '/auth/login', { username: 'thuha', password: `wrong${i}xyz` })).status)
  check('AUTH-25', 'Repeated wrong logins are throttled (429) or locked', tries.some((s) => s === 429 || s === 403), `statuses: ${tries.join(',')}`)
}

// ===========================================================================
group('2. Authorization (role matrix)')
{
  const adminGets = ['/admin/customers', '/admin/enterprises', '/admin/orders', '/admin/dashboard/summary', '/admin/vouchers', '/admin/reviews', '/admin/support/tickets', '/admin/audit-logs', '/admin/staff', '/admin/roles', '/admin/payment-channels', '/admin/returns', '/admin/finance/commission-fees/global']
  const entGets = ['/enterprise/orders', '/enterprise/profile', '/enterprise/dashboard/stats', '/enterprise/income/summary', '/enterprise/reviews', '/enterprise/returns', '/enterprise/bank-accounts']
  const custGets = ['/orders', '/favorites/foods', '/support/tickets', '/customers/me', '/settings']

  let bad = []
  for (const u of adminGets) if ((await call('GET', u)).status !== 401) bad.push(u)
  for (const u of entGets) if ((await call('GET', u)).status !== 401) bad.push(u)
  for (const u of custGets) if ((await call('GET', u)).status !== 401) bad.push(u)
  check('AUTHZ-01', 'Every protected endpoint returns 401 without a token', bad.length === 0, bad.join(', '))

  bad = []
  for (const u of adminGets) if ((await call('GET', u, undefined, C)).status !== 403) bad.push(u)
  check('AUTHZ-02', 'Customer gets 403 on all admin endpoints', bad.length === 0, bad.join(', '))
  bad = []
  for (const u of adminGets) if ((await call('GET', u, undefined, E)).status !== 403) bad.push(u)
  check('AUTHZ-03', 'Restaurant gets 403 on all admin endpoints', bad.length === 0, bad.join(', '))
  bad = []
  for (const u of entGets) if ((await call('GET', u, undefined, C)).status !== 403) bad.push(u)
  check('AUTHZ-04', 'Customer gets 403 on restaurant endpoints', bad.length === 0, bad.join(', '))
  bad = []
  for (const u of entGets) if ((await call('GET', u, undefined, A)).status !== 403) bad.push(u)
  check('AUTHZ-05', 'Admin gets 403 on restaurant-owner endpoints', bad.length === 0, bad.join(', '))
  bad = []
  for (const u of adminGets) if ((await call('GET', u, undefined, A)).status !== 200) bad.push(`${u}:${(await call('GET', u, undefined, A)).status}`)
  check('AUTHZ-06', 'Super admin can open every admin endpoint', bad.length === 0, bad.join(', '))

  let r = await call('POST', '/categories', { name: 'Hacked' }, C)
  check('AUTHZ-07', 'Customer cannot create categories', r.status === 403, msg(r))
  r = await call('GET', '/admin/staff', undefined, tokens.support1)
  const r2 = await call('GET', '/admin/support/tickets', undefined, tokens.support1)
  check('AUTHZ-08', 'Support staff: support tickets yes, staff management no', r2.status === 200 && r.status === 403, `tickets ${r2.status}, staff ${r.status}`)
  r = await call('GET', '/admin/finance/commission-fees/global', undefined, tokens.finance1)
  const r3 = await call('GET', '/admin/support/tickets', undefined, tokens.finance1)
  check('AUTHZ-09', 'Finance staff: fees yes, support tickets no', r.status === 200 && r3.status === 403, `fees ${r.status}, tickets ${r3.status}`)
  r = await call('GET', `/customers/by-account?accountId=${accounts.tranbich.AccountID}`, undefined, C)
  check('AUTHZ-10', "Customer cannot read another customer's profile by account id", r.status === 403, msg(r))
}

// ===========================================================================
group('3. Catalog & search')
{
  let r = await call('GET', '/restaurants')
  const rest = r.body?.restaurants ?? []
  check('CAT-01', 'Restaurant list loads', r.status === 200 && rest.length > 0, msg(r))
  check('CAT-02', 'Locked restaurants are hidden from the public list', !rest.some((x) => x.name === accounts.phosaigon?.enterprise?.EnterpriseName), rest.map((x) => x.name).join(', '))
  r = await call('GET', `/restaurants/${pizzaId}`)
  check('CAT-03', 'Restaurant detail loads', r.status === 200, msg(r))
  r = await call('GET', '/restaurants/does-not-exist')
  check('CAT-04', 'Unknown restaurant returns 404', r.status === 404, msg(r))
  r = await call('GET', `/restaurants/${accounts.phosaigon.enterprise.EnterpriseID}`)
  check('CAT-05', 'Locked restaurant detail is not public', r.status === 404, msg(r))
  r = await call('GET', '/foods?limit=200')
  const foods = r.body?.foods ?? []
  check('CAT-06', 'Food list loads', r.status === 200 && foods.length > 0, msg(r))
  check('CAT-07', 'Food list contains no dishes from locked restaurants', !foods.some((f) => f.restaurantId === accounts.phosaigon.enterprise.EnterpriseID), '')
  r = await call('GET', '/foods?limit=-5&page=-1')
  check('CAT-08', 'Negative paging values do not crash (no 500)', r.status < 500, msg(r))
  r = await call('GET', '/categories')
  check('CAT-09', 'Categories load', r.status === 200, msg(r))

  r = await call('GET', '/search?q=pizza')
  check('SRCH-01', 'Search "pizza" finds pizza', r.status === 200 && r.body.foods.some((f) => /pizza/i.test(f.name ?? f.dishName)), msg(r))
  r = await call('GET', '/search?q=ca%20phe')
  check('SRCH-02', 'Accent-free Vietnamese query works ("ca phe")', r.status === 200 && r.body.total.foods + r.body.total.restaurants > 0, JSON.stringify(r.body?.total))
  r = await call('GET', `/search?q=${encodeURIComponent("' OR 1=1 --")}`)
  check('SRCH-03', 'SQL-injection-like query is harmless', r.status === 200, msg(r))
  r = await call('GET', `/search?q=${'a'.repeat(5000)}`)
  check('SRCH-04', 'Very long query does not crash', r.status === 200, msg(r))
  r = await call('GET', '/search?q=pizza&minPrice=abc&maxPrice=-1&minRating=xyz&page=0&limit=100000')
  check('SRCH-05', 'Garbage filter values do not crash', r.status === 200, msg(r))
  r = await call('GET', '/search?q=pizza&minPrice=100&maxPrice=1')
  check('SRCH-06', 'minPrice > maxPrice returns no dishes rather than an error', r.status === 200 && r.body.foods.length === 0, msg(r))
  r = await call('GET', '/search/suggest?q=')
  check('SRCH-07', 'Empty suggestion query is OK', r.status === 200, msg(r))
}

// ===========================================================================
group('4. Cart')
{
  await call('DELETE', '/cart', undefined, C)
  let r = await call('POST', '/cart/items', { foodId: pizzaFood.FoodID, quantity: 2 }, C)
  check('CART-01', 'Add a dish to the cart', r.status === 200 || r.status === 201, msg(r))
  r = await call('GET', '/cart', undefined, C)
  const item = (r.body?.items ?? []).find((i) => (i.foodId ?? i.menuItem?.id ?? i.food?.id) === pizzaFood.FoodID) ?? r.body?.items?.[0]
  check('CART-02', 'Cart shows the dish with quantity 2', !!item && item.quantity === 2, JSON.stringify(r.body).slice(0, 200))
  r = await call('POST', '/cart/items', { foodId: 'no-such-food', quantity: 1 }, C)
  check('CART-03', 'Unknown dish cannot be added', r.status === 404 || r.status === 400, msg(r))
  r = await call('POST', '/cart/items', { foodId: pizzaFood.FoodID, quantity: 0 }, C)
  check('CART-04', 'Quantity 0 is rejected', r.status === 400, msg(r))
  r = await call('POST', '/cart/items', { foodId: pizzaFood.FoodID, quantity: -3 }, C)
  check('CART-05', 'Negative quantity is rejected', r.status === 400, msg(r))
  r = await call('POST', '/cart/items', { foodId: pizzaFood.FoodID, quantity: 1000000 }, C)
  check('CART-06', 'Absurd quantity (1,000,000) is rejected or capped', r.status === 400 || (await call('GET', '/cart', undefined, C)).body.items.every((i) => i.quantity <= 1000), msg(r))
  r = await call('PATCH', `/cart/items/${pizzaFood.FoodID}`, { quantity: 3 }, C)
  check('CART-07', 'Update cart quantity', r.status === 200, msg(r))
  r = await call('PATCH', `/cart/items/${pizzaFood.FoodID}`, { quantity: 1.5 }, C)
  check('CART-08', 'Fractional quantity is rejected or rounded', r.status === 400 || Number.isInteger((await call('GET', '/cart', undefined, C)).body.items[0]?.quantity), msg(r))
  const unavailable = await prisma.food.update({ where: { FoodID: sweetFood.FoodID }, data: { IsAvailable: false } })
  r = await call('POST', '/cart/items', { foodId: unavailable.FoodID, quantity: 1 }, C)
  check('CART-09', 'Unavailable dish cannot be added', r.status === 400 || r.status === 404, msg(r))
  await prisma.food.update({ where: { FoodID: sweetFood.FoodID }, data: { IsAvailable: true } })
  r = await call('DELETE', '/cart', undefined, C)
  const after = await call('GET', '/cart', undefined, C)
  check('CART-10', 'Clear cart empties it', r.status === 200 && after.body.items.length === 0, msg(r))
}

// ===========================================================================
group('5. Checkout (cash)')
{
  const items = [{ foodId: pizzaFood.FoodID, quantity: 2 }]
  let r = await call('POST', '/orders', { cartItems: items, deliveryInfo: { ...deliveryInfo, phone: '' } }, C)
  check('CHK-01', 'Missing phone is rejected', r.status === 400, msg(r))
  r = await call('POST', '/orders', { cartItems: items, deliveryInfo: { ...deliveryInfo, address: '' } }, C)
  check('CHK-02', 'Missing address is rejected', r.status === 400, msg(r))
  r = await call('POST', '/orders', { cartItems: items, deliveryInfo: { ...deliveryInfo, phone: 'abc' } }, C)
  check('CHK-03', 'Invalid phone number ("abc") is rejected', r.status === 400, msg(r))
  r = await call('POST', '/orders', { cartItems: [], deliveryInfo }, C)
  check('CHK-04', 'Empty cart is rejected', r.status === 400, msg(r))
  r = await call('POST', '/orders', { cartItems: [{ foodId: 'nope', quantity: 1 }], deliveryInfo }, C)
  check('CHK-05', 'Unknown dish is rejected', r.status === 400, msg(r))

  r = await call('POST', '/orders', { cartItems: items, deliveryInfo }, C)
  const orderId = r.body?.orderId
  check('CHK-06', 'Cash order is placed', (r.status === 200 || r.status === 201) && !!orderId, msg(r))
  const o = orderId ? await prisma.order.findUnique({ where: { OrderID: orderId } }) : null
  const expected = Math.round((pizzaFood.Price * 2 + o?.DeliveryFee) * 100) / 100
  check('CHK-07', 'Order total = price × qty + delivery fee', o && Math.abs(o.TotalAmount - expected) < 0.001, `total ${o?.TotalAmount} expected ${expected}`)
  check('CHK-08', 'Prices come from the server, not the client', o && o.Subtotal === Math.round(pizzaFood.Price * 2 * 100) / 100, `subtotal ${o?.Subtotal}`)
  r = await call('POST', '/orders', { cartItems: [{ foodId: pizzaFood.FoodID, quantity: 2, price: 0.01 }], deliveryInfo }, C)
  const cheap = r.body?.orderId ? await prisma.order.findUnique({ where: { OrderID: r.body.orderId } }) : null
  check('CHK-09', 'Client-sent price is ignored', cheap && cheap.Subtotal === Math.round(pizzaFood.Price * 2 * 100) / 100, `subtotal ${cheap?.Subtotal}`)

  r = await call('POST', '/orders', { cartItems: [{ foodId: pizzaFood.FoodID, quantity: 1 }, { foodId: sweetFood.FoodID, quantity: 1 }], deliveryInfo }, C)
  check('CHK-10', 'Cart with two restaurants is split into two orders', (r.body?.orderIds ?? []).length === 2, msg(r))

  // stock
  const stockBefore = (await prisma.food.findUnique({ where: { FoodID: pizzaFood.FoodID } })).Stock
  await call('POST', '/orders', { cartItems: [{ foodId: pizzaFood.FoodID, quantity: 3 }], deliveryInfo }, C)
  const stockAfter = (await prisma.food.findUnique({ where: { FoodID: pizzaFood.FoodID } })).Stock
  check('CHK-11', 'Placing an order decreases the dish stock', stockAfter === stockBefore - 3, `before ${stockBefore}, after ${stockAfter}`)
  await prisma.food.update({ where: { FoodID: sweetFood.FoodID }, data: { Stock: 1 } })
  r = await call('POST', '/orders', { cartItems: [{ foodId: sweetFood.FoodID, quantity: 5 }], deliveryInfo }, C)
  check('CHK-12', 'Ordering more than the stock is rejected', r.status === 400, msg(r))
  await prisma.food.update({ where: { FoodID: sweetFood.FoodID }, data: { Stock: 100 } })
  r = await call('POST', '/orders', { cartItems: [{ foodId: pizzaFood.FoodID, quantity: 1000000 }], deliveryInfo }, C)
  check('CHK-13', 'Absurd quantity (1,000,000) is rejected', r.status === 400, msg(r))

  // closed restaurant
  await prisma.enterprise.update({ where: { EnterpriseID: sweetId }, data: { IsOpen: false } })
  r = await call('POST', '/orders', { cartItems: [{ foodId: sweetFood.FoodID, quantity: 1 }], deliveryInfo }, C)
  check('CHK-14', 'Closed restaurant (switched off) does not accept orders', r.status === 400, msg(r))
  await prisma.enterprise.update({ where: { EnterpriseID: sweetId }, data: { IsOpen: true, OpenHours: '03:00', CloseHours: '03:01' } })
  r = await call('POST', '/orders', { cartItems: [{ foodId: sweetFood.FoodID, quantity: 1 }], deliveryInfo }, C)
  check('CHK-15', 'Restaurant outside its opening hours does not accept orders', r.status === 400, msg(r))
  await prisma.enterprise.update({ where: { EnterpriseID: sweetId }, data: { OpenHours: '00:00', CloseHours: '23:59' } })

  r = await call('POST', '/orders', { cartItems: items, deliveryInfo }, E)
  check('CHK-16', 'A restaurant account cannot place customer orders', r.status === 403, msg(r))
  r = await call('POST', '/orders', { cartItems: items, deliveryInfo: { ...deliveryInfo, address: 'x'.repeat(5000) } }, C)
  check('CHK-17', 'Extremely long address (5,000 chars) is rejected', r.status === 400, msg(r))
}

// ===========================================================================
group('6. Vouchers')
{
  const mk = (data) => prisma.voucher.create({ data: { Status: 'Approved', CreatedBy: 'Admin', ...data } })
  const pct = await mk({ Code: `PCT${Date.now() % 1e6}`, DiscountPercent: 20 })
  const used = await mk({ Code: `USED${Date.now() % 1e6}`, DiscountAmount: 2, MaxUsage: 1, UsedCount: 1 })
  const expired = await mk({ Code: `EXP${Date.now() % 1e6}`, DiscountAmount: 2, ExpiryDate: new Date(Date.now() - 86400000) })
  const minv = await mk({ Code: `MIN${Date.now() % 1e6}`, DiscountAmount: 2, MinOrderValue: 9999 })
  const pending = await prisma.voucher.create({ data: { Code: `PEND${Date.now() % 1e6}`, DiscountAmount: 2, Status: 'Pending', CreatedBy: 'Enterprise', EnterpriseID: pizzaId } })
  const other = await mk({ Code: `SWEET${Date.now() % 1e6}`, DiscountAmount: 1, EnterpriseID: sweetId })
  const one = await mk({ Code: `ONE${Date.now() % 1e6}`, DiscountAmount: 1, MaxUsage: 1 })
  const items = [{ foodId: pizzaFood.FoodID, quantity: 2 }]
  const place = (code, token = C) => call('POST', '/orders', { cartItems: items, deliveryInfo, voucherCode: code }, token)

  let r = await place(pct.Code.toLowerCase())
  const o = r.body?.orderId ? await prisma.order.findUnique({ where: { OrderID: r.body.orderId } }) : null
  check('VCH-01', '20% voucher applied (code is case-insensitive)', o && Math.abs(o.VoucherDiscount - Math.round(pizzaFood.Price * 2 * 20) / 100) < 0.01, `${msg(r)} discount ${o?.VoucherDiscount}`)
  r = await place(used.Code)
  check('VCH-02', 'Fully used voucher is rejected', r.status === 400, msg(r))
  r = await place(expired.Code)
  check('VCH-03', 'Expired voucher is rejected', r.status === 400, msg(r))
  r = await place(minv.Code)
  check('VCH-04', 'Voucher below its minimum order is rejected', r.status === 400, msg(r))
  r = await place(pending.Code)
  check('VCH-05', 'Voucher not yet approved by admin is rejected', r.status === 400, msg(r))
  r = await place(other.Code)
  check('VCH-06', "Another restaurant's voucher does not apply", r.status === 400, msg(r))
  r = await place('NOSUCHCODE')
  check('VCH-07', 'Unknown voucher code is rejected', r.status === 400, msg(r))
  const [a, b] = await Promise.all([place(one.Code), place(one.Code, C2)])
  const usedCount = (await prisma.voucher.findUnique({ where: { VoucherID: one.VoucherID } })).UsedCount
  check('VCH-08', 'Single-use voucher used by two orders at the same time is only accepted once', usedCount <= 1 && [a.status, b.status].filter((s) => s === 400).length >= 1, `statuses ${a.status}/${b.status}, UsedCount ${usedCount}`)
  r = await call('GET', '/vouchers', undefined, C)
  check('VCH-09', 'Public voucher list shows no pending/expired vouchers', r.status === 200 && !JSON.stringify(r.body).includes(pending.Code) && !JSON.stringify(r.body).includes(expired.Code), msg(r))
  r = await call('POST', '/admin/vouchers', { Code: 'BAD', DiscountPercent: 150 }, A)
  check('VCH-10', 'Admin cannot create a voucher with more than 100% discount', r.status === 400, msg(r))
  r = await call('POST', '/enterprise/voucher', { Code: `ENT${Date.now() % 1e6}`, DiscountAmount: -5 }, E)
  check('VCH-11', 'Restaurant cannot create a negative-amount voucher', r.status === 400, msg(r))
}

// ===========================================================================
group('7. Order lifecycle & data isolation')
{
  const place = async (token = C) => (await call('POST', '/orders', { cartItems: [{ foodId: pizzaFood.FoodID, quantity: 1 }], deliveryInfo }, token)).body?.orderId
  const o1 = await place()
  let r = await call('GET', `/orders/${o1}`, undefined, C)
  check('ORD-01', 'Customer can view their own order', r.status === 200, msg(r))
  r = await call('GET', `/orders/${o1}`, undefined, C2)
  check('ORD-02', "Customer cannot view another customer's order (IDOR)", r.status === 404 || r.status === 403, msg(r))
  r = await call('DELETE', `/orders/${o1}`, undefined, C2)
  check('ORD-03', "Customer cannot cancel another customer's order", r.status === 404 || r.status === 403, msg(r))
  r = await call('PATCH', `/enterprise/orders/${o1}/status`, { status: 'Confirmed' }, E2)
  check('ORD-04', "Restaurant cannot change another restaurant's order", r.status === 404 || r.status === 403, msg(r))
  r = await call('GET', `/enterprise/orders/${o1}`, undefined, E2)
  check('ORD-05', "Restaurant cannot read another restaurant's order", r.status === 404 || r.status === 403, msg(r))
  r = await call('PATCH', `/enterprise/orders/${o1}/status`, { status: 'Delivered' }, E)
  check('ORD-06', 'Status cannot jump from Pending to Delivered', r.status === 400, msg(r))
  r = await call('PATCH', `/enterprise/orders/${o1}/status`, { status: 'Hacked' }, E)
  check('ORD-07', 'Unknown status is rejected', r.status === 400, msg(r))
  for (const s of ['Confirmed', 'Preparing']) r = await call('PATCH', `/enterprise/orders/${o1}/status`, { status: s }, E)
  check('ORD-08', 'Restaurant moves the order Pending → Confirmed → Preparing', r.status === 200, msg(r))
  r = await call('DELETE', `/orders/${o1}`, undefined, C)
  check('ORD-09', 'Customer cannot cancel once the order is being prepared', r.status === 400, msg(r))
  for (const s of ['OutForDelivery', 'Delivered']) r = await call('PATCH', `/enterprise/orders/${o1}/status`, { status: s }, E)
  check('ORD-10', 'Order reaches Delivered', r.status === 200, msg(r))
  r = await call('PATCH', `/enterprise/orders/${o1}/status`, { status: 'Cancelled' }, E)
  check('ORD-11', 'Delivered order cannot be cancelled', r.status === 400, msg(r))

  const o2 = await place()
  r = await call('DELETE', `/orders/${o2}`, undefined, C)
  check('ORD-12', 'Customer can cancel a pending order', r.status === 200, msg(r))
  r = await call('DELETE', `/orders/${o2}`, undefined, C)
  check('ORD-13', 'Cancelling twice is rejected', r.status === 400, msg(r))
  const pay = await prisma.payment.findFirst({ where: { OrderID: o2 } })
  check('ORD-14', 'Cancelled cash order payment is marked Failed', pay?.PaymentStatus === 'Failed', pay?.PaymentStatus)

  r = await call('GET', '/orders?status=delivered', undefined, C)
  check('ORD-15', 'Order list filter by status works', r.status === 200 && r.body.orders.every((x) => x.status === 'Delivered'), msg(r))
  r = await call('GET', '/orders', undefined, C2)
  check('ORD-16', "Order list never contains other customers' orders", r.status === 200 && !r.body.orders.some((x) => x.id === o1), '')
  r = await call('GET', `/orders/track/${o1}`)
  check('ORD-17', 'Public tracking link does not leak phone/address', r.status !== 200 || !/0901234567|Nguyen Hue/.test(r.text), r.text.slice(0, 200))

  // returns
  r = await call('POST', `/orders/${o1}/returns`, { reasonCode: 'NOT_A_REASON', items: [] }, C)
  check('RET-01', 'Return with an invalid reason is rejected', r.status === 400, msg(r))
  const detail = await prisma.orderDetail.findFirst({ where: { OrderID: o1 } })
  const reason = 'wrong_item'
  r = await call('POST', `/orders/${o1}/returns`, { reasonCode: reason, reasonText: 'Wrong pizza', requestedSolution: 'Refund', items: [{ orderDetailId: detail.OrderDetailID, quantity: 99 }] }, C)
  check('RET-02', 'Return quantity larger than ordered is rejected', r.status === 400, msg(r))
  r = await call('POST', `/orders/${o1}/returns`, { reasonCode: reason, reasonText: 'Wrong pizza', requestedSolution: 'Refund', items: [{ orderDetailId: detail.OrderDetailID, quantity: 1 }] }, C)
  check('RET-03', 'Valid return request is accepted', r.status === 200 || r.status === 201, msg(r))
  r = await call('POST', `/orders/${o1}/returns`, { reasonCode: reason, reasonText: 'again', requestedSolution: 'Refund', items: [{ orderDetailId: detail.OrderDetailID, quantity: 1 }] }, C)
  check('RET-04', 'Second return for the same order is rejected', r.status === 400, msg(r))
  r = await call('POST', `/orders/${o1}/returns`, { reasonCode: reason, items: [{ orderDetailId: detail.OrderDetailID, quantity: 1 }] }, C2)
  check('RET-05', "Customer cannot request a return on someone else's order", r.status === 404, msg(r))
  const o3 = await place()
  r = await call('POST', `/orders/${o3}/returns`, { reasonCode: reason, items: [] }, C)
  check('RET-06', 'Return on a not-yet-delivered order is rejected', r.status === 400, msg(r))
}

// ===========================================================================
group('8. Reviews')
{
  const fd = (o) => {
    const f = new FormData()
    for (const [k, v] of Object.entries(o)) f.append(k, String(v))
    return f
  }
  const newbie = `rv${Date.now() % 1e6}`
  await call('POST', '/auth/register', { username: newbie, email: `${newbie}@gmail.com`, password: 'abc12345' })
  const N = await login(newbie, 'abc12345')
  let r = await call('POST', '/reviews', fd({ enterpriseId: pizzaId, rating: 5, comment: 'great' }), N)
  check('REV-01', 'Cannot review a restaurant you never ordered from', r.status === 403, msg(r))
  r = await call('POST', '/reviews', fd({ enterpriseId: pizzaId, rating: 9 }), C)
  check('REV-02', 'Rating above 5 is rejected', r.status === 400, msg(r))
  r = await call('POST', '/reviews', fd({ enterpriseId: pizzaId, rating: 0, comment: '' }), C)
  check('REV-03', 'Rating 0 without comment is rejected', r.status === 400, msg(r))
  r = await call('POST', '/reviews', fd({ enterpriseId: pizzaId, rating: 'abc' }), C)
  check('REV-04', 'Non-numeric rating ("abc") is rejected', r.status === 400, msg(r))
  r = await call('POST', '/reviews', fd({ enterpriseId: pizzaId, rating: 5, comment: 'x'.repeat(20000) }), C)
  check('REV-05', 'Extremely long comment (20,000 chars) is rejected', r.status === 400, msg(r))
  r = await call('POST', '/reviews', fd({ enterpriseId: pizzaId, rating: 4, comment: 'Nice <b>pizza</b>' }), C)
  check('REV-06', 'Valid review is accepted', r.status === 200 || r.status === 201, msg(r))
  const before = (await call('GET', `/restaurants/${pizzaId}/reviews?limit=100`)).body.totalReviews
  for (let i = 0; i < 3; i++) await call('POST', '/reviews', fd({ enterpriseId: pizzaId, rating: 1, comment: `spam ${i}` }), C)
  const after = (await call('GET', `/restaurants/${pizzaId}/reviews?limit=100`)).body.totalReviews
  check('REV-07', 'One customer cannot flood a restaurant with many reviews', after - before <= 1, `reviews went from ${before} to ${after}`)
  r = await call('POST', '/reviews', fd({ enterpriseId: pizzaId, rating: 5 }), E)
  check('REV-08', 'Restaurant cannot review (itself)', r.status === 403, msg(r))
  const rev = await prisma.review.findFirst({ where: { EnterpriseID: sweetId } })
  r = await call('PATCH', `/enterprise/reviews/${rev?.ReviewID}`, { isHidden: true }, E)
  check('REV-09', "Restaurant cannot reply to another restaurant's review", r.status === 404 || r.status === 403, msg(r))
}

// ===========================================================================
group('9. Profile & account')
{
  let r = await call('PUT', '/customers/update-profile', { phone: '123' }, C2)
  check('PRO-01', 'Invalid phone rejected on profile', r.status === 400, msg(r))
  r = await call('PUT', '/customers/update-profile', { email: 'someone@gmail.con' }, C2)
  check('PRO-02', 'Email typo domain (.con) rejected', r.status === 400, msg(r))
  r = await call('PUT', '/customers/update-profile', { email: 'customer@example.com' }, C2)
  check('PRO-03', "Cannot take another user's email", r.status === 409 || r.status === 400, msg(r))
  r = await call('PUT', '/customers/update-profile', { fullName: 'Tran Thi Bich', phone: '0912345678', address: '45 Le Loi, District 1' }, C2)
  check('PRO-04', 'Valid profile update works', r.status === 200, msg(r))
  const f = new FormData()
  f.append('file', new Blob(['<?php echo 1; ?>'], { type: 'image/png' }), 'evil.png')
  r = await call('POST', '/auth/avatar', f, C2)
  check('PRO-05', 'Fake image (PHP renamed .png) avatar upload is rejected', r.status === 400, msg(r))
}

// ===========================================================================
group('10. Favorites')
{
  let r = await call('POST', `/favorites/restaurants/${pizzaId}`, undefined, C)
  check('FAV-01', 'Add favorite restaurant', r.status === 200 || r.status === 201, msg(r))
  r = await call('POST', `/favorites/restaurants/${pizzaId}`, undefined, C)
  check('FAV-02', 'Adding the same favorite twice does not error', r.status < 500, msg(r))
  r = await call('GET', `/favorites/restaurants/${pizzaId}/status`, undefined, C)
  check('FAV-03', 'Favorite status reports true', r.status === 200 && JSON.stringify(r.body).includes('true'), msg(r))
  r = await call('POST', '/favorites/foods/not-a-real-id', undefined, C)
  check('FAV-04', 'Favoriting a non-existent dish is rejected', r.status === 404 || r.status === 400, msg(r))
  r = await call('DELETE', `/favorites/restaurants/${pizzaId}`, undefined, C)
  check('FAV-05', 'Remove favorite', r.status === 200, msg(r))
}

// ===========================================================================
group('11. Support tickets')
{
  let r = await call('POST', '/support/tickets', { subject: 'Hi', description: 'short' }, C)
  check('SUP-01', 'Too-short ticket is rejected', r.status === 400, msg(r))
  r = await call('POST', '/support/tickets', { subject: 'Missing item', description: 'My order was missing a drink.' }, C)
  const tid = r.body?.ticketId
  check('SUP-02', 'Create a ticket', !!tid, msg(r))
  r = await call('GET', `/support/tickets/${tid}`, undefined, C2)
  check('SUP-03', "Another customer cannot read the ticket (IDOR)", r.status === 404, msg(r))
  r = await call('DELETE', `/support/tickets/${tid}`, undefined, C2)
  check('SUP-04', "Another customer cannot delete the ticket", r.status === 404, msg(r))
  r = await call('POST', `/admin/support/tickets/${tid}/claim`, undefined, tokens.support1)
  check('SUP-05', 'Support staff can claim the ticket', r.status === 200 || r.status === 201, msg(r))
  r = await call('PATCH', `/support/tickets/${tid}`, { subject: 'Edited' }, C)
  check('SUP-06', 'Ticket can no longer be edited after it is claimed', r.status === 400, msg(r))
  r = await call('POST', `/admin/support/tickets/${tid}/reply`, { message: 'We are on it' }, tokens.support1)
  check('SUP-07', 'Support staff can reply', r.status === 200 || r.status === 201, msg(r))
  r = await call('GET', `/support/tickets/${tid}`, undefined, C)
  check('SUP-08', 'Customer sees the reply', r.status === 200 && JSON.stringify(r.body).includes('We are on it'), msg(r))
}

// ===========================================================================
group('12. Restaurant (enterprise) management')
{
  const cat = await prisma.foodCategory.findFirst()
  let r = await call('POST', '/enterprise/food', { DishName: 'Test Dish', Price: -1, FoodCategoryID: cat.CategoryID }, E)
  check('ENT-01', 'Negative price is rejected', r.status === 400, msg(r))
  r = await call('POST', '/enterprise/food', { DishName: '', Price: 5, FoodCategoryID: cat.CategoryID }, E)
  check('ENT-02', 'Empty dish name is rejected', r.status === 400, msg(r))
  r = await call('POST', '/enterprise/food', { DishName: 'Gold Pizza', Price: 999999999, FoodCategoryID: cat.CategoryID }, E)
  check('ENT-03', 'Unrealistic price (999,999,999) is rejected', r.status === 400, msg(r))
  r = await call('POST', '/enterprise/food', { DishName: 'Test Dish', Price: 5, Stock: 10, FoodCategoryID: cat.CategoryID }, E)
  const fid = r.body?.food?.FoodID
  check('ENT-04', 'Create a dish', !!fid, msg(r))
  r = await call('PUT', '/enterprise/food', { FoodID: fid, Price: 6 }, E2)
  check('ENT-05', "Another restaurant cannot edit this dish", r.status === 404 || r.status === 403, msg(r))
  r = await call('PUT', '/enterprise/food', { FoodID: pizzaFood.FoodID, DishName: 'Hacked' }, E2)
  check('ENT-06', "Restaurant cannot rename another restaurant's dish", r.status === 404 || r.status === 403, msg(r))
  r = await call('DELETE', `/enterprise/food?foodId=${pizzaFood.FoodID}`, undefined, E2)
  const stillThere = await prisma.food.findUnique({ where: { FoodID: pizzaFood.FoodID } })
  check('ENT-07', "Restaurant cannot delete another restaurant's dish", !!stillThere && !stillThere.IsDeleted, msg(r))
  r = await call('PUT', '/enterprise/profile', { PhoneNumber: 'abc' }, E)
  check('ENT-08', 'Invalid shop phone is rejected', r.status === 400, msg(r))
  r = await call('PUT', '/enterprise/profile', { OpenHours: '25:00', CloseHours: '10:00' }, E)
  check('ENT-09', 'Invalid opening hours are rejected', r.status === 400, msg(r))
  r = await call('POST', '/enterprise/income/withdraw', { amount: 99999999 }, E)
  const payout = r.body?.payoutRequest ? await prisma.payoutRequest.findUnique({ where: { PayoutRequestID: r.body.payoutRequest.id } }) : null
  check('ENT-10', 'Withdrawal pays out exactly the available balance (client amount ignored)', r.status === 400 || (payout && payout.Amount < 99999999), `${msg(r)} amount ${payout?.Amount}`)
  r = await call('POST', '/enterprise/income/withdraw', {}, E)
  check('ENT-11', 'A second withdrawal while one is pending is rejected', r.status === 400, msg(r))
  r = await call('DELETE', '/enterprise/food', undefined, E)
  check('ENT-12', 'Delete dish without foodId returns 400 (not 500)', r.status === 400, msg(r))
}

// ===========================================================================
group('13. Admin operations')
{
  let r = await call('GET', '/admin/dashboard/summary', undefined, A)
  check('ADM-01', 'Dashboard summary loads', r.status === 200, msg(r))
  const victim = accounts.quocbao
  r = await call('POST', `/admin/customers/${victim.customer.CustomerID}/lock`, undefined, A)
  const lockedLogin = await call('POST', '/auth/login', { username: 'quocbao', password: PW })
  check('ADM-02', 'Admin locks a customer → they can no longer log in', lockedLogin.status === 403, `${msg(r)} | login ${lockedLogin.status}`)
  const qbToken = tokens.quocbao ?? null
  void qbToken
  r = await call('POST', '/admin/categories', { name: '' }, A)
  const r2 = await call('POST', '/categories', { name: '' }, A)
  check('ADM-03', 'Empty category name is rejected', r2.status === 400, `${msg(r2)}`)
  r = await call('GET', '/admin/audit-logs', undefined, A)
  check('ADM-04', 'Audit log records admin actions', r.status === 200 && JSON.stringify(r.body).length > 50, msg(r))
  r = await call('GET', '/admin/audit-logs', undefined, A)
  check('ADM-05', 'Audit log never stores passwords', !/Password123!/.test(r.text), '')
  r = await call('DELETE', `/admin/staff/${accounts.admin.AccountID}`, undefined, A)
  const selfLock = await call('PATCH', `/admin/staff/${accounts.admin.AccountID}`, { status: 'Inactive' }, A)
  check('ADM-06', 'Admin cannot lock or delete their own account', ![200, 204].includes(r.status) && ![200, 204].includes(selfLock.status), `delete ${r.status}, lock ${selfLock.status}`)
}

// ===========================================================================
group('14. General robustness')
{
  let r = await fetch(API + '/orders', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${C}` }, body: '{bad json' })
  check('GEN-01', 'Malformed JSON returns 400, not 500', r.status === 400, r.status)
  r = await call('GET', '/this/route/does/not/exist')
  check('GEN-02', 'Unknown route returns 404 JSON', r.status === 404 && !!r.body, r.status)
  r = await call('GET', '/health')
  check('GEN-03', 'Health check is up', r.status === 200, r.status)
  r = await call('GET', '/restaurants')
  check('GEN-04', 'No stack traces or internals in responses', !/at \w+ \(|prisma|PrismaClient/i.test((await call('POST', '/orders', { cartItems: 'x' }, C)).text), '')
  const big = { cartItems: Array.from({ length: 5000 }, () => ({ foodId: pizzaFood.FoodID, quantity: 1 })), deliveryInfo }
  r = await call('POST', '/orders', big, C)
  check('GEN-05', 'Huge payload (5,000 cart lines) does not crash the server', r.status < 500, msg(r))
  r = await fetch(API + '/restaurants', { headers: { Origin: 'https://evil.example.com' } })
  check('GEN-06', 'CORS does not allow arbitrary origins', r.headers.get('access-control-allow-origin') !== 'https://evil.example.com', r.headers.get('access-control-allow-origin'))
  r = await call('GET', '/restaurants')
  check('GEN-07', 'Server does not advertise its framework (X-Powered-By)', !r.headers.get('x-powered-by'), r.headers.get('x-powered-by'))
}

// ---------------------------------------------------------------------------
await prisma.$disconnect()
const failed = results.filter((r) => r.status === 'FAIL')
fs.writeFileSync(path.join(here, 'results.json'), JSON.stringify({ ranAt: new Date().toISOString(), total: results.length, failed: failed.length, results }, null, 2))
console.log(`\nRESULT: ${results.length - failed.length} passed, ${failed.length} failed (of ${results.length})`)
if (failed.length) {
  console.log('\nFailed:')
  for (const f of failed) console.log(`  ${f.id} ${f.title} -> ${f.detail}`)
}
