'use client'

import { useMemo } from 'react'
import { cn } from '@/lib/utils'
import { averageSpend, monthlyStacks, niceMax } from '@/lib/money/charts'
import type { MoneyCategory, MoneyTxn } from '@/lib/money/budget'

const fmt = (n: number) => n.toLocaleString('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 })
const short = (n: number) => (n >= 1000 ? `$${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : `$${Math.round(n)}`)

function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('en-CA', { month: 'short', timeZone: 'UTC' })
}

// Spending by month, each column stacked by category in the category's
// colour, with a dashed line at the average of the finished months. Tapping
// a month opens it.
export default function MonthlyChart({
  history, months, viewed, current, categories, colors, onOpen,
}: {
  history: Pick<MoneyTxn, 'amount' | 'kind' | 'category_id' | 'occurred_on'>[]
  months: string[]
  viewed: string
  current: string
  categories: MoneyCategory[]
  colors: Map<string | null, string>
  onOpen: (month: string) => void
}) {
  const stacks = useMemo(() => monthlyStacks(history, categories, months), [history, categories, months])
  const avg = useMemo(() => averageSpend(stacks, current), [stacks, current])
  const max = niceMax(Math.max(avg ?? 0, ...stacks.map((s) => s.total)))
  const monthsWithSpend = stacks.filter((s) => s.total > 0).length
  if (monthsWithSpend === 0) return null

  const H = 140
  const names = new Map(categories.map((c) => [c.id as string | null, c.name]))
  names.set(null, 'Not sorted')
  const shown = [...new Set(stacks.flatMap((s) => s.parts.map((p) => p.id)))]
  const legend = [...categories].sort((a, b) => a.sort_order - b.sort_order).map((c) => c.id as string | null).concat([null]).filter((id) => shown.includes(id))

  return (
    <section className="rounded-3xl p-5 bg-card/60 border border-border/60" aria-label="Spending by month">
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-medium text-foreground">Spending by month</h2>
        {avg !== null && <span className="text-[11px] text-muted-foreground">Average {fmt(avg)}</span>}
      </div>
      <div className="mt-4 relative" style={{ height: H + 34 }}>
        <div className="absolute inset-x-0 top-0 border-t border-border/40" style={{ top: 0 }}>
          <span className="absolute -top-2 right-0 text-[9px] text-muted-foreground/50 bg-card px-0.5">{short(max)}</span>
        </div>
        {avg !== null && (
          <div className="absolute inset-x-0 border-t border-dashed border-foreground/30" style={{ top: H - (avg / max) * H }} aria-hidden="true" />
        )}
        <div className="absolute inset-x-0 top-0 flex items-end gap-2" style={{ height: H }}>
          {stacks.map((s) => {
            const isViewed = s.month === viewed
            return (
              <button key={s.month} type="button" onClick={() => onOpen(s.month)}
                aria-label={`${monthLabel(s.month)}: ${fmt(s.total)}`} aria-current={isViewed ? 'true' : undefined}
                disabled={s.month > current}
                className={cn('relative flex-1 h-full flex flex-col justify-end items-stretch group', !isViewed && 'opacity-70 hover:opacity-100')}>
                {s.total > 0 && (
                  <span className={cn('text-[9px] tabular-nums text-center mb-0.5', isViewed ? 'text-foreground' : 'text-muted-foreground/70')}>{short(s.total)}</span>
                )}
                <div className={cn('w-full rounded-md overflow-hidden flex flex-col-reverse', isViewed && 'ring-1 ring-foreground/40')}
                  style={{ height: `${(s.total / max) * 100}%`, minHeight: s.total > 0 ? 2 : 0 }}>
                  {s.parts.map((p) => (
                    <div key={p.id ?? 'none'} style={{ height: `${(p.amount / s.total) * 100}%`, backgroundColor: colors.get(p.id) }} />
                  ))}
                </div>
              </button>
            )
          })}
        </div>
        <div className="absolute inset-x-0 flex gap-2" style={{ top: H + 6 }}>
          {stacks.map((s) => (
            <span key={s.month} className={cn('flex-1 text-center text-[10px]', s.month === viewed ? 'text-foreground font-medium' : 'text-muted-foreground/60')}>{monthLabel(s.month)}</span>
          ))}
        </div>
      </div>
      <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
        {legend.map((id) => (
          <li key={id ?? 'none'} className="flex items-center gap-1 text-[10px] text-muted-foreground/80">
            <span className="w-2 h-2 rounded-sm" style={{ backgroundColor: colors.get(id) }} />{names.get(id)}
          </li>
        ))}
      </ul>
    </section>
  )
}
