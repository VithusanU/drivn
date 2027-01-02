// Bills: money that has to go out on a set day (rent, phone, insurance,
// a card payment). Pure date logic, shared by the Money page, the capture
// route and the daily reminder job. Dates are plain YYYY-MM-DD strings in
// the user's own time zone.

export type BillRepeat = 'once' | 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly'

export const REPEAT_LABELS: Record<BillRepeat, string> = {
  once: 'Once',
  weekly: 'Every week',
  biweekly: 'Every 2 weeks',
  monthly: 'Every month',
  quarterly: 'Every 3 months',
  yearly: 'Every year',
}

export interface Bill {
  id: string
  name: string
  amount: number
  category_id: string | null
  due_date: string // next unpaid due date
  due_day: number | null // day of month the bill keeps (monthly, quarterly, yearly)
  repeat: BillRepeat
  remind_days_before: number
  autopay: boolean
  active: boolean
  last_paid_on: string | null
  last_reminded_on: string | null
}

const DAY = 86_400_000

function parse(date: string): Date {
  return new Date(date + 'T12:00:00Z')
}

function iso(d: Date): string {
  return d.toISOString().slice(0, 10)
}

export function addDays(date: string, n: number): string {
  const d = parse(date)
  d.setUTCDate(d.getUTCDate() + n)
  return iso(d)
}

/** Whole days from `today` to `date` (negative once it has passed). */
export function daysUntil(date: string, today: string): number {
  return Math.round((parse(date).getTime() - parse(today).getTime()) / DAY)
}

function addMonths(date: string, months: number, dueDay: number | null): string {
  const d = parse(date)
  const day = dueDay ?? d.getUTCDate()
  const y = d.getUTCFullYear()
  const m = d.getUTCMonth() + months
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  return iso(new Date(Date.UTC(y, m, Math.min(day, last), 12)))
}

/** The due date after `date` for a repeating bill, or null for a one-time bill. */
export function nextDueDate(date: string, repeat: BillRepeat, dueDay: number | null = null): string | null {
  switch (repeat) {
    case 'once': return null
    case 'weekly': return addDays(date, 7)
    case 'biweekly': return addDays(date, 14)
    case 'monthly': return addMonths(date, 1, dueDay)
    case 'quarterly': return addMonths(date, 3, dueDay)
    case 'yearly': return addMonths(date, 12, dueDay)
  }
}

/** The day of month to keep for a bill first due on `date`, or null when it repeats by weeks. */
export function dueDayFor(date: string, repeat: BillRepeat): number | null {
  return repeat === 'monthly' || repeat === 'quarterly' || repeat === 'yearly' ? parse(date).getUTCDate() : null
}

export interface BillOccurrence {
  bill: Bill
  date: string
  days: number // from today; negative when late
}

/** Every unpaid due date of active bills up to `until`, late ones included. */
export function occurrences(bills: Bill[], today: string, until: string): BillOccurrence[] {
  const out: BillOccurrence[] = []
  for (const bill of bills) {
    if (!bill.active) continue
    let date: string | null = bill.due_date
    let guard = 0
    while (date && date <= until && guard++ < 60) {
      out.push({ bill, date, days: daysUntil(date, today) })
      date = nextDueDate(date, bill.repeat, bill.due_day)
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.bill.name.localeCompare(b.bill.name))
}

export function monthEnd(date: string): string {
  const d = parse(date)
  return iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0, 12)))
}

/** What's still to pay from today to the end of this month, late bills included. */
export function billsLeftThisMonth(bills: Bill[], today: string): { total: number; count: number } {
  const list = occurrences(bills, today, monthEnd(today))
  const total = Math.round(list.reduce((s, o) => s + o.bill.amount, 0) * 100) / 100
  return { total, count: list.length }
}

export type ReminderKind = 'before' | 'due' | 'late'

/**
 * Which reminder, if any, a bill gets today: a few days before (as the user
 * set), on the day, and once the day after if it still isn't marked paid.
 * Never twice on one day. Autopay bills only get the heads-up before.
 */
export function reminderFor(bill: Bill, today: string): ReminderKind | null {
  if (!bill.active || bill.last_reminded_on === today) return null
  const days = daysUntil(bill.due_date, today)
  if (bill.remind_days_before > 0 && days === bill.remind_days_before) return 'before'
  if (bill.autopay) return null
  if (days === 0) return 'due'
  if (days === -1) return 'late'
  return null
}

export function whenText(days: number): string {
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'
  if (days > 1) return `in ${days} days`
  if (days === -1) return 'yesterday'
  return `${-days} days ago`
}

const money = (n: number) => n.toLocaleString('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 2 })

export function reminderText(bill: Bill, kind: ReminderKind, today: string): { title: string; body: string } {
  const days = daysUntil(bill.due_date, today)
  const amt = money(bill.amount)
  if (kind === 'before') {
    return {
      title: `${bill.name} is due ${whenText(days)}`,
      body: bill.autopay ? `${amt} comes out automatically. Check the account has enough.` : `${amt} to send by ${weekday(bill.due_date)}.`,
    }
  }
  if (kind === 'due') return { title: `${bill.name} is due today`, body: `Send ${amt} today, then mark it paid in Drivn.` }
  return { title: `${bill.name} was due yesterday`, body: `${amt} isn't marked paid yet. Mark it paid if you've sent it.` }
}

function weekday(date: string): string {
  return parse(date).toLocaleDateString('en-CA', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' })
}

/** Lower case words only, for comparing a bill's name with a merchant. */
function words(s: string): string[] {
  return s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w.length >= 3)
}

/**
 * The bill a purchase pays, if one fits: a word of the bill's name in the
 * merchant, the amount within 10% (or $5), and the date within a week of
 * the due date. Picks the closest due date when several fit.
 */
export function matchBill(
  txn: { merchant: string; amount: number; occurred_on: string; kind: string },
  bills: Bill[],
): Bill | null {
  if (txn.kind !== 'spend') return null
  const merchantWords = new Set(words(txn.merchant))
  let best: { bill: Bill; gap: number } | null = null
  for (const bill of bills) {
    if (!bill.active) continue
    const named = words(bill.name).some((w) => merchantWords.has(w))
    if (!named) continue
    const tolerance = Math.max(5, bill.amount * 0.1)
    if (Math.abs(txn.amount - bill.amount) > tolerance) continue
    const gap = Math.abs(daysUntil(txn.occurred_on, bill.due_date))
    if (gap > 7) continue
    if (!best || gap < best.gap) best = { bill, gap }
  }
  return best?.bill ?? null
}

/** The bill's fields once it's paid: the next due date, or switched off for a one-time bill. */
export function afterPaid(bill: Bill, paidOn: string): Pick<Bill, 'due_date' | 'active' | 'last_paid_on' | 'last_reminded_on'> {
  const next = nextDueDate(bill.due_date, bill.repeat, bill.due_day)
  return {
    due_date: next ?? bill.due_date,
    active: next !== null,
    last_paid_on: paidOn,
    last_reminded_on: null,
  }
}

/** Today's date in a time zone, as YYYY-MM-DD. */
export function todayIn(timeZone: string | null | undefined, now = new Date()): string {
  try {
    return now.toLocaleDateString('en-CA', { timeZone: timeZone || 'America/Toronto' })
  } catch {
    return now.toLocaleDateString('en-CA', { timeZone: 'America/Toronto' })
  }
}
