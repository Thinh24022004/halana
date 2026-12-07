/**
 * Shared input rules for profile data. The frontend mirrors these in src/lib/validation.ts
 * so users see the same messages before submitting; the server is the authority.
 */
import { BadRequestException } from '@nestjs/common'
import fs from 'fs'

const fail = (message: string, field: string): never => {
  throw new BadRequestException({ message, field })
}

// ---------------------------------------------------------------------------
// Email
// ---------------------------------------------------------------------------

/** Frequent typos of real top-level domains -> what the user most likely meant. */
const TLD_TYPOS: Record<string, string> = {
  con: 'com', cmo: 'com', ocm: 'com', cpm: 'com', xom: 'com', vom: 'com', comm: 'com', coom: 'com', comn: 'com', cim: 'com', cok: 'com',
  nte: 'net', nett: 'net', ogr: 'org', vnn: 'vn', nv: 'vn',
}
/** Frequent typos of popular mailbox providers. */
const DOMAIN_TYPOS: Record<string, string> = {
  'gmial.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gnail.com': 'gmail.com',
  'gmaill.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmail.om': 'gmail.com', 'gmail.vn': 'gmail.com',
  'yahooo.com': 'yahoo.com', 'yaho.com': 'yahoo.com', 'yahoo.co': 'yahoo.com',
  'hotmial.com': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'hotmail.co': 'hotmail.com',
  'outlok.com': 'outlook.com', 'outlook.co': 'outlook.com', 'iclod.com': 'icloud.com', 'icloud.co': 'icloud.com',
}

/** Returns an error message, or null when valid. */
export function emailProblem(raw: string): string | null {
  const email = raw.trim().toLowerCase()
  if (!email) return 'Email is required'
  if (email.length > 254) return 'Email must be at most 254 characters'
  const at = email.lastIndexOf('@')
  if (at < 1 || email.indexOf('@') !== at) return 'Email must contain exactly one "@", e.g. name@gmail.com'
  const local = email.slice(0, at)
  const domain = email.slice(at + 1)
  if (local.length > 64) return 'The part before "@" must be at most 64 characters'
  if (!/^[a-z0-9._%+-]+$/.test(local)) return 'The part before "@" may only contain letters, digits and . _ % + -'
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return 'The part before "@" cannot start/end with "." or contain ".."'
  const labels = domain.split('.')
  if (labels.length < 2) return 'Email domain must have an ending such as .com or .vn'
  if (labels.some((l) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l))) return 'Email domain is not valid'
  const tld = labels[labels.length - 1]
  if (!/^[a-z]{2,24}$/.test(tld)) return 'Email must end with a valid domain ending such as .com or .vn'
  if (DOMAIN_TYPOS[domain]) return `Did you mean ${local}@${DOMAIN_TYPOS[domain]}?`
  if (TLD_TYPOS[tld]) return `".${tld}" is not a valid ending. Did you mean ".${TLD_TYPOS[tld]}"?`
  return null
}

export function assertEmail(raw: unknown, field = 'email'): string {
  const value = typeof raw === 'string' ? raw : ''
  const problem = emailProblem(value)
  if (problem) fail(problem, field)
  return value.trim().toLowerCase()
}

// ---------------------------------------------------------------------------
// Username & password (one rule set for sign-up, reset, change, staff, invitations)
// ---------------------------------------------------------------------------

export function usernameProblem(raw: string): string | null {
  const v = raw.trim()
  if (v.length < 3) return 'Username must be at least 3 characters'
  if (v.length > 30) return 'Username must be at most 30 characters'
  if (!/^[A-Za-z0-9_.]+$/.test(v)) return 'Username may only contain letters, digits, _ and .'
  return null
}

export function passwordProblem(pw: unknown): string | null {
  if (typeof pw !== 'string' || pw.length < 8) return 'Password must be at least 8 characters'
  if (pw.length > 128) return 'Password must be at most 128 characters'
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Password must contain both letters and numbers'
  return null
}

export function assertPassword(pw: unknown, field = 'password'): string {
  const problem = passwordProblem(pw)
  if (problem) fail(problem, field)
  return pw as string
}

// ---------------------------------------------------------------------------
// Phone (Vietnam)
// ---------------------------------------------------------------------------

/** Normalises +84 / 84 prefixes to 0 and strips separators. */
export function normalizePhone(raw: string): string {
  const compact = raw.replace(/[\s.\-()]/g, '')
  if (compact.startsWith('+84')) return `0${compact.slice(3)}`
  if (/^84\d{9,10}$/.test(compact)) return `0${compact.slice(2)}`
  return compact
}

export function phoneProblem(raw: string): string | null {
  const value = raw.trim()
  if (!value) return 'Phone number is required'
  if (!/^[+\d\s.\-()]+$/.test(value)) return 'Phone number may only contain digits, spaces and + - . ( )'
  const p = normalizePhone(value)
  if (!/^\d+$/.test(p)) return 'Only one "+" is allowed, at the start (+84)'
  if (/^0[35789]/.test(p)) return p.length === 10 ? null : 'Mobile numbers have 10 digits, e.g. 0901 234 567'
  if (/^02/.test(p)) return p.length === 11 ? null : 'Landline numbers have 11 digits, e.g. 028 3823 4567'
  return 'Enter a Vietnamese phone number starting with 03, 05, 07, 08, 09 (mobile) or 02 (landline)'
}

export function assertPhone(raw: unknown, field = 'phone'): string {
  const value = typeof raw === 'string' ? raw : ''
  const problem = phoneProblem(value)
  if (problem) fail(problem, field)
  return normalizePhone(value)
}

// ---------------------------------------------------------------------------
// Names, addresses, free text
// ---------------------------------------------------------------------------

export function fullNameProblem(raw: string): string | null {
  const v = raw.trim()
  if (!v) return 'Full name is required'
  if (v.length < 2) return 'Full name must be at least 2 characters'
  if (v.length > 50) return 'Full name must be at most 50 characters'
  if (/\d/.test(v)) return 'Full name cannot contain numbers'
  if (!/^[\p{L}\p{M}\s'.-]+$/u.test(v)) return 'Full name can only contain letters, spaces and \' . -'
  if (/\s{2,}/.test(v)) return 'Full name cannot contain double spaces'
  return null
}

export function addressProblem(raw: string): string | null {
  const v = raw.trim()
  if (!v) return 'Address is required'
  if (v.length < 5) return 'Address must be at least 5 characters'
  if (v.length > 200) return 'Address must be at most 200 characters'
  if (!/\p{L}/u.test(v)) return 'Address must contain a street or area name'
  if (/[<>{}]/.test(v)) return 'Address cannot contain < > { }'
  return null
}

export function shopNameProblem(raw: string): string | null {
  const v = raw.trim()
  if (!v) return 'Shop name is required'
  if (v.length < 2) return 'Shop name must be at least 2 characters'
  if (v.length > 80) return 'Shop name must be at most 80 characters'
  if (!/\p{L}/u.test(v)) return 'Shop name must contain letters'
  if (/[<>{}]/.test(v)) return 'Shop name cannot contain < > { }'
  return null
}

export function hoursProblem(open: string, close: string): string | null {
  const hh = /^([01]\d|2[0-3]):[0-5]\d$/
  if (!hh.test(open)) return 'Opening time must be HH:MM (00:00-23:59)'
  if (!hh.test(close)) return 'Closing time must be HH:MM (00:00-23:59)'
  if (open === close) return 'Opening and closing times must be different'
  return null
}

export function check(problem: string | null, field: string) {
  if (problem) fail(problem, field)
}

// ---------------------------------------------------------------------------
// Images: verify the real file content, not just the extension/MIME type
// ---------------------------------------------------------------------------

export type ImageKind = 'jpeg' | 'png' | 'webp' | 'gif'

export function sniffImage(buf: Buffer): ImageKind | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg'
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png'
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp'
  if (buf.length >= 6 && /^GIF8[79]a$/.test(buf.toString('ascii', 0, 6))) return 'gif'
  return null
}

/**
 * Checks an uploaded file on disk; deletes it and throws when it is not an allowed image.
 */
export function assertUploadedImage(
  file: Express.Multer.File,
  opts: { allowed: ImageKind[]; maxBytes: number; label: string },
) {
  const reject = (message: string) => {
    fs.rmSync(file.path, { force: true })
    fail(message, 'file')
  }
  if (file.size > opts.maxBytes) reject(`${opts.label} must be at most ${Math.round(opts.maxBytes / 1024 / 1024)} MB`)
  const head = Buffer.alloc(16)
  const fd = fs.openSync(file.path, 'r')
  try {
    fs.readSync(fd, head, 0, 16, 0)
  } finally {
    fs.closeSync(fd)
  }
  const kind = sniffImage(head)
  if (!kind || !opts.allowed.includes(kind)) {
    reject(`${opts.label} must be a ${opts.allowed.map((k) => k.toUpperCase()).join(', ')} image`)
  }
}
