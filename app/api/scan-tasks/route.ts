import { createClient } from '@/lib/supabase/server'
import { resolveAI, chat, AI_PROFILE_COLUMNS } from '@/lib/ai/server'
import type { ScannedTask } from '@/types'


export async function POST(req: Request) {
  // ── Auth ──────────────────────────────────────────────────────────────────
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

  // ── Who pays for this call: own key, beta, or the free trial ─────────────
  const { data: profile } = await supabase
    .from('user_profiles')
    .select(AI_PROFILE_COLUMNS)
    .eq('id', user.id)
    .single()

  const access = resolveAI(profile)
  if ('error' in access) return Response.json({ error: access.error }, { status: access.status })

  // ── Parse body ────────────────────────────────────────────────────────────
  const { imageBase64, mimeType } = (await req.json()) as {
    imageBase64: string
    mimeType: string
  }

  if (!imageBase64 || !mimeType) {
    return Response.json({ error: 'imageBase64 and mimeType required' }, { status: 400 })
  }

  // ── Read the image ────────────────────────────────────────
  const today = new Date().toISOString().split('T')[0]

  let text: string
  try {
    text = await chat(access.client, {
      kind: 'vision',
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image_url',
              image_url: { url: `data:${mimeType};base64,${imageBase64}` },
            },
            {
              type: 'text',
              text: `Extract every task, to-do item, or action from this image.

Today is ${today}. For each item extract:
- title: the task text (clean it up if handwriting is messy)
- due_date: YYYY-MM-DD format, or null. Parse "today", "tomorrow", "Friday", "next week", etc.
- due_time: HH:MM 24h format, or null. Parse "3pm"→"15:00", "9am"→"09:00", "noon"→"12:00", etc.
- estimated_minutes: number or null. Parse "30min"→30, "2h"→120, "quick"→15, "half hour"→30.
- urgency: "high" if marked !, urgent, ASAP, or starred. "low" if optional/someday. Otherwise "medium".

Respond with ONLY a valid JSON array — no markdown, no explanation:
[{"title":"...","due_date":null,"due_time":null,"estimated_minutes":null,"urgency":"medium"}]

If no tasks are found, return an empty array: []`,
            },
          ],
        },
      ],
      maxTokens: 1024,
    })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'AI API error'
    return Response.json({ error: msg }, { status: 500 })
  }

  // ── Strip markdown fences if present ─────────────────────────────────────
  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()

  // ── Parse response ────────────────────────────────────────────────────────
  let tasks: ScannedTask[] = []
  try {
    const parsed = JSON.parse(cleaned)
    if (Array.isArray(parsed)) {
      tasks = parsed
        .filter((t) => t && typeof t.title === 'string' && t.title.trim())
        .map((t) => ({
          title: String(t.title).trim(),
          due_date: t.due_date ?? null,
          due_time: t.due_time ?? null,
          estimated_minutes: typeof t.estimated_minutes === 'number' ? t.estimated_minutes : null,
          urgency: ['high', 'medium', 'low'].includes(t.urgency) ? t.urgency : 'medium',
        }))
    }
  } catch {
    tasks = []
  }

  return Response.json({ tasks })
}
