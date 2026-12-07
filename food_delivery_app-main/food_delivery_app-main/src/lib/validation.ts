/**
 * Reusable validation utilities for forms and data validation
 * Can be used across the entire application
 */

export interface ValidationResult {
    isValid: boolean
    errors: string[]
}

export interface ValidationRule {
    field: string
    value: string
    rules: {
        required?: boolean
        minLength?: number
        maxLength?: number
        pattern?: RegExp
        custom?: (value: string) => string | null
    }
}

// ---------------------------------------------------------------------------
// Profile rules. Keep in sync with the backend: food_delivery_backend/src/common/validation.ts
// ---------------------------------------------------------------------------

const result = (problem: string | null): ValidationResult => ({ isValid: !problem, errors: problem ? [problem] : [] })

/** Frequent typos of real domain endings -> what the user most likely meant. */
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

/**
 * Email: one "@", valid domain with an ending of letters (.com, .vn, .com.vn…),
 * common typos such as ".con" or "gmial.com" are caught with a suggestion.
 */
export function validateEmail(email: string): ValidationResult {
    return result(emailProblem(email))
}

/** Normalises +84 / 84 prefixes to 0 and strips separators. */
export function normalizePhone(raw: string): string {
    const compact = raw.replace(/[\s.\-()]/g, '')
    if (compact.startsWith('+84')) return `0${compact.slice(3)}`
    if (/^84\d{9,10}$/.test(compact)) return `0${compact.slice(2)}`
    return compact
}

/**
 * Vietnamese phone: mobile 10 digits (03/05/07/08/09…), landline 11 digits (02…).
 * "+84", spaces, dots, dashes and brackets are accepted.
 */
export function validatePhone(phone: string): ValidationResult {
    const value = phone.trim()
    if (!value) return result('Phone number is required')
    if (!/^[+\d\s.\-()]+$/.test(value)) return result('Phone number may only contain digits, spaces and + - . ( )')
    const p = normalizePhone(value)
    if (!/^\d+$/.test(p)) return result('Only one "+" is allowed, at the start (+84)')
    if (/^0[35789]/.test(p)) return result(p.length === 10 ? null : 'Mobile numbers have 10 digits, e.g. 0901 234 567')
    if (/^02/.test(p)) return result(p.length === 11 ? null : 'Landline numbers have 11 digits, e.g. 028 3823 4567')
    return result('Enter a Vietnamese phone number starting with 03, 05, 07, 08, 09 (mobile) or 02 (landline)')
}

/** Full name: 2-50 characters, letters incl. Vietnamese accents, spaces and ' . - ; no digits. */
export function validateFullName(fullName: string): ValidationResult {
    const v = fullName.trim()
    if (!v) return result('Full name is required')
    if (v.length < 2) return result('Full name must be at least 2 characters')
    if (v.length > 50) return result('Full name must be at most 50 characters')
    if (/\d/.test(v)) return result('Full name cannot contain numbers')
    if (!/^[\p{L}\p{M}\s'.-]+$/u.test(v)) return result("Full name can only contain letters, spaces and ' . -")
    if (/\s{2,}/.test(v)) return result('Full name cannot contain double spaces')
    return result(null)
}

/** Address: 5-200 characters and must contain a street or area name. */
export function validateAddress(address: string): ValidationResult {
    const v = address.trim()
    if (!v) return result('Address is required')
    if (v.length < 5) return result('Address must be at least 5 characters')
    if (v.length > 200) return result('Address must be at most 200 characters')
    if (!/\p{L}/u.test(v)) return result('Address must contain a street or area name')
    if (/[<>{}]/.test(v)) return result('Address cannot contain < > { }')
    return result(null)
}

/** Shop name: 2-80 characters with letters. */
export function validateShopName(name: string): ValidationResult {
    const v = name.trim()
    if (!v) return result('Shop name is required')
    if (v.length < 2) return result('Shop name must be at least 2 characters')
    if (v.length > 80) return result('Shop name must be at most 80 characters')
    if (!/\p{L}/u.test(v)) return result('Shop name must contain letters')
    if (/[<>{}]/.test(v)) return result('Shop name cannot contain < > { }')
    return result(null)
}

/** Opening hours: HH:MM, and opening differs from closing (overnight shops are allowed). */
export function validateOpeningHours(open: string, close: string): ValidationResult {
    const hh = /^([01]\d|2[0-3]):[0-5]\d$/
    if (!hh.test(open)) return result('Opening time must be HH:MM (00:00-23:59)')
    if (!hh.test(close)) return result('Closing time must be HH:MM (00:00-23:59)')
    if (open === close) return result('Opening and closing times must be different')
    return result(null)
}

export const IMAGE_RULES = {
    avatar: { types: ['image/jpeg', 'image/png', 'image/webp'], maxBytes: 2 * 1024 * 1024, minSide: 100, maxSide: 5000, label: 'Avatar' },
    dish: { types: ['image/jpeg', 'image/png', 'image/webp'], maxBytes: 5 * 1024 * 1024, minSide: 200, maxSide: 6000, label: 'Dish photo' },
} as const

/**
 * Image file: JPG / PNG / WEBP only, size limit, and minimum/maximum pixel size.
 * The server re-checks the real file content.
 */
export async function validateImageFile(file: File, kind: keyof typeof IMAGE_RULES = 'avatar'): Promise<ValidationResult> {
    const rule = IMAGE_RULES[kind]
    const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
    if (!(rule.types as readonly string[]).includes(file.type) || !['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
        return result(`${rule.label} must be a JPG, PNG or WEBP image (selected: ${ext ? `.${ext}` : file.type || 'unknown'})`)
    }
    if (file.size > rule.maxBytes) {
        return result(`${rule.label} must be at most ${rule.maxBytes / 1024 / 1024} MB (selected: ${(file.size / 1024 / 1024).toFixed(1)} MB)`)
    }
    try {
        const bitmap = await createImageBitmap(file)
        const { width, height } = bitmap
        bitmap.close()
        if (Math.min(width, height) < rule.minSide) return result(`${rule.label} must be at least ${rule.minSide}×${rule.minSide} px (selected: ${width}×${height})`)
        if (Math.max(width, height) > rule.maxSide) return result(`${rule.label} must be at most ${rule.maxSide} px on each side (selected: ${width}×${height})`)
    } catch {
        return result(`This file is not a readable image`)
    }
    return result(null)
}

/**
 * Password validation - minimum 6 characters with at least 1 special character, 1 number, 1 letter
 */
export function validatePassword(password: string): ValidationResult {
    const errors: string[] = []

    if (!password.trim()) {
        errors.push('Password is required')
        return { isValid: false, errors }
    }

    if (password.length < 6) {
        errors.push('Password must be at least 6 characters')
    }

    // Check for at least 1 letter
    if (!/[a-zA-Z]/.test(password)) {
        errors.push('Password must contain at least 1 letter')
    }

    // Check for at least 1 number
    if (!/\d/.test(password)) {
        errors.push('Password must contain at least 1 number')
    }

    // Check for at least 1 special character
    if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
        errors.push('Password must contain at least 1 special character')
    }

    return {
        isValid: errors.length === 0,
        errors
    }
}

/**
 * Username validation - alphanumeric and underscore only, 3-20 characters
 */
export function validateUsername(username: string): ValidationResult {
    const errors: string[] = []

    if (!username.trim()) {
        errors.push('Username is required')
        return { isValid: false, errors }
    }

    if (username.length < 3) {
        errors.push('Username must be at least 3 characters')
    }

    if (username.length > 20) {
        errors.push('Username must be less than 20 characters')
    }

    // Only alphanumeric and underscore
    if (!/^[a-zA-Z0-9_]+$/.test(username)) {
        errors.push('Username can only contain letters, numbers, and underscores')
    }

    return {
        isValid: errors.length === 0,
        errors
    }
}

/**
 * Generic field validation with custom rules
 */
export function validateField(field: string, value: string, rules: {
    required?: boolean
    minLength?: number
    maxLength?: number
    pattern?: RegExp
    custom?: (value: string) => string | null
}): ValidationResult {
    const errors: string[] = []

    // Required validation
    if (rules.required && !value.trim()) {
        errors.push(`${field} is required`)
        return { isValid: false, errors }
    }

    // Skip other validations if value is empty and not required
    if (!value.trim() && !rules.required) {
        return { isValid: true, errors: [] }
    }

    // Min length validation
    if (rules.minLength && value.length < rules.minLength) {
        errors.push(`${field} must be at least ${rules.minLength} characters`)
    }

    // Max length validation
    if (rules.maxLength && value.length > rules.maxLength) {
        errors.push(`${field} must be less than ${rules.maxLength} characters`)
    }

    // Pattern validation
    if (rules.pattern && !rules.pattern.test(value)) {
        errors.push(`${field} format is invalid`)
    }

    // Custom validation
    if (rules.custom) {
        const customError = rules.custom(value)
        if (customError) {
            errors.push(customError)
        }
    }

    return {
        isValid: errors.length === 0,
        errors
    }
}

/**
 * Validate multiple fields at once
 */
export function validateFields(fields: ValidationRule[]): Record<string, ValidationResult> {
    const results: Record<string, ValidationResult> = {}

    fields.forEach(field => {
        results[field.field] = validateField(field.field, field.value, field.rules)
    })

    return results
}

/**
 * Check if all validations pass
 */
export function isFormValid(validationResults: Record<string, ValidationResult>): boolean {
    return Object.values(validationResults).every(result => result.isValid)
}

/**
 * Get all errors from validation results
 */
export function getAllErrors(validationResults: Record<string, ValidationResult>): string[] {
    const allErrors: string[] = []

    Object.values(validationResults).forEach(result => {
        allErrors.push(...result.errors)
    })

    return allErrors
}

/**
 * Profile form specific validation
 */
export function validateProfileForm(data: {
    fullName: string
    email: string
    phone: string
    address: string
}): Record<string, ValidationResult> {
    return {
        fullName: validateFullName(data.fullName),
        email: validateEmail(data.email),
        phone: validatePhone(data.phone),
        address: validateAddress(data.address)
    }
}

/**
 * Common validation rules for reuse
 */
export const commonValidationRules = {
    // Delegate to the profile rules above so every form uses the same checks
    email: {
        required: true,
        custom: (value: string) => validateEmail(value).errors[0] ?? null
    },
    phone: {
        required: true,
        custom: (value: string) => validatePhone(value).errors[0] ?? null
    },
    fullName: {
        required: true,
        custom: (value: string) => validateFullName(value).errors[0] ?? null
    },
    address: {
        required: true,
        custom: (value: string) => validateAddress(value).errors[0] ?? null
    },
    username: {
        required: true,
        minLength: 3,
        maxLength: 20,
        pattern: /^[a-zA-Z0-9_]+$/
    },
    password: {
        required: true,
        minLength: 6,
        custom: (value: string) => {
            if (!/[a-zA-Z]/.test(value)) {
                return 'Password must contain at least 1 letter'
            }
            if (!/\d/.test(value)) {
                return 'Password must contain at least 1 number'
            }
            if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(value)) {
                return 'Password must contain at least 1 special character'
            }
            return null
        }
    }
}
