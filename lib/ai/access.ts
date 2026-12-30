// Who can use Drivn's AI features, in one place for the app and the server.
//
// - Beta access (given in Admin) or the admin account: the server's key.
// - Your own OpenRouter key, added in Profile: your key.
// - New accounts: a free 7-day trial on the server's key (turned on Dec 30,
//   2026). Set NEXT_PUBLIC_AI_TRIAL_DAYS in Vercel to change the length, or
//   to 0 to switch the trial off; it spends the server key's quota.

const DEFAULT_TRIAL_DAYS = 7
const raw = process.env.NEXT_PUBLIC_AI_TRIAL_DAYS
export const AI_TRIAL_DAYS = raw === undefined || raw === '' ? DEFAULT_TRIAL_DAYS : Math.max(0, Number(raw) || 0)

const DAY_MS = 24 * 60 * 60 * 1000

export function trialDaysLeft(createdAt: string | null | undefined, now: number = Date.now(), days: number = AI_TRIAL_DAYS): number {
  if (!createdAt || days <= 0) return 0
  const used = Math.floor((now - new Date(createdAt).getTime()) / DAY_MS)
  return Math.max(0, days - used)
}

export type AIAccessReason = 'beta' | 'own_key' | 'trial' | 'none'

export interface AIAccessProfile {
  beta_access?: boolean | null
  email?: string | null
  created_at?: string | null
  anthropic_key_masked?: string | null // the column name predates OpenRouter keys
}

export function aiAccess(profile: AIAccessProfile | null | undefined, adminEmail: string, now: number = Date.now(), days: number = AI_TRIAL_DAYS): { canUse: boolean; reason: AIAccessReason; trialDaysLeft: number } {
  const left = trialDaysLeft(profile?.created_at, now, days)
  if (!profile) return { canUse: false, reason: 'none', trialDaysLeft: 0 }
  if (profile.anthropic_key_masked) return { canUse: true, reason: 'own_key', trialDaysLeft: left }
  if (profile.beta_access || (profile.email && profile.email === adminEmail)) return { canUse: true, reason: 'beta', trialDaysLeft: left }
  if (left > 0) return { canUse: true, reason: 'trial', trialDaysLeft: left }
  return { canUse: false, reason: 'none', trialDaysLeft: 0 }
}

/** What to tell someone who can't use AI yet. */
export const AI_LOCKED_MESSAGE = 'AI planning is in private beta. Ask for access in Profile, or add your own free OpenRouter key there.'
