# HanalaFood Backend

REST API for the HanalaFood frontend (`food_delivery_app-main`). NestJS + Prisma, SQLite for local development.

## Quick start

```bash
npm install
cp .env.example .env        # then set JWT_SECRET (see below)
npm run setup               # generate Prisma client, create the database, seed sample data
npm run build
npm start                   # http://localhost:3001/api
```

During development you can use `npm run start:dev` (rebuilds on change).
`npm run db:reset` wipes the database and reseeds it.

### JWT_SECRET

Set the **same** `JWT_SECRET` in this `.env` and in the frontend `.env`.
The frontend middleware verifies token signatures with it.

## Seeded accounts

All seeded accounts use the password `Password123!`.

| Username | Role | Notes |
|---|---|---|
| `admin` | Admin | Super Admin (full access) |
| `support1` | Admin | "Customer Support" role: tickets, returns, reviews, read-only orders and customers |
| `finance1` | Admin | "Finance" role: fees, payment channels, audit log, read-only orders and returns |
| `customer` | Customer | Has order history |
| `tranbich`, `hoangminh`, `thuha`, `quocbao` | Customer | |
| `ngoclan` | Customer | Locked (to test locked-account handling) |
| `pizzapalace`, `sweetdreams`, `morningglory`, `sandwichstation`, `spicegarden` | Enterprise | One restaurant each |
| `phosaigon` | Enterprise | Locked restaurant |

Change these passwords before using the database anywhere other than your own machine.

## Implemented endpoints (phase 1)

All endpoints are under `/api`.

- **Auth:** `POST auth/register`, `auth/login`, `auth/refresh` (httpOnly `refresh_token` cookie), `auth/logout`; `GET auth/profile`
- **Catalog:** `GET restaurants`, `restaurants/:id`, `restaurants/:id/reviews`; `GET foods`, `foods/popular`, `foods/search`; `POST foods/by-ids`; `GET categories`; `GET vouchers[?code=]`
- **Cart** (signed-in users or guests via the `guest_token` cookie): `GET/DELETE cart`, `POST cart/items`, `PATCH cart/items/:foodId`, `POST cart/from-order/:orderId`
- **Orders** (customer): `POST orders` (cash on delivery), `GET orders`, `GET orders/:id`, `DELETE orders/:id` (cancel)
- **Customer:** `POST reviews`, `favorites/*`, `GET customers/me`, `PUT customers/update-profile`
- **Admin:** `admin/profile`, `admin/dashboard/summary`, `admin/customers` (+ lock/unlock), `admin/enterprises` (CRUD, lock/unlock), `admin/orders`, `admin/vouchers` (CRUD, approve/reject), `admin/reviews` (hide/show), `categories` (create/update/delete)

## Enterprise portal (phase 2)

All enterprise endpoints are under `/api/enterprise`. Each one is scoped to the signed-in restaurant.

- **Profile and dashboard:** `GET/PUT profile` (`?include=foods,menus,vouchers`), `GET dashboard/stats`
- **Orders:** `GET orders`, `orders/recent`, `orders/:id`; `PATCH orders/:id/status`, `orders/:id/delivery-method`; `DELETE orders/:id` (cancelled orders only)
  - Status flow: Pending → Confirmed → Preparing → ReadyForPickup → OutForDelivery → Delivered
  - Pending and Confirmed orders can also be cancelled.
  - When an order is delivered, its cash payment is marked Paid. The restaurant's balance is credited with the food total minus the voucher discount, the platform commission and the payment transaction fee.
- **Menu:** `GET category`, `POST/PUT/DELETE food`, `POST food-image` (stored in `./uploads`, served at `/uploads/*`), `POST/PUT/DELETE menu`
- **Vouchers:** `POST/PUT voucher`. New and edited vouchers wait for admin approval.
- **Reviews:** `GET reviews` (with stats), `PATCH reviews/:id`, `POST reviews/request`
- **Notifications:** `GET notifications`, `PATCH notifications/:id/read`, `PATCH notifications/read-all`, `DELETE notifications/:id`
- **Returns:** `GET returns`, `PATCH returns/:id/status`. Approving a return refunds the customer from the restaurant's balance.
  - Customers create returns with `POST /api/orders/:id/returns` (up to 3 days after delivery) and check them with `GET /api/orders/:id/returns`.
- **Finance:** `POST finance/verify-password`; `GET/POST/PATCH/DELETE bank-accounts`; `GET income/summary`, `income/transactions`, `income/ledger/:id`; `POST income/withdraw`, `income/ledger/:id/cancel-withdrawal`

## Phase 3

- **Password:** `POST auth/forgot-password`, `auth/resend-reset-code`, `auth/verify-reset-code`, `auth/reset-password` (6-digit email code, valid 10 minutes, 5 attempts, one request per minute); `POST auth/change-password`
- **Google sign-in:** `POST auth/google` with the Google ID token. The token is verified with Google against `GOOGLE_CLIENT_ID`. The first sign-in creates a customer account.
- **Payments:**
  - Stripe: `POST payments/create-checkout-session`, `payments/process-checkout-success`, `GET payments/stripe/session-status`, `POST payments/stripe/webhook`
  - VNPay: `POST payments/vnpay/create-payment-url`, `GET payments/vnpay/verify-return`, `payments/vnpay/ipn`, `payments/vnpay/resolve`
  - Online orders stay unpaid until the provider confirms. Only then is the restaurant notified and the cart cleared. A failed payment cancels the order and gives the voucher back.
  - VNPay results are accepted only with a valid HMAC-SHA512 signature and the exact amount.
- **Support:** `support/tickets` (customer and enterprise); `admin/support/tickets` (list, claim, reply, status). Replies are emailed to the requester.
- **Restaurant invitations:**
  - Admin: `admin/enterprise-invitations` (invite, resend, revoke, editable email template)
  - Public activation: `enterprise/activation/*` (verify link → shop name and password → email OTP → address and hours)
- **Fees:** `admin/finance/commission-fees/*` (global and per food category) and `admin/finance/transaction-fees/*` (global and per payment channel). Rules are applied when an order is delivered.
- **Audit log:** every state-changing admin or enterprise request, and every sign-in, is recorded automatically. View it with `GET admin/audit-logs` (filters, `/options`, CSV `/export`).

## Admin tools

- **Roles and permissions (RBAC):** every admin section has a `view` and a `manage` permission; `manage` includes `view`.
  - Endpoints: `GET admin/permissions` (catalog), `admin/roles` (CRUD), `admin/staff` (create staff accounts, change role, lock/unlock), `GET admin/me/permissions`.
  - The check runs in the auth guard and is derived from the request path, so every `/api/admin/*` route is covered.
  - The "Super Admin" system role cannot be edited, and at least one active Super Admin must always remain.
- **Payment channels:** `admin/payment-channels` lets an admin enable or disable Cash, Stripe and VNPay, rename them, and set a minimum order. `GET /api/payment-channels` lists what checkout should show. A channel can only be enabled once its keys are set, and checkout rejects disabled channels on the server.
- **Bulk order status:** `POST admin/orders/bulk-status` accepts up to 200 orders; with `dryRun` it only previews. Only valid transitions are applied. Cancelling requires a reason; online payments of cancelled orders are marked Refunded and vouchers are returned.
- **Returns and refunds:** `admin/returns` lists all return requests with a summary, and an admin can approve or reject one when a restaurant has not answered. Rejecting requires a reason.

### Email in development

If `SMTP_HOST` and `SMTP_USER` are not set, emails are not sent. They are saved as HTML files in `./mail-outbox/`, so you can open the newest file to read an OTP or invitation link. Set the SMTP variables to send real emails.

### Payments in development

- **Stripe:** set `STRIPE_SECRET_KEY` to a **test** key (`sk_test_...`) and pay with card `4242 4242 4242 4242`. To receive webhooks locally, run `stripe listen --forward-to localhost:3001/api/payments/stripe/webhook` and put the printed secret in `STRIPE_WEBHOOK_SECRET`.
- **VNPay:** register a sandbox merchant at https://sandbox.vnpayment.vn/devreg/ and set `VNPAY_TMN_CODE` and `VNPAY_HASH_SECRET`. Menu prices are in USD and are converted with `VNPAY_USD_TO_VND`.

Without these keys, the payment endpoints return `503` with a message saying what to configure. Cash on delivery always works.

## Switching to MySQL

1. In `prisma/schema.prisma`, set `provider = "mysql"`.
2. Set `DATABASE_URL="mysql://user:pass@localhost:3306/hanala_food"`.
3. Run `npm run setup`.
