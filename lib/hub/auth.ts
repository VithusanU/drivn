import { createHash, timingSafeEqual } from 'crypto'

// The hub key is a long random secret that you set as DRIVN_HUB_KEY in
// Drivn's Vercel project and again in JARVIS's. Until it is set (32
// characters or more), the summary route is off and answers 503.

export const MIN_KEY_LENGTH = 32

export function hubKeyConfigured(key: string | undefined): key is string {
  return typeof key === 'string' && key.trim().length >= MIN_KEY_LENGTH
}

/** The key from "Authorization: Bearer <key>". Keys in the URL are refused, so they don't land in logs. */
export function bearer(header: string | null): string | null {
  const m = (header ?? '').match(/^Bearer\s+(\S+)\s*$/i)
  return m ? m[1] : null
}

/** Compares in constant time, so the key can't be guessed one character at a time. */
export function keysMatch(given: string | null, expected: string): boolean {
  if (!given) return false
  const a = createHash('sha256').update(given).digest()
  const b = createHash('sha256').update(expected.trim()).digest()
  return timingSafeEqual(a, b)
}
