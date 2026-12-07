/**
 * Online payments: Stripe Checkout and VNPay.
 * Orders are created as Pending + unpaid, then confirmed (or cancelled) when the
 * provider reports the result. Confirmation is idempotent, so the browser return
 * and the server-to-server notification can both arrive safely.
 */
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  NotFoundException,
  Post,
  Query,
  Req,
  ServiceUnavailableException,
} from '@nestjs/common'
import type { Request } from 'express'
import crypto from 'crypto'
import Stripe from 'stripe'
import { PrismaService } from '../prisma.service'
import { Auth, AuthUser, CurrentUser } from '../common/auth'
import { config } from '../common/config'
import { CheckoutBody, markOrdersFailed, markOrdersPaid, placeOrders } from '../common/checkout'
import { clientIp } from '../common/audit'

// ---------------------------------------------------------------------------
// Stripe
// ---------------------------------------------------------------------------

const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null

function requireStripe(): Stripe {
  if (!stripe) throw new ServiceUnavailableException('Stripe is not configured on the server (set STRIPE_SECRET_KEY)')
  return stripe
}

const cents = (usd: number) => Math.round(usd * 100)

// ---------------------------------------------------------------------------
// VNPay (API v2.1.0)
// ---------------------------------------------------------------------------

const vnp = {
  tmnCode: process.env.VNPAY_TMN_CODE ?? '',
  secret: process.env.VNPAY_HASH_SECRET ?? '',
  url: process.env.VNPAY_URL || 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
  // Menu prices are in USD; VNPay charges in VND
  usdToVnd: Number(process.env.VNPAY_USD_TO_VND || 25000),
}

function requireVnPay() {
  if (!vnp.tmnCode || !vnp.secret) {
    throw new ServiceUnavailableException('VNPay is not configured on the server (set VNPAY_TMN_CODE and VNPAY_HASH_SECRET)')
  }
}

/** VNPay signing: keys sorted, values URL-encoded with spaces as "+", HMAC-SHA512. */
export function vnpaySign(params: Record<string, string>, secret: string): string {
  const data = Object.keys(params)
    .sort()
    .map((k) => `${k}=${encodeURIComponent(params[k]).replace(/%20/g, '+')}`)
    .join('&')
  return crypto.createHmac('sha512', secret).update(Buffer.from(data, 'utf-8')).digest('hex')
}

function vnpVerify(query: Record<string, string>): boolean {
  const { vnp_SecureHash, vnp_SecureHashType: _t, ...rest } = query
  if (!vnp_SecureHash || !vnp.secret) return false
  const expected = vnpaySign(rest, vnp.secret)
  return expected.length === vnp_SecureHash.length &&
    crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(vnp_SecureHash.toLowerCase()))
}

/** yyyyMMddHHmmss in Vietnam time (GMT+7), as VNPay requires. */
function vnDate(d: Date): string {
  const t = new Date(d.getTime() + 7 * 60 * 60 * 1000)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${t.getUTCFullYear()}${p(t.getUTCMonth() + 1)}${p(t.getUTCDate())}${p(t.getUTCHours())}${p(t.getUTCMinutes())}${p(t.getUTCSeconds())}`
}

@Controller('payments')
export class PaymentsController {
  constructor(private readonly prisma: PrismaService) {}

  private async ordersForTransaction(transactionId: string) {
    const payments = await this.prisma.payment.findMany({ where: { TransactionID: transactionId }, include: { order: true } })
    return payments
  }

  // ----------------------------- Stripe ------------------------------------

  @Post('create-checkout-session')
  @Auth('Customer')
  async createStripeSession(@CurrentUser() user: AuthUser, @Body() body: CheckoutBody) {
    const s = requireStripe()
    const provisional = `stripe-pending-${crypto.randomUUID()}`
    const placed = await placeOrders(this.prisma, user, body, 'Stripe', provisional)

    // Itemised when there is no discount; otherwise one line per order total (Stripe has no negative lines)
    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = placed.discountTotal > 0
      ? [{ quantity: 1, price_data: { currency: 'usd', unit_amount: cents(placed.total), product_data: { name: 'HanalaFood order (discount applied)' } } }]
      : [
          ...placed.lines.map((l) => ({
            quantity: l.quantity,
            price_data: { currency: 'usd', unit_amount: cents(l.unitPrice), product_data: { name: l.name } },
          })),
          { quantity: 1, price_data: { currency: 'usd', unit_amount: cents(placed.deliveryFeeTotal), product_data: { name: 'Delivery fee' } } },
        ]

    let session: Stripe.Checkout.Session
    try {
      session = await s.checkout.sessions.create({
        mode: 'payment',
        line_items: lineItems,
        customer_email: user.email,
        metadata: { orderIds: placed.orderIds.join(','), accountId: user.accountId },
        success_url: `${config.appUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${config.appUrl}/checkout/cancel?session_id={CHECKOUT_SESSION_ID}`,
        expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
      })
    } catch (e) {
      await markOrdersFailed(this.prisma, placed.orderIds, 'Payment could not be started')
      throw new BadRequestException(`Stripe error: ${(e as Error).message}`)
    }
    await this.prisma.payment.updateMany({ where: { TransactionID: provisional }, data: { TransactionID: session.id } })
    return { url: session.url, orderId: placed.orderIds[0], paymentId: session.id }
  }

  /** Called by /checkout/success: re-checks the session with Stripe before marking orders paid. */
  @Post('process-checkout-success')
  @HttpCode(200)
  @Auth('Customer')
  async processStripeSuccess(@CurrentUser() user: AuthUser, @Body() b: { sessionId?: string }) {
    const s = requireStripe()
    if (!b.sessionId) throw new BadRequestException('sessionId is required')
    const payments = await this.ordersForTransaction(b.sessionId)
    if (!payments.length) throw new NotFoundException('Payment not found')
    if (b.sessionId && payments[0].order.CustomerID) {
      const owner = await this.prisma.customer.findUnique({ where: { CustomerID: payments[0].order.CustomerID } })
      if (owner?.AccountID !== user.accountId) throw new NotFoundException('Payment not found')
    }
    const session = await s.checkout.sessions.retrieve(b.sessionId)
    const orderIds = payments.map((p) => p.OrderID)
    if (session.payment_status === 'paid') {
      await markOrdersPaid(this.prisma, orderIds, session.id)
      return { success: true, orderId: orderIds[0] }
    }
    if (session.status === 'expired') await markOrdersFailed(this.prisma, orderIds, 'Payment expired')
    throw new BadRequestException(`Payment not completed (status: ${session.payment_status})`)
  }

  @Get('stripe/session-status')
  @Auth('Customer')
  async stripeStatus(@Query('sessionId') sessionId: string) {
    const s = requireStripe()
    const payments = await this.ordersForTransaction(sessionId)
    if (!payments.length) throw new NotFoundException('Payment not found')
    const session = await s.checkout.sessions.retrieve(sessionId)
    return {
      success: true,
      orderId: payments[0].OrderID,
      orderStatus: payments[0].order.Status,
      paymentId: payments[0].PaymentID,
      paymentStatus: payments[0].PaymentStatus,
      stripePaymentStatus: session.payment_status,
    }
  }

  /** Stripe webhook (configure STRIPE_WEBHOOK_SECRET). Needs the raw request body. */
  @Post('stripe/webhook')
  @HttpCode(200)
  async stripeWebhook(@Req() req: Request & { rawBody?: Buffer }, @Headers('stripe-signature') signature: string) {
    const s = requireStripe()
    const secret = process.env.STRIPE_WEBHOOK_SECRET
    if (!secret) throw new ServiceUnavailableException('STRIPE_WEBHOOK_SECRET is not set')
    let event: Stripe.Event
    try {
      event = s.webhooks.constructEvent(req.rawBody ?? Buffer.from(''), signature, secret)
    } catch (e) {
      throw new BadRequestException(`Webhook signature verification failed: ${(e as Error).message}`)
    }
    if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.expired') {
      const session = event.data.object as Stripe.Checkout.Session
      const orderIds = (await this.ordersForTransaction(session.id)).map((p) => p.OrderID)
      if (event.type === 'checkout.session.completed' && session.payment_status === 'paid') {
        await markOrdersPaid(this.prisma, orderIds, session.id)
      } else if (event.type === 'checkout.session.expired') {
        await markOrdersFailed(this.prisma, orderIds, 'Payment expired')
      }
    }
    return { received: true }
  }

  // ----------------------------- VNPay -------------------------------------

  @Post('vnpay/create-payment-url')
  @Auth('Customer')
  async vnpayCreate(@CurrentUser() user: AuthUser, @Body() body: CheckoutBody, @Req() req: Request) {
    requireVnPay()
    const txnRef = `${Date.now()}${crypto.randomInt(100, 999)}`
    const placed = await placeOrders(this.prisma, user, body, 'VNPay', txnRef)
    const now = new Date()
    const params: Record<string, string> = {
      vnp_Version: '2.1.0',
      vnp_Command: 'pay',
      vnp_TmnCode: vnp.tmnCode,
      vnp_Amount: String(Math.round(placed.total * vnp.usdToVnd) * 100),
      vnp_CurrCode: 'VND',
      vnp_TxnRef: txnRef,
      vnp_OrderInfo: `Thanh toan don hang HanalaFood ${txnRef}`,
      vnp_OrderType: 'other',
      vnp_Locale: 'vn',
      vnp_ReturnUrl: `${config.appUrl}/checkout/vnpay-return`,
      vnp_IpAddr: clientIp(req) || '127.0.0.1',
      vnp_CreateDate: vnDate(now),
      vnp_ExpireDate: vnDate(new Date(now.getTime() + 15 * 60 * 1000)),
    }
    const qs = Object.keys(params)
      .sort()
      .map((k) => `${k}=${encodeURIComponent(params[k]).replace(/%20/g, '+')}`)
      .join('&')
    const url = `${vnp.url}?${qs}&vnp_SecureHash=${vnpaySign(params, vnp.secret)}`
    return { url, paymentId: txnRef, orderId: placed.orderIds[0] }
  }

  /** Apply a verified VNPay result to the orders of txnRef (idempotent). */
  private async applyVnPayResult(q: Record<string, string>) {
    const payments = await this.ordersForTransaction(q.vnp_TxnRef)
    if (!payments.length) return { found: false as const }
    const expected = Math.round(payments.reduce((s, p) => s + p.order.TotalAmount, 0) * vnp.usdToVnd) * 100
    if (Number(q.vnp_Amount) !== expected) return { found: true as const, amountOk: false as const }
    const orderIds = payments.map((p) => p.OrderID)
    if (q.vnp_ResponseCode === '00' && q.vnp_TransactionStatus === '00') {
      // Keep TransactionID = txnRef: it is how the IPN, the return page and /resolve find these orders
      await markOrdersPaid(this.prisma, orderIds, q.vnp_TxnRef)
    } else {
      await markOrdersFailed(this.prisma, orderIds, `VNPay payment failed (code ${q.vnp_ResponseCode})`)
    }
    return { found: true as const, amountOk: true as const }
  }

  /** Browser return (/checkout/vnpay-return forwards the query here). */
  @Get('vnpay/verify-return')
  async vnpayVerifyReturn(@Query() q: Record<string, string>) {
    requireVnPay()
    if (!vnpVerify(q)) return { valid: false, error: 'Invalid signature' }
    const r = await this.applyVnPayResult(q)
    if (!r.found) return { valid: false, error: 'Payment not found' }
    if (!r.amountOk) return { valid: false, error: 'Amount mismatch' }
    return { valid: true, txnRef: q.vnp_TxnRef, responseCode: q.vnp_ResponseCode, transactionStatus: q.vnp_TransactionStatus }
  }

  /** Server-to-server notification (IPN). Response format is defined by VNPay. */
  @Get('vnpay/ipn')
  async vnpayIpn(@Query() q: Record<string, string>) {
    if (!vnp.secret) return { RspCode: '99', Message: 'Not configured' }
    if (!vnpVerify(q)) return { RspCode: '97', Message: 'Invalid signature' }
    const r = await this.applyVnPayResult(q)
    if (!r.found) return { RspCode: '01', Message: 'Order not found' }
    if (!r.amountOk) return { RspCode: '04', Message: 'Invalid amount' }
    return { RspCode: '00', Message: 'Confirm Success' }
  }

  @Get('vnpay/resolve')
  async vnpayResolve(@Query('txnRef') txnRef: string) {
    const payments = txnRef ? await this.ordersForTransaction(txnRef) : []
    if (!payments.length) return { found: false }
    const st = payments[0].PaymentStatus
    return {
      found: true,
      status: st === 'Paid' ? 'paid' : st === 'Failed' ? 'failed' : 'created',
      orderId: payments[0].OrderID,
    }
  }
}
