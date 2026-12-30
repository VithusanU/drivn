import Groq from 'groq-sdk'
import { decrypt } from '@/lib/encryption'
import { aiAccess, AI_LOCKED_MESSAGE } from './access'

// Picks the right AI service for a request and calls it.
// Own keys are OpenRouter keys (Profile only accepts sk-or-), so they go to
// OpenRouter; everyone else uses the server's Groq key.

const ADMIN_EMAIL = process.env.NEXT_PUBLIC_ADMIN_EMAIL ?? 'vithusan.business@gmail.com'

export type AIClient =
  | { provider: 'groq'; apiKey: string }
  | { provider: 'openrouter'; apiKey: string }

export interface AIProfileRow {
  beta_access?: boolean | null
  email?: string | null
  created_at?: string | null
  anthropic_key_encrypted?: string | null
  anthropic_key_masked?: string | null
}

export const AI_PROFILE_COLUMNS = 'beta_access, email, created_at, anthropic_key_encrypted, anthropic_key_masked'

export function resolveAI(profile: AIProfileRow | null | undefined): { ok: true; client: AIClient } | { ok: false; status: number; error: string } {
  if (profile?.anthropic_key_encrypted) {
    try {
      const key = decrypt(profile.anthropic_key_encrypted)
      return { ok: true, client: key.startsWith('sk-or-') ? { provider: 'openrouter', apiKey: key } : { provider: 'groq', apiKey: key } }
    } catch {
      return { ok: false, status: 500, error: 'Your saved API key could not be read. Remove it in Profile and add it again.' }
    }
  }
  const access = aiAccess({ ...profile, anthropic_key_masked: null }, ADMIN_EMAIL)
  if (!access.canUse) return { ok: false, status: 403, error: AI_LOCKED_MESSAGE }
  if (!process.env.GROQ_API_KEY) return { ok: false, status: 500, error: 'AI is not set up on the server yet.' }
  return { ok: true, client: { provider: 'groq', apiKey: process.env.GROQ_API_KEY } }
}

// Same open model family on both services.
const MODELS = {
  text: { groq: 'llama-3.3-70b-versatile', openrouter: ['meta-llama/llama-3.3-70b-instruct:free', 'meta-llama/llama-3.3-70b-instruct'] },
  vision: { groq: 'meta-llama/llama-4-scout-17b-16e-instruct', openrouter: ['meta-llama/llama-4-scout:free', 'meta-llama/llama-4-scout'] },
} as const

type Message = { role: 'user' | 'system' | 'assistant'; content: unknown }

export async function chat(client: AIClient, opts: { kind: 'text' | 'vision'; messages: Message[]; maxTokens: number; temperature?: number }): Promise<string> {
  const models = MODELS[opts.kind]
  if (client.provider === 'groq') {
    const groq = new Groq({ apiKey: client.apiKey })
    const res = await groq.chat.completions.create({
      model: models.groq,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      messages: opts.messages as any,
      max_tokens: opts.maxTokens,
      ...(opts.temperature !== undefined ? { temperature: opts.temperature } : {}),
    })
    return (res.choices[0]?.message?.content ?? '').trim()
  }
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${client.apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://getdrivn.app',
      'X-Title': 'Drivn',
    },
    body: JSON.stringify({
      models: models.openrouter,
      messages: opts.messages,
      max_tokens: opts.maxTokens,
      ...(opts.temperature !== undefined ? { temperature: opts.temperature } : {}),
    }),
  })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data: any = await res.json().catch(() => null)
  if (!res.ok) throw new Error(data?.error?.message ?? `OpenRouter error ${res.status}`)
  return String(data?.choices?.[0]?.message?.content ?? '').trim()
}
