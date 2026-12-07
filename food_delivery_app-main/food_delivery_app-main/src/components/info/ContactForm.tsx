'use client'

import React from 'react'
import Link from 'next/link'
import { Send, CheckCircle2, Loader2, User, Mail, MessageSquare, Tag } from 'lucide-react'
import { emailProblem, validateFullName } from '@/lib/validation'
import { isAuthenticated } from '@/lib/auth-helpers'
import { createUserSupportTicket } from '@/services/user-support.service'

const TOPICS = ['General question', 'Order problem', 'Payment & refund', 'Become a partner', 'Feedback'] as const
const SUPPORT_EMAIL = 'support@hanala.food'

type Errors = Partial<Record<'name' | 'email' | 'message', string>>
type Sent = { kind: 'ticket' } | { kind: 'email' }

/**
 * Signed-in customers / restaurants: the message becomes a real support ticket (visible in Profile → Support).
 * Guests (or roles that cannot open tickets): opens their mail app with the message pre-filled.
 */
export default function ContactForm() {
  const [name, setName] = React.useState('')
  const [email, setEmail] = React.useState('')
  const [topic, setTopic] = React.useState<string>(TOPICS[0])
  const [message, setMessage] = React.useState('')
  const [errors, setErrors] = React.useState<Errors>({})
  const [submitting, setSubmitting] = React.useState(false)
  const [sent, setSent] = React.useState<Sent | null>(null)
  const [serverError, setServerError] = React.useState<string | null>(null)

  const validate = (): Errors => {
    const e: Errors = {}
    const n = validateFullName(name)
    if (!n.isValid) e.name = n.errors[0]
    const em = emailProblem(email)
    if (em) e.email = em
    const m = message.trim()
    if (m.length < 10) e.message = 'Please write at least 10 characters'
    else if (m.length > 2000) e.message = 'Please keep your message under 2000 characters'
    return e
  }

  const openMail = () => {
    const subject = `[${topic}] Message from ${name.trim()}`
    const body = `${message.trim()}\n\n— ${name.trim()} <${email.trim()}>`
    window.location.href = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
    setSent({ kind: 'email' })
  }

  const onSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault()
    setServerError(null)
    const e = validate()
    setErrors(e)
    if (Object.keys(e).length) return

    if (!isAuthenticated()) {
      openMail()
      return
    }
    setSubmitting(true)
    try {
      await createUserSupportTicket({
        subject: `${topic} — ${name.trim()}`.slice(0, 200),
        description: `${message.trim()}\n\nReply to: ${email.trim()}`,
        category: topic,
      })
      setSent({ kind: 'ticket' })
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      // Staff/admin accounts cannot open customer tickets — fall back to email.
      if (/forbidden|permission|403/i.test(msg)) openMail()
      else setServerError(msg || 'Could not send your message. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  if (sent) {
    return (
      <div className="flex flex-col items-center py-10 text-center">
        <span className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-green-50 text-green-600 ring-8 ring-green-50/50">
          <CheckCircle2 className="h-8 w-8" />
        </span>
        <h3 className="text-2xl font-bold text-gray-900">{sent.kind === 'ticket' ? 'Message sent!' : 'Almost there!'}</h3>
        <p className="mt-2 max-w-sm text-gray-600">
          {sent.kind === 'ticket'
            ? 'We created a support ticket for you. Our team usually replies within one business day.'
            : `Your email app should open with the message ready — just press send. If it didn't, write to ${SUPPORT_EMAIL}.`}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {sent.kind === 'ticket' ? (
            <Link href="/profile/support" className="rounded-full bg-orange-500 px-5 py-2.5 text-sm font-bold text-white hover:bg-orange-600">
              View my tickets
            </Link>
          ) : null}
          <button
            type="button"
            onClick={() => { setSent(null); setMessage('') }}
            className="rounded-full border border-gray-200 px-5 py-2.5 text-sm font-bold text-gray-700 hover:border-orange-300"
          >
            Send another message
          </button>
        </div>
      </div>
    )
  }

  const field = (err?: string) =>
    `w-full rounded-xl border bg-white py-3 pl-11 pr-4 text-sm outline-none transition focus:ring-4 ${err ? 'border-red-300 focus:border-red-400 focus:ring-red-100' : 'border-gray-200 focus:border-orange-400 focus:ring-orange-100'}`
  const iconCls = 'pointer-events-none absolute left-4 top-3.5 h-4 w-4 text-orange-500'
  const errText = (id: string, msg?: string) => (msg ? <p id={id} className="mt-1.5 text-xs font-medium text-red-600">{msg}</p> : null)

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="c-name" className="mb-1.5 block text-sm font-semibold text-gray-800">Your name</label>
          <div className="relative">
            <User className={iconCls} aria-hidden />
            <input id="c-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={50} autoComplete="name" placeholder="Nguyen Van A" aria-invalid={!!errors.name} aria-describedby={errors.name ? 'c-name-err' : undefined} className={field(errors.name)} />
          </div>
          {errText('c-name-err', errors.name)}
        </div>
        <div>
          <label htmlFor="c-email" className="mb-1.5 block text-sm font-semibold text-gray-800">Email</label>
          <div className="relative">
            <Mail className={iconCls} aria-hidden />
            <input id="c-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={100} autoComplete="email" placeholder="you@example.com" aria-invalid={!!errors.email} aria-describedby={errors.email ? 'c-email-err' : undefined} className={field(errors.email)} />
          </div>
          {errText('c-email-err', errors.email)}
        </div>
      </div>

      <div>
        <span className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-gray-800"><Tag className="h-4 w-4 text-orange-500" /> Topic</span>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Topic">
          {TOPICS.map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={topic === t}
              onClick={() => setTopic(t)}
              className={`rounded-full border px-4 py-2 text-sm font-semibold transition ${topic === t ? 'border-orange-500 bg-orange-500 text-white shadow-md shadow-orange-200' : 'border-gray-200 bg-white text-gray-700 hover:border-orange-300'}`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label htmlFor="c-msg" className="mb-1.5 block text-sm font-semibold text-gray-800">Message</label>
        <div className="relative">
          <MessageSquare className={iconCls} aria-hidden />
          <textarea id="c-msg" rows={6} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} placeholder="Tell us how we can help…" aria-invalid={!!errors.message} aria-describedby={errors.message ? 'c-msg-err' : undefined} className={`${field(errors.message)} resize-y`} />
        </div>
        <div className="mt-1.5 flex justify-between">
          {errText('c-msg-err', errors.message) ?? <span />}
          <span className="text-xs text-gray-400">{message.length}/2000</span>
        </div>
      </div>

      {serverError ? <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{serverError}</p> : null}

      <button
        type="submit"
        disabled={submitting}
        className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-orange-500 hf-grad-btn px-6 py-3.5 text-sm font-bold text-white shadow-lg shadow-orange-200 transition hover:brightness-105 disabled:opacity-60 sm:w-auto"
      >
        {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        Send message
      </button>
    </form>
  )
}
