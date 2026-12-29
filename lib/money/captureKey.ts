import { createHash, randomBytes } from 'crypto'

// The Apple Pay capture key: a long random secret the iPhone Shortcut sends
// with each purchase. Only its SHA-256 is stored, so a database leak can't
// be used to add purchases.

export function newCaptureKey(): { key: string; hash: string; hint: string } {
  const key = 'drv_' + randomBytes(32).toString('base64url')
  return { key, hash: hashCaptureKey(key), hint: key.slice(-4) }
}

export function hashCaptureKey(key: string): string {
  return createHash('sha256').update(key).digest('hex')
}

/** "$12.34", "CA$1,234.50", "12,34 $" → 12.34. Null when it isn't an amount. */
export function parseAmount(input: unknown): number | null {
  if (typeof input === 'number') return Number.isFinite(input) && input > 0 && input < 1_000_000 ? Math.round(input * 100) / 100 : null
  if (typeof input !== 'string') return null
  let s = input.replace(/[^\d.,-]/g, '')
  if (/,\d{2}$/.test(s) && !/\.\d{2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.') // 12,34
  s = s.replace(/,/g, '')
  const n = Math.abs(Number(s))
  return Number.isFinite(n) && n > 0 && n < 1_000_000 ? Math.round(n * 100) / 100 : null
}
