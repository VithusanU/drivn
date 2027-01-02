'use client'

import { useMemo } from 'react'
import { cn } from '@/lib/utils'
import { breakdown } from '@/lib/money/charts'
import type { MoneyCategory, MoneyTxn } from '@/lib/money/budget'

const fmt = (n: number) => n.toLocaleString('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 })

// Where this month's money went: one strip showing each category's share,
// then a ranked bar per category. Tapping a category shows only its
// purchases below; tapping it again shows all of them.
export default function SpendingBreakdown({
  transactions, categories, colors, selected, onSelect,
}: {
  transactions: MoneyTxn[]
  categories: MoneyCategory[]
  colors: Map<string | null, string>
  selected: string | null | undefined // undefined: nothing picked
  onSelect: (id: string | null | undefined) => void
}) {
  const { total, slices } = useMemo(() => breakdown(transactions, categories), [transactions, categories])
  if (slices.length === 0) return null
  const top = slices[0].amount

  return (
    <section className="rounded-3xl p-5 bg-card/60 border border-border/60" aria-label="Where your money went">
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-medium text-foreground">Where it went</h2>
        <span className="text-[12px] tabular-nums text-muted-foreground">{fmt(total)}</span>
      </div>
      <div className="mt-3 flex h-2.5 rounded-full overflow-hidden bg-secondary" aria-hidden="true">
        {slices.map((s) => (
          <div key={s.id ?? 'none'} style={{ width: `${s.share * 100}%`, backgroundColor: colors.get(s.id) }}
            className={cn('h-full', selected !== undefined && selected !== s.id && 'opacity-30')} />
        ))}
      </div>
      <ul className="mt-4 space-y-2.5">
        {slices.map((s) => {
          const on = selected === s.id
          const dim = selected !== undefined && !on
          return (
            <li key={s.id ?? 'none'}>
              <button type="button" onClick={() => onSelect(on ? undefined : s.id)} aria-pressed={on}
                aria-label={`${s.name}, ${fmt(s.amount)}, ${Math.round(s.share * 100)}%`}
                className={cn('w-full text-left', dim && 'opacity-40')}>
                <div className="flex items-center gap-2 text-[13px]">
                  <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: colors.get(s.id) }} />
                  <span className={cn('flex-1 truncate', on ? 'text-foreground font-medium' : 'text-foreground/80')}>{s.name}</span>
                  <span className="text-[11px] tabular-nums text-muted-foreground/70 w-9 text-right">{Math.round(s.share * 100)}%</span>
                  <span className="tabular-nums text-foreground/85 w-16 text-right">{fmt(s.amount)}</span>
                </div>
                <div className="mt-1 ml-[18px] h-1.5 rounded-full bg-secondary/60">
                  <div className="h-full rounded-full" style={{ width: `${Math.max(2, (s.amount / top) * 100)}%`, backgroundColor: colors.get(s.id) }} />
                </div>
              </button>
            </li>
          )
        })}
      </ul>
      {selected !== undefined && (
        <p className="mt-3 text-[11px] text-muted-foreground/60">Showing {slices.find((s) => s.id === selected)?.name ?? 'this category'} purchases below. Tap it again to see all.</p>
      )}
    </section>
  )
}
