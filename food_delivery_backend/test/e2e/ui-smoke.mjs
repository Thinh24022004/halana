/**
 * UI smoke test: opens every page of the web app in headless Edge (as the right role) and reports
 * pages that crash, show an error screen, render blank, or log JavaScript errors to the console.
 *
 *   npm run db:seed            (backend :3001 and frontend :3002 running)
 *   node test/e2e/ui-smoke.mjs
 */
import fs from 'fs'
import path from 'path'
import os from 'os'
import { spawnSync } from 'child_process'
import { fileURLToPath } from 'url'
import { createRequire } from 'module'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const require = createRequire(path.join(root, 'package.json'))
const { PrismaClient } = require('@prisma/client')
const prisma = new PrismaClient({ datasources: { db: { url: `file:${path.join(root, 'prisma', 'dev.db')}` } } })

const WEB = process.env.WEB_URL || 'http://localhost:3002'
const FRONT_PUBLIC = process.env.FRONT_PUBLIC || 'e:/DATN/food_delivery_app-main/food_delivery_app-main/public'
const EDGE = process.env.EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const HELPER = path.join(FRONT_PUBLIC, '__ui-smoke-login.html')

// --- ids for dynamic routes -------------------------------------------------
const acc = async (u) => prisma.account.findUnique({ where: { Username: u }, include: { customer: true, enterprise: true } })
const customer = await acc('customer')
const pizza = await acc('pizzapalace')
const rest = await prisma.enterprise.findFirst({ where: { account: { Status: 'Active' } } })
const custOrder = await prisma.order.findFirst({ where: { CustomerID: customer.customer.CustomerID } })
const pizzaOrder = await prisma.order.findFirst({ where: { EnterpriseID: pizza.enterprise.EnterpriseID } })
const cancelledPizza = await prisma.order.findFirst({ where: { EnterpriseID: pizza.enterprise.EnterpriseID, Status: 'Cancelled' } })
const voucher = await prisma.voucher.findFirst()
const ticket = await prisma.supportTicket.findFirst()
const custTicket = await prisma.supportTicket.findFirst({ where: { AccountID: customer.AccountID } })
const pizzaTicket = await prisma.supportTicket.findFirst({ where: { AccountID: pizza.AccountID } })
const invitation = await prisma.enterpriseInvitation.findFirst()
const commission = await prisma.commissionFeeRule?.findFirst?.().catch(() => null)
const txFee = await prisma.transactionFeeRule?.findFirst?.().catch(() => null)
const ledger = await prisma.ledgerEntry.findFirst({ where: { EnterpriseID: pizza.enterprise.EnterpriseID } })
const ret = await prisma.returnRequest.findFirst({ where: { order: { EnterpriseID: pizza.enterprise.EnterpriseID } } })
await prisma.$disconnect()

const pages = [
  // public
  ...['/', '/restaurants', `/restaurants/${rest.EnterpriseID}`, '/search?q=pizza', '/about', '/contact', '/privacy', '/terms', '/accessibility', '/signin', '/signup', '/forgot-password'].map((p) => ['guest', p]),
  // customer
  ...['/orders', custOrder && `/orders/${custOrder.OrderID}`, '/profile', '/profile/support', custTicket && `/profile/support/${custTicket.TicketID}`, '/favorites', '/settings', '/checkout', '/checkout/offers'].filter(Boolean).map((p) => ['customer', p]),
  // restaurant
  ...[
    '/enterprise/dashboard', '/enterprise/orders', pizzaOrder && `/enterprise/orders/${pizzaOrder.OrderID}`, '/enterprise/orders/order-cancellation',
    cancelledPizza && `/enterprise/orders/order-cancellation/${cancelledPizza.OrderID}`, '/enterprise/orders/returns-refunds', ret && `/enterprise/orders/returns-refunds/${ret.OrderID}`,
    '/enterprise/product', '/enterprise/add-product', '/enterprise/menu', '/enterprise/discount', '/enterprise/reviews', '/enterprise/income',
    ledger && `/enterprise/income/ledger/${ledger.EntryID}`, '/enterprise/bank-accounts', '/enterprise/analytics', '/enterprise/profile', '/enterprise/shop-settings',
    '/enterprise/support', pizzaTicket && `/enterprise/support/${pizzaTicket.TicketID}`,
  ].filter(Boolean).map((p) => ['pizzapalace', p]),
  // admin
  ...[
    '/admin/dashboard', '/admin/customers', '/admin/enterprises', '/admin/enterprises/list', `/admin/enterprises/${pizza.enterprise.EnterpriseID}`, `/admin/enterprises/${pizza.enterprise.EnterpriseID}/edit`,
    '/admin/enterprises/invitations', invitation && `/admin/enterprises/invitations/${invitation.InvitationID}`, '/admin/enterprises/invitations/send', '/admin/enterprises/template',
    '/admin/orders', pizzaOrder && `/admin/orders/${pizzaOrder.OrderID}`, '/admin/orders/bulk-update-tools', '/admin/orders/returns-refunds',
    '/admin/vouchers', '/admin/vouchers/new', voucher && `/admin/vouchers/${voucher.VoucherID}`, voucher && `/admin/vouchers/${voucher.VoucherID}/edit`,
    '/admin/discount', voucher && `/admin/discount/${voucher.VoucherID}`, '/admin/reviews', '/admin/categories', '/admin/support', ticket && `/admin/support/${ticket.TicketID}`,
    '/admin/finance/commission-fees', '/admin/finance/commission-fees/new', commission && `/admin/finance/commission-fees/${commission.RuleID ?? commission.id}/edit`,
    '/admin/finance/transaction-fees', '/admin/finance/transaction-fees/new', txFee && `/admin/finance/transaction-fees/${txFee.RuleID ?? txFee.id}/edit`,
    '/admin/finance/payment-channels', '/admin/access/roles', '/admin/access/permissions', '/admin/platform/audit-logs', '/admin/profile', '/admin/registry', '/admin/customer', '/admin/enterprise',
  ].filter(Boolean).map((p) => ['admin', p]),
  // access control: wrong role must be sent away
  ['customer', '/admin/dashboard'],
  ['customer', '/enterprise/dashboard'],
  ['guest', '/orders'],
]

fs.writeFileSync(
  HELPER,
  `<!doctype html><meta charset="utf-8"><script>
(async()=>{const q=new URLSearchParams(location.search);const u=q.get('u');
localStorage.clear();
if(u&&u!=='guest'){const r=await fetch('http://localhost:3001/api/auth/login',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:u,password:'Password123!'})});const j=await r.json();localStorage.setItem('access_token',j.accessToken)}
location.replace(q.get('to'))})()</script>`,
)

const ERROR_MARKERS = [/Application error/i, /Unhandled Runtime Error/i, /Something went wrong/i, /This page could not be found/i, /Internal Server Error/i, /Failed to fetch/i, /Cannot read propert/i, /is not a function/i, /undefined is not/i]
const IGNORE_CONSOLE = [/favicon/i, /Download the React DevTools/i, /\[HMR\]/, /\[Fast Refresh\]/, /preload/i, /DevTools/, /net::ERR_ABORTED.*_next/i, /Google/i, /gsi/i, /third-party cookie/i]
const results = []
// Temp Edge profiles live next to the project (not on C:), and are deleted after each page
const tmpBase = process.env.UI_SMOKE_TMP || path.join(root, '.ui-smoke-tmp')
fs.mkdirSync(tmpBase, { recursive: true })
const tmp = fs.mkdtempSync(path.join(tmpBase, 'run-'))

// Optional slice: node ui-smoke.mjs <from> <to>  (run the 80 pages in smaller batches)
const from = Number(process.argv[2] ?? 0)
const to = Number(process.argv[3] ?? pages.length)

async function webAlive() {
  for (let i = 0; i < 20; i++) {
    try {
      const r = await fetch(WEB + '/favicon.ico', { signal: AbortSignal.timeout(5000) })
      if (r.ok) return true
    } catch {
      /* retry */
    }
    await new Promise((res) => setTimeout(res, 3000))
  }
  return false
}

try {
  for (const [role, p] of pages.slice(from, to)) {
    if (!(await webAlive())) {
      console.log(`ABORT: the frontend (${WEB}) stopped responding before ${p}. Results after this point would be invalid.`)
      break
    }
    const url = `${WEB}/__ui-smoke-login.html?u=${role}&to=${encodeURIComponent(p)}`
    const profile = path.join(tmp, `p${results.length}`)
    // Edge only writes --dump-dom output when its stdout is redirected by the launcher, so go through PowerShell
    const domFile = path.join(tmp, `dom${results.length}.html`)
    const errFile = path.join(tmp, `err${results.length}.txt`)
    const q = (s) => `'${String(s).replace(/'/g, "''")}'`
    const args = ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-first-run', `--user-data-dir=${profile}`, '--virtual-time-budget=20000', '--enable-logging=stderr', '--log-level=0', '--dump-dom', `"${url}"`]
    const ps = `Start-Process -FilePath ${q(EDGE)} -ArgumentList ${args.map(q).join(',')} -Wait -RedirectStandardOutput ${q(domFile)} -RedirectStandardError ${q(errFile)}`
    spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 120000 })
    const run = {
      stdout: fs.existsSync(domFile) ? fs.readFileSync(domFile, 'utf8') : '',
      stderr: fs.existsSync(errFile) ? fs.readFileSync(errFile, 'utf8') : '',
    }
    try {
      fs.rmSync(profile, { recursive: true, force: true })
    } catch {
      /* Edge may still hold a lock briefly */
    }
    const dom = run.stdout || ''
    const text = dom.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
    const consoleErrors = (run.stderr || '')
      .split('\n')
      .filter((l) => /CONSOLE/.test(l) && /(error|uncaught|exception|failed)/i.test(l) && !IGNORE_CONSOLE.some((re) => re.test(l)))
      .map((l) => l.replace(/^.*?CONSOLE\(\d+\)\]\s*/, '').slice(0, 220))
    const markers = ERROR_MARKERS.filter((re) => re.test(text)).map(String)
    const finalUrl = /<link rel="canonical"/.test(dom) ? '' : ''
    void finalUrl
    const blank = text.trim().length < 80
    const issues = [...markers.map((m) => `page shows ${m}`), ...(blank ? ['blank page'] : []), ...[...new Set(consoleErrors)].map((c) => `console: ${c}`)]
    results.push({ role, path: p, ok: issues.length === 0, issues, textLength: text.length })
    console.log(`${issues.length ? 'FAIL' : 'PASS'} [${role}] ${p}${issues.length ? '\n      - ' + issues.slice(0, 4).join('\n      - ') : ''}`)
  }
} finally {
  fs.rmSync(HELPER, { force: true })
  try {
    fs.rmSync(tmp, { recursive: true, force: true })
  } catch {
    /* leftover temp profiles are harmless */
  }
}

const out = path.join(here, 'ui-results.json')
const prev = fs.existsSync(out) && from > 0 ? JSON.parse(fs.readFileSync(out, 'utf8')).results : []
fs.writeFileSync(out, JSON.stringify({ ranAt: new Date().toISOString(), results: [...prev, ...results] }, null, 2))
const bad = results.filter((r) => !r.ok)
console.log(`\nUI RESULT: ${results.length - bad.length}/${results.length} pages clean`)
