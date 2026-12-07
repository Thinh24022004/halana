/**
 * Email delivery.
 * - SMTP_HOST + SMTP_USER set -> sent through SMTP (nodemailer)
 * - otherwise (development)   -> written to ./mail-outbox/*.html and logged, so OTP flows
 *   can be tested without a mail server
 */
import nodemailer from 'nodemailer'
import fs from 'fs'
import path from 'path'

const OUTBOX = path.resolve(process.cwd(), 'mail-outbox')
const smtpConfigured = !!(process.env.SMTP_HOST && process.env.SMTP_USER)
const from = process.env.SMTP_FROM || `${process.env.APP_NAME || 'HanalaFood'} <${process.env.SMTP_USER || 'no-reply@hanala.food'}>`

const transporter = smtpConfigured
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    })
  : null

export interface Mail {
  to: string
  subject: string
  html: string
  text?: string
}

export async function sendMail(mail: Mail): Promise<{ delivered: 'smtp' | 'outbox' }> {
  if (transporter) {
    await transporter.sendMail({ from, ...mail })
    return { delivered: 'smtp' }
  }
  fs.mkdirSync(OUTBOX, { recursive: true })
  const safeTo = mail.to.replace(/[^a-z0-9@._-]/gi, '_')
  const file = path.join(OUTBOX, `${new Date().toISOString().replace(/[:.]/g, '-')}_${safeTo}.html`)
  fs.writeFileSync(file, `<!-- To: ${mail.to}\n     Subject: ${mail.subject} -->\n${mail.html}`)
  console.log(`[mail] SMTP not configured; email to ${mail.to} ("${mail.subject}") saved to ${file}`)
  return { delivered: 'outbox' }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** Simple branded layout for transactional emails. */
export function layout(title: string, bodyHtml: string): string {
  return `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:24px;border:1px solid #fde4cf;border-radius:16px">
  <h2 style="color:#f97316;margin:0 0 4px">Hanala Food</h2>
  <h3 style="margin:0 0 16px;color:#111">${esc(title)}</h3>
  ${bodyHtml}
  <p style="color:#888;font-size:12px;margin-top:24px">If you didn't request this, you can ignore this email.</p>
</div>`
}

export function otpEmail(title: string, code: string, minutes: number): string {
  return layout(
    title,
    `<p>Your verification code is:</p>
     <p style="font-size:32px;letter-spacing:8px;font-weight:bold;color:#f97316;margin:8px 0">${esc(code)}</p>
     <p>The code expires in ${minutes} minutes.</p>`,
  )
}

export { esc as escapeHtml }
