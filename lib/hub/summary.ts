// The read-only summary another app of yours (JARVIS) shows about Drivn:
// today's Plan and this month's Money, as counts and totals.
//
// Pure functions only, so they can be tested without a database. The route in
// app/api/hub/summary does the reads and passes the rows in.
//
// What never leaves Drivn through this summary: merchant names, notes,
// individual purchases, check-in notes, friends, keys or tokens.

import { computeDayRing, type DayRing } from '../plan/ring'
import { summarizeMonth, type MoneyCategory, type MoneyTxn } from '../money/budget'
import { liveStreak } from '../streak'
import type { Commitment, Habit, HabitCompletion, Task } from '../../types'

export const SUMMARY_VERSION = 1
export const DEFAULT_TIME_ZONE = 'America/Toronto'

// ─── Dates in the user's time zone ──────────────────────────────────────────

/** The local calendar date (YYYY-MM-DD) in a time zone. */
export function localDate(now: Date, timeZone: string): string {
  return now.toLocaleDateString('en-CA', { timeZone })
}

/** "-05:00" for Toronto in winter. */
function offsetAt(at: Date, timeZone: string): string {
  const part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
    .formatToParts(at)
    .find((p) => p.type === 'timeZoneName')?.value ?? 'GMT'
  const m = part.match(/GMT([+-]\d{2}):?(\d{2})?/)
  return m ? `${m[1]}:${m[2] ?? '00'}` : '+00:00'
}

/** When a local day starts, as an ISO instant (UTC). */
export function startOfLocalDay(date: string, timeZone: string): string {
  // Guess with the offset at noon that day, then check it at the guess itself,
  // so a daylight-saving change the night before is still right.
  let guess = new Date(`${date}T00:00:00${offsetAt(new Date(`${date}T12:00:00Z`), timeZone)}`)
  guess = new Date(`${date}T00:00:00${offsetAt(guess, timeZone)}`)
  return guess.toISOString()
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

export function monthBounds(date: string): { month: string; first: string; last: string } {
  const [y, m] = date.split('-').map(Number)
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
  return { month: date.slice(0, 7), first: `${date.slice(0, 7)}-01`, last }
}

// ─── Plan ───────────────────────────────────────────────────────────────────

export interface PlanInput {
  today: string
  tasks: Pick<Task, 'id' | 'title' | 'status' | 'urgency' | 'due_date' | 'due_time' | 'is_hard_deadline'>[]
  tasksCompletedToday: number
  habits: Pick<Habit, 'id' | 'title' | 'active' | 'priority' | 'order_index'>[]
  habitCompletionsToday: Pick<HabitCompletion, 'habit_id' | 'completed_date'>[]
  commitments: Pick<Commitment, 'id' | 'title' | 'due_date' | 'status'>[]
  openCarriedOver: number
  streak: { current_streak?: number | null; longest_streak?: number | null; last_completion_date?: string | null } | null
  checkedInToday: boolean
  now: Date
}

export interface PlanSummary {
  progress: number // 0–100
  ring: { done: number; total: number }
  tasks: { done: number; open: number; overdue: number; next: { title: string; due: string; time: string | null; overdue: boolean; urgent: boolean }[] }
  habits: { done: number; total: number; essentialsOnly: boolean; list: { title: string; done: boolean }[] }
  commitments: { done: number; total: number; carriedOver: number; list: { title: string; status: Commitment['status'] }[] }
  streak: { current: number; longest: number }
  checkedIn: boolean
}

const URGENCY_RANK: Record<string, number> = { high: 0, medium: 1, low: 2 }
const clip = (s: string, n = 80) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

export function buildPlanSummary(input: PlanInput): PlanSummary {
  const { today } = input
  const ring: DayRing = computeDayRing({
    today,
    commitments: input.commitments as Commitment[],
    habits: input.habits as Habit[],
    habitCompletionsToday: input.habitCompletionsToday as HabitCompletion[],
    activeTasks: input.tasks as Task[],
    tasksCompletedToday: input.tasksCompletedToday,
  })

  // Same rule as the Plan ring: due today, or a hard deadline already past.
  const forToday = input.tasks.filter((t) => {
    if (t.status !== 'active') return false
    const due = t.due_date?.slice(0, 10)
    if (!due) return false
    return due === today || (t.is_hard_deadline && due < today)
  })
  const next = [...forToday]
    .map((t) => {
      const due = t.due_date!.slice(0, 10)
      return { t, due, overdue: due < today }
    })
    .sort((a, b) =>
      Number(b.overdue) - Number(a.overdue) ||
      (URGENCY_RANK[a.t.urgency] ?? 1) - (URGENCY_RANK[b.t.urgency] ?? 1) ||
      (a.t.due_time ?? '99:99').localeCompare(b.t.due_time ?? '99:99'))
    .slice(0, 5)
    .map(({ t, due, overdue }) => ({
      title: clip(t.title),
      due,
      time: t.due_time ? t.due_time.slice(0, 5) : null,
      overdue,
      urgent: t.urgency === 'high',
    }))

  const active = input.habits.filter((h) => h.active).sort((a, b) => a.order_index - b.order_index)
  const essentials = active.filter((h) => h.priority === 'essential')
  const ringHabits = essentials.length > 0 ? essentials : active
  const doneIds = new Set(input.habitCompletionsToday.filter((c) => c.completed_date === today).map((c) => c.habit_id))

  const todays = input.commitments.filter((c) => c.due_date === today)

  return {
    progress: Math.round(ring.progress * 100),
    ring: { done: round1(ring.done), total: ring.total },
    tasks: {
      done: ring.tasks.done,
      open: forToday.length,
      overdue: forToday.filter((t) => t.due_date!.slice(0, 10) < today).length,
      next,
    },
    habits: {
      done: ring.habits.done,
      total: ring.habits.total,
      essentialsOnly: essentials.length > 0,
      list: ringHabits.slice(0, 8).map((h) => ({ title: clip(h.title, 40), done: doneIds.has(h.id) })),
    },
    commitments: {
      done: round1(ring.commitments.done),
      total: ring.commitments.total,
      carriedOver: input.openCarriedOver,
      list: todays.slice(0, 5).map((c) => ({ title: clip(c.title), status: c.status })),
    },
    streak: {
      current: liveStreak(input.streak, input.now),
      longest: Math.max(0, input.streak?.longest_streak ?? 0),
    },
    checkedIn: input.checkedInToday,
  }
}

const round1 = (n: number) => Math.round(n * 10) / 10

// ─── Money ──────────────────────────────────────────────────────────────────

export type MoneyState =
  | 'off' // Money isn't switched on in Drivn
  | 'empty' // switched on, nothing logged this month
  | 'ready' // switched on with purchases this month
  | 'unavailable' // the Money tables couldn't be read

export interface MoneyInput {
  today: string
  settings: { consent_at: string | null; currency: string | null; monthly_income: number | string | null; capture_key_hint: string | null } | null
  categories: MoneyCategory[]
  txns: (MoneyTxn & { source?: string })[]
  everLogged: number
  lastLoggedOn: string | null
}

export interface MoneySummary {
  state: MoneyState
  month: string
  currency: string
  spent: number
  budgetTotal: number
  budgetLeft: number | null
  income: number
  left: number | null
  categories: { name: string; spent: number; budget: number | null; left: number | null; low: boolean; over: boolean }[]
  purchases: number
  sources: { apple_pay: number; manual: number; statement: number }
  everLogged: number
  lastLoggedOn: string | null
  applePayKeySet: boolean
  // How far through the month we are, 0–100, to compare with the spend bar.
  monthElapsed: number
}

const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : 0
}

export function emptyMoney(state: MoneyState, today: string, currency = 'CAD'): MoneySummary {
  return {
    state,
    month: today.slice(0, 7),
    currency,
    spent: 0,
    budgetTotal: 0,
    budgetLeft: null,
    income: 0,
    left: null,
    categories: [],
    purchases: 0,
    sources: { apple_pay: 0, manual: 0, statement: 0 },
    everLogged: 0,
    lastLoggedOn: null,
    applePayKeySet: false,
    monthElapsed: monthElapsed(today),
  }
}

export function monthElapsed(today: string): number {
  const { last } = monthBounds(today)
  const day = Number(today.slice(8, 10))
  const days = Number(last.slice(8, 10))
  return Math.round((day / days) * 100)
}

export function buildMoneySummary(input: MoneyInput): MoneySummary {
  const currency = input.settings?.currency === 'USD' ? 'USD' : 'CAD'
  if (!input.settings?.consent_at) return emptyMoney('off', input.today, currency)

  const txns: MoneyTxn[] = input.txns.map((t) => ({ ...t, amount: num(t.amount) }))
  const categories: MoneyCategory[] = input.categories.map((c) => ({
    ...c,
    monthly_budget: c.monthly_budget === null || c.monthly_budget === undefined ? null : num(c.monthly_budget),
    sort_order: num(c.sort_order),
  }))
  const income = input.settings.monthly_income === null ? null : num(input.settings.monthly_income)
  const month = summarizeMonth(txns, categories, income)

  const sources = { apple_pay: 0, manual: 0, statement: 0 }
  for (const t of input.txns) {
    if (t.kind === 'spend' && t.source && t.source in sources) sources[t.source as keyof typeof sources] += 1
  }
  const purchases = input.txns.filter((t) => t.kind === 'spend').length

  return {
    state: input.txns.length === 0 ? 'empty' : 'ready',
    month: input.today.slice(0, 7),
    currency,
    spent: month.spent,
    budgetTotal: month.budgetTotal,
    budgetLeft: month.budgetTotal > 0 ? Math.round((month.budgetTotal - month.spent) * 100) / 100 : null,
    income: month.income,
    left: month.left,
    // Busiest first, so a short list shows what matters. Categories with no
    // budget and no spending say nothing, so they're left out.
    categories: month.categories
      .filter((c) => c.spent !== 0 || c.budget !== null)
      .sort((a, b) => b.spent - a.spent)
      .slice(0, 12)
      .map((c) => ({
        name: clip(c.name, 40),
        spent: c.spent,
        budget: c.budget,
        left: c.left,
        low: c.low,
        over: c.budget !== null && c.spent > c.budget,
      })),
    purchases,
    sources,
    everLogged: input.everLogged,
    lastLoggedOn: input.lastLoggedOn,
    applePayKeySet: Boolean(input.settings.capture_key_hint),
    monthElapsed: monthElapsed(input.today),
  }
}
