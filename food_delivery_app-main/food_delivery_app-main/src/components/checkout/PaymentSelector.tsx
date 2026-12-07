'use client'
import React from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { getServerApiBase } from '@/lib/http'
import {
  CHECKOUT_PAYMENT_METHOD,
  CHECKOUT_PAYMENT_METHOD_UI_ORDER,
  type CheckoutPaymentMethod,
} from '@/lib/orders'

interface PaymentSelectorProps {
  method: CheckoutPaymentMethod
  isModalOpen: boolean
  onOpen: () => void
  onClose: () => void
  onChange: (m: CheckoutPaymentMethod) => void
}

type ChannelOption = { method: CheckoutPaymentMethod; title: string; description: string; minOrderAmount: number }

/** Backend channel code -> checkout method used by the page */
const CODE_TO_METHOD: Record<string, CheckoutPaymentMethod> = {
  Cash: CHECKOUT_PAYMENT_METHOD.Cash,
  Stripe: CHECKOUT_PAYMENT_METHOD.Stripe,
  VNPay: CHECKOUT_PAYMENT_METHOD.VnPay,
}

const FALLBACK: ChannelOption[] = CHECKOUT_PAYMENT_METHOD_UI_ORDER.map((m) => ({
  method: m,
  title: m === CHECKOUT_PAYMENT_METHOD.Cash ? 'Cash on Delivery' : m === CHECKOUT_PAYMENT_METHOD.Card ? 'Credit/Debit Card' : m === CHECKOUT_PAYMENT_METHOD.Stripe ? 'Stripe Payment' : 'VNPAY',
  description: m === CHECKOUT_PAYMENT_METHOD.Cash ? 'Pay when the order arrives' : m === CHECKOUT_PAYMENT_METHOD.Card ? 'Use your Visa/MasterCard' : m === CHECKOUT_PAYMENT_METHOD.Stripe ? 'Secure checkout via Stripe' : 'Pay via VNPAY gateway',
  minOrderAmount: 0,
}))

/** Channels enabled by the admin (Payment Channels page) and configured on the server. */
function usePaymentChannels(): ChannelOption[] | null {
  const [options, setOptions] = React.useState<ChannelOption[] | null>(null)
  React.useEffect(() => {
    let alive = true
    fetch(`${getServerApiBase()}/payment-channels`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data: { channels: Array<{ code: string; displayName: string; description: string; minOrderAmount: number; available: boolean }> }) => {
        if (!alive) return
        const list = data.channels
          .filter((c) => c.available && CODE_TO_METHOD[c.code])
          .map((c) => ({ method: CODE_TO_METHOD[c.code], title: c.displayName, description: c.description, minOrderAmount: c.minOrderAmount }))
        setOptions(list.length ? list : FALLBACK)
      })
      // API unavailable (e.g. development without the backend): keep the built-in list
      .catch(() => alive && setOptions(FALLBACK))
    return () => { alive = false }
  }, [])
  return options
}

export function PaymentSelector({ method, onChange }: PaymentSelectorProps) {
  const options = usePaymentChannels()

  // If the selected method was switched off by the admin, fall back to the first available one
  React.useEffect(() => {
    if (options && options.length && !options.some((o) => o.method === method)) onChange(options[0].method)
  }, [options, method, onChange])

  return (
    <Card className="shadow-xl border-0 bg-white/80 backdrop-blur-sm">
      <CardHeader>
        <CardTitle>Payment Details</CardTitle>
      </CardHeader>
      <CardContent>
        {!options ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {[0, 1].map((i) => <div key={i} className="h-[74px] animate-pulse rounded-xl bg-orange-50" />)}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {options.map((o) => (
              <label
                key={o.method}
                className={`cursor-pointer p-4 rounded-xl border transition-colors flex items-start gap-3 ${
                  method === o.method ? 'border-orange-400 ring-2 ring-orange-100 bg-orange-50/50' : 'border-gray-200 hover:border-orange-300 hover:bg-orange-50/50'
                }`}
              >
                <input
                  type="radio"
                  name="payment"
                  value={o.method}
                  checked={method === o.method}
                  onChange={() => onChange(o.method)}
                  className="mt-1 text-orange-500"
                />
                <div className="flex items-start gap-3">
                  <span className="text-2xl" aria-hidden>
                    {o.method === CHECKOUT_PAYMENT_METHOD.Cash ? '💵' : o.method === CHECKOUT_PAYMENT_METHOD.VnPay ? '🏦' : '💳'}
                  </span>
                  <div>
                    <div className="font-medium">{o.title}</div>
                    <div className="text-xs text-gray-500 mt-0.5">{o.description}</div>
                    {o.minOrderAmount > 0 ? <div className="mt-0.5 text-[11px] text-orange-600">Minimum order ${o.minOrderAmount.toFixed(2)}</div> : null}
                  </div>
                </div>
              </label>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
