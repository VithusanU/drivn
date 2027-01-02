import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { hashCaptureKey, parseAmount } from '@/lib/money/captureKey'
import { guessCategory } from '@/lib/money/categorize'
import { afterPaid, matchBill, type Bill } from '@/lib/money/bills'

// Called by the iPhone Shortcut each time Apple Pay charges a card:
//   POST /api/money/capture
//   Authorization: Bearer <capture key>
//   { "amount": "$12.34", "merchant": "Tim Hortons" }
// The key identifies the user; no sign-in cookie is involved.
export async function POST(req: Request) {
  const auth = req.headers.get('authorization') ?? ''
  const key = auth.replace(/^Bearer\s+/i, '').trim()
  if (!key.startsWith('drv_') || key.length < 40) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let body: Record<string, unknown> = {}
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Send JSON with amount and merchant' }, { status: 400 })
  }
  const amount = parseAmount(body.amount)
  const merchant = typeof body.merchant === 'string' ? body.merchant.replace(/\s+/g, ' ').trim().slice(0, 120) : ''
  if (amount === null || !merchant) {
    return NextResponse.json({ error: 'Send JSON with amount and merchant' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { data: settings } = await admin
    .from('money_settings')
    .select('user_id, consent_at')
    .eq('capture_key_hash', hashCaptureKey(key))
    .maybeSingle()
  if (!settings?.consent_at) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const userId = settings.user_id as string

  const [{ data: cats }, { data: rules }] = await Promise.all([
    admin.from('money_categories').select('id, name').eq('user_id', userId),
    admin.from('merchant_rules').select('merchant_key, category_id').eq('user_id', userId),
  ])
  const byId = new Map((cats ?? []).map((c: { id: string; name: string }) => [c.id, c.name]))
  const byName = new Map((cats ?? []).map((c: { id: string; name: string }) => [c.name, c.id]))
  const ruleNames: Record<string, string> = {}
  for (const r of rules ?? []) {
    const name = byId.get(r.category_id)
    if (name) ruleNames[r.merchant_key] = name
  }
  const categoryName = guessCategory(merchant, ruleNames, [...byName.keys()])
  const categoryId = categoryName ? byName.get(categoryName) ?? null : null

  // The phone's date, not the server's: Toronto evening is already tomorrow in UTC.
  const date = typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
    ? body.date
    : new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' })

  // A payment that fits one of the user's bills marks that bill paid.
  // Older databases have no bills table yet; then nothing is matched.
  const { data: billRows } = await admin
    .from('bills')
    .select('id, name, amount, category_id, due_date, due_day, repeat, remind_days_before, autopay, active, last_paid_on, last_reminded_on')
    .eq('user_id', userId)
    .eq('active', true)
  const bills: Bill[] = (billRows ?? []).map((b: Record<string, unknown>) => ({ ...(b as unknown as Bill), amount: Number(b.amount) }))
  const bill = matchBill({ merchant, amount, occurred_on: date, kind: 'spend' }, bills)

  const { error } = await admin.from('transactions').insert({
    user_id: userId,
    occurred_on: date,
    amount,
    kind: 'spend',
    merchant,
    category_id: bill?.category_id ?? categoryId,
    source: 'apple_pay',
    ...(bill ? { bill_id: bill.id } : {}),
  })
  if (error) {
    console.error('[money capture]', error.code)
    return NextResponse.json({ error: 'Could not save' }, { status: 500 })
  }
  if (bill) {
    await admin.from('bills').update(afterPaid(bill, date)).eq('id', bill.id).eq('user_id', userId)
  }
  const catName = bill?.category_id ? byId.get(bill.category_id) ?? categoryName : categoryName
  return NextResponse.json({ ok: true, category: catName ?? 'Not sorted', ...(bill ? { bill: bill.name } : {}) })
}
