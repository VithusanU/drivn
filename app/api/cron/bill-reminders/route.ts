import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendPush, type PushSub } from '@/lib/webpush'
import { reminderFor, reminderText, todayIn, type Bill } from '@/lib/money/bills'

// Runs once a day (vercel.json). Each bill gets a reminder a few days before
// it's due (as the user chose), on the day, and once the day after if it
// still isn't marked paid. Never twice on one day: last_reminded_on records
// the user's date of the last one.

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET
  // No secret configured: allow only in local development, never in production.
  if (!secret) return process.env.NODE_ENV !== 'production'
  return req.headers.get('authorization') === `Bearer ${secret}`
}

const BILL_COLUMNS = 'id, user_id, name, amount, category_id, due_date, due_day, repeat, remind_days_before, autopay, active, last_paid_on, last_reminded_on'

export async function GET(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const admin = createAdminClient()
  const now = new Date()

  // Only people who turned Money on. Look a little past "today" in UTC so
  // every time zone's today is covered.
  const { data: settings, error: setErr } = await admin
    .from('money_settings')
    .select('user_id, timezone')
    .not('consent_at', 'is', null)
  if (setErr) return NextResponse.json({ error: 'Could not read settings' }, { status: 500 })
  if (!settings?.length) return NextResponse.json({ sent: 0, note: 'No Money users' })

  const tz = new Map(settings.map((s: { user_id: string; timezone: string | null }) => [s.user_id, s.timezone]))
  const userIds = [...tz.keys()]
  const horizon = new Date(now.getTime() + 16 * 86_400_000).toISOString().slice(0, 10)

  const { data: rows, error: billErr } = await admin
    .from('bills')
    .select(BILL_COLUMNS)
    .in('user_id', userIds)
    .eq('active', true)
    .lte('due_date', horizon)
  if (billErr) return NextResponse.json({ error: 'Could not read bills' }, { status: 500 })

  type Due = { bill: Bill & { user_id: string }; kind: NonNullable<ReturnType<typeof reminderFor>>; today: string }
  const due: Due[] = []
  for (const row of rows ?? []) {
    const bill = { ...(row as unknown as Bill & { user_id: string }), amount: Number(row.amount) }
    const today = todayIn(tz.get(bill.user_id), now)
    const kind = reminderFor(bill, today)
    if (kind) due.push({ bill, kind, today })
  }
  if (!due.length) return NextResponse.json({ sent: 0, checked: rows?.length ?? 0 })

  const dueUsers = [...new Set(due.map((d) => d.bill.user_id))]
  const { data: subs } = await admin
    .from('push_subscriptions')
    .select('user_id, endpoint, p256dh, auth')
    .in('user_id', dueUsers)
    .not('endpoint', 'is', null)
  const byUser = new Map<string, PushSub[]>()
  for (const s of subs ?? []) {
    const list = byUser.get(s.user_id) ?? []
    list.push({ endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth })
    byUser.set(s.user_id, list)
  }

  let sent = 0
  let noDevice = 0
  for (const d of due) {
    const devices = byUser.get(d.bill.user_id) ?? []
    // Record the day either way, so a bill isn't retried all day long.
    await admin.from('bills').update({ last_reminded_on: d.today }).eq('id', d.bill.id)
    if (!devices.length) { noDevice++; continue }
    const { title, body } = reminderText(d.bill, d.kind, d.today)
    await sendPush(devices, { title, body, url: '/money' })
    sent++
  }
  return NextResponse.json({ sent, noDevice, checked: rows?.length ?? 0 })
}
