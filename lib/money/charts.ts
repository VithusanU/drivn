// The numbers behind Money's two charts: where this month's money went, by
// category, and the last few months stacked by category.

import type { MoneyCategory, MoneyTxn } from './budget'

export interface Slice { id: string | null; name: string; amount: number; share: number }

const r2 = (n: number) => Math.round(n * 100) / 100

function spendByCategory(txns: Pick<MoneyTxn, 'amount' | 'kind' | 'category_id'>[]): Map<string | null, number> {
  const by = new Map<string | null, number>()
  for (const t of txns) {
    if (t.kind === 'income') continue
    const v = t.kind === 'refund' ? -t.amount : t.amount
    by.set(t.category_id, (by.get(t.category_id) ?? 0) + v)
  }
  return by
}

/** Categories with spending, biggest first. Refunds net off; nothing below zero is drawn. */
export function breakdown(txns: Pick<MoneyTxn, 'amount' | 'kind' | 'category_id'>[], categories: Pick<MoneyCategory, 'id' | 'name'>[]): { total: number; slices: Slice[] } {
  const by = spendByCategory(txns)
  const name = (id: string | null) => (id === null ? 'Not sorted' : categories.find((c) => c.id === id)?.name ?? 'Not sorted')
  // A category that was deleted counts as not sorted.
  const merged = new Map<string | null, number>()
  for (const [id, amt] of by) {
    const key = id !== null && categories.some((c) => c.id === id) ? id : null
    merged.set(key, (merged.get(key) ?? 0) + amt)
  }
  const positive = [...merged].filter(([, a]) => a > 0.004)
  const total = r2(positive.reduce((s, [, a]) => s + a, 0))
  const slices = positive
    .map(([id, a]) => ({ id, name: name(id), amount: r2(a), share: total ? a / total : 0 }))
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name))
  return { total, slices }
}

export interface MonthStack { month: string; total: number; parts: { id: string | null; amount: number }[] }

/** YYYY-MM for `count` months ending with `last`, oldest first. */
export function monthsEnding(last: string, count: number): string[] {
  const [y, m] = last.split('-').map(Number)
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (count - 1 - i), 1))
    return d.toISOString().slice(0, 7)
  })
}

/** Each month's spending split by category, in the categories' own order with Not sorted last. */
export function monthlyStacks(
  txns: Pick<MoneyTxn, 'amount' | 'kind' | 'category_id' | 'occurred_on'>[],
  categories: Pick<MoneyCategory, 'id' | 'sort_order'>[],
  months: string[],
): MonthStack[] {
  const order = [...categories].sort((a, b) => a.sort_order - b.sort_order).map((c) => c.id as string | null)
  order.push(null)
  return months.map((month) => {
    const rows = txns
      .filter((t) => t.occurred_on.startsWith(month))
      .map((t) => ({ ...t, category_id: t.category_id !== null && order.includes(t.category_id) ? t.category_id : null }))
    const by = spendByCategory(rows)
    const parts = order.map((id) => ({ id, amount: r2(Math.max(0, by.get(id) ?? 0)) })).filter((p) => p.amount > 0)
    return { month, total: r2(parts.reduce((s, p) => s + p.amount, 0)), parts }
  })
}

/** Average of the months that had any spending, leaving out the month still under way. */
export function averageSpend(stacks: MonthStack[], currentMonth: string): number | null {
  const done = stacks.filter((s) => s.month !== currentMonth && s.total > 0)
  if (done.length === 0) return null
  return r2(done.reduce((s, m) => s + m.total, 0) / done.length)
}

/** A round top for the chart's scale: 1, 2 or 5 times a power of ten. */
export function niceMax(value: number): number {
  if (value <= 0) return 100
  const p = Math.pow(10, Math.floor(Math.log10(value)))
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= value) return m * p
  return 10 * p
}
