import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { bearer, hubKeyConfigured, keysMatch } from '@/lib/hub/auth'
import {
  DEFAULT_TIME_ZONE,
  SUMMARY_VERSION,
  addDays,
  buildMoneySummary,
  buildPlanSummary,
  emptyMoney,
  localDate,
  monthBounds,
  startOfLocalDay,
  type MoneySummary,
} from '@/lib/hub/summary'

// Read-only summary of one Drivn account, for your JARVIS dashboard:
//   GET /api/hub/summary
//   Authorization: Bearer <DRIVN_HUB_KEY>
//
// Off until DRIVN_HUB_KEY (32+ characters) and DRIVN_HUB_EMAIL (or
// DRIVN_HUB_USER_ID) are set in Drivn's Vercel project. It only ever reads
// that one account, only selects the columns it needs, and returns counts and
// totals: no merchants, notes, purchases or check-in answers.

export const dynamic = 'force-dynamic'

const noStore = { 'Cache-Control': 'no-store' }

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: noStore })
}

async function findUserId(admin: ReturnType<typeof createAdminClient>): Promise<string | null> {
  const id = process.env.DRIVN_HUB_USER_ID?.trim()
  if (id && /^[0-9a-f-]{36}$/i.test(id)) return id
  const email = process.env.DRIVN_HUB_EMAIL?.trim().toLowerCase()
  if (!email) return null
  // ilike for case, with its wildcards escaped so "_" in an address means "_".
  const pattern = email.replace(/[\\%_]/g, (c) => `\\${c}`)
  const { data } = await admin.from('user_profiles').select('id').ilike('email', pattern).limit(2)
  // Exactly one match, or nothing: never guess between accounts.
  return data && data.length === 1 ? (data[0].id as string) : null
}

export async function GET(req: Request) {
  const expected = process.env.DRIVN_HUB_KEY
  if (!hubKeyConfigured(expected)) {
    return json({ error: 'The hub summary is off. Set DRIVN_HUB_KEY in Vercel to turn it on.' }, 503)
  }
  if (!keysMatch(bearer(req.headers.get('authorization')), expected)) {
    return json({ error: 'Unauthorized' }, 401)
  }

  let admin: ReturnType<typeof createAdminClient>
  try {
    admin = createAdminClient()
  } catch {
    return json({ error: 'Drivn is missing its database settings' }, 503)
  }

  const userId = await findUserId(admin)
  if (!userId) {
    return json({ error: 'Set DRIVN_HUB_EMAIL to the email you sign in to Drivn with' }, 503)
  }

  const timeZone = process.env.DRIVN_HUB_TZ?.trim() || DEFAULT_TIME_ZONE
  const now = new Date()
  let today: string
  try {
    today = localDate(now, timeZone)
  } catch {
    return json({ error: 'DRIVN_HUB_TZ is not a time zone Drivn knows' }, 503)
  }
  const dayStart = startOfLocalDay(today, timeZone)
  const { first, last } = monthBounds(today)

  // ── Plan ────────────────────────────────────────────────────────────────
  const [tasks, completedToday, habits, completions, commitments, carried, streak, checkin] = await Promise.all([
    admin
      .from('tasks')
      .select('id, title, status, urgency, due_date, due_time, is_hard_deadline')
      .eq('user_id', userId)
      .eq('status', 'active')
      .not('due_date', 'is', null)
      .lt('due_date', `${addDays(today, 1)}T23:59:59Z`)
      .order('due_date', { ascending: false })
      .limit(300),
    admin
      .from('tasks')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('status', 'completed')
      .gte('completed_at', dayStart),
    admin.from('habits').select('id, title, active, priority, order_index').eq('user_id', userId).eq('active', true),
    admin.from('habit_completions').select('habit_id, completed_date').eq('user_id', userId).eq('completed_date', today),
    admin.from('commitments').select('id, title, due_date, status').eq('user_id', userId).eq('due_date', today),
    admin
      .from('commitments')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('status', 'open')
      .lt('due_date', today),
    admin
      .from('user_streaks')
      .select('current_streak, longest_streak, last_completion_date')
      .eq('user_id', userId)
      .maybeSingle(),
    admin
      .from('daily_checkins')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('checkin_date', today),
  ])

  // Tasks and habits are the core of Plan; without them the summary means nothing.
  if (tasks.error || habits.error || completions.error) {
    console.error('[hub summary] plan read failed', tasks.error?.code ?? habits.error?.code ?? completions.error?.code)
    return json({ error: 'Could not read Plan' }, 500)
  }

  const plan = buildPlanSummary({
    today,
    tasks: tasks.data ?? [],
    tasksCompletedToday: completedToday.count ?? 0,
    habits: habits.data ?? [],
    habitCompletionsToday: completions.data ?? [],
    // The Plan loop tables came later (migration 025); treat them as empty if missing.
    commitments: commitments.error ? [] : commitments.data ?? [],
    openCarriedOver: carried.error ? 0 : carried.count ?? 0,
    streak: streak.data ?? null,
    checkedInToday: !checkin.error && (checkin.count ?? 0) > 0,
    now,
  })

  // ── Money ───────────────────────────────────────────────────────────────
  let money: MoneySummary
  const settings = await admin
    .from('money_settings')
    .select('consent_at, currency, monthly_income, capture_key_hint')
    .eq('user_id', userId)
    .maybeSingle()
  if (settings.error) {
    money = emptyMoney('unavailable', today)
  } else if (!settings.data?.consent_at) {
    money = buildMoneySummary({ today, settings: settings.data ?? null, categories: [], txns: [], everLogged: 0, lastLoggedOn: null })
  } else {
    const [cats, txns, ever, lastOne] = await Promise.all([
      admin.from('money_categories').select('id, name, monthly_budget, sort_order').eq('user_id', userId),
      admin
        .from('transactions')
        .select('id, occurred_on, amount, kind, category_id, source')
        .eq('user_id', userId)
        .gte('occurred_on', first)
        .lte('occurred_on', last)
        .limit(5000),
      admin.from('transactions').select('id', { count: 'exact', head: true }).eq('user_id', userId),
      admin
        .from('transactions')
        .select('occurred_on')
        .eq('user_id', userId)
        .order('occurred_on', { ascending: false })
        .limit(1),
    ])
    if (cats.error || txns.error) {
      money = emptyMoney('unavailable', today)
    } else {
      money = buildMoneySummary({
        today,
        settings: settings.data,
        categories: cats.data ?? [],
        txns: txns.data ?? [],
        everLogged: ever.count ?? 0,
        lastLoggedOn: (lastOne.data?.[0]?.occurred_on as string | undefined) ?? null,
      })
    }
  }

  return json({
    version: SUMMARY_VERSION,
    app: 'Drivn',
    generatedAt: now.toISOString(),
    today,
    timeZone,
    plan,
    money,
  })
}
