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

// Groq shut down the Llama models Drivn used (llama-3.3-70b-versatile on
// Aug 16, 2026; llama-4-scout on Jul 17, 2026). Text uses gpt-oss-120b,
// one of Groq's production models, with light reasoning kept out of the
// reply (Qwen 3.6 isn't open to this account's key). Images use Qwen 3.8
// 27B, Groq's vision model.
const MODELS = {
  text: {
    groq: 'openai/gpt-oss-120b',
    groqExtra: { reasoning_effort: 'low', include_reasoning: false },
    openrouter: ['meta-llama/llama-3.3-70b-instruct:free', 'meta-llama/llama-3.3-70b-instruct', 'openai/gpt-oss-120b'],
  },
  vision: {
    groq: 'qwen/qwen3.8-27b',
    groqExtra: { reasoning_format: 'hidden' },
    openrouter: ['meta-llama/llama-4-scout:free', 'meta-llama/llama-4-scout', 'qwen/qwen3.8-27b'],
  },
} as const

/** Drop any <think>…</think> block a reasoning model leaves in its answer. */
export function stripThinking(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
}

type Message = { role: 'user' | 'system' | 'assistant'; content: unknown }

export async function chat(client: AIClient, opts: { kind: 'text' | 'vision'; messages: Message[]; maxTokens: number; temperature?: number }): Promise<string> {
  const models = MODELS[opts.kind]
  if (client.provider === 'groq') {
    const groq = new Groq({ apiKey: client.apiKey })
    const res = await groq.chat.completions.create({
      model: models.groq,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      messages: opts.messages as any,
      // Reasoning tokens count toward the limit, so leave room for them.
      max_tokens: opts.maxTokens * (opts.kind === 'vision' ? 2 : 3),
      ...(opts.temperature !== undefined ? { temperature: opts.temperature } : {}),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ...(models.groqExtra as any),
    })
    return stripThinking(res.choices[0]?.message?.content ?? '')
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
  return stripThinking(String(data?.choices?.[0]?.message?.content ?? ''))
}
