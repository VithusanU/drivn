'use client'

import { useEffect, useMemo } from 'react'
import Link from 'next/link'
import { CalendarClock } from 'lucide-react'
import { cn } from '@/lib/utils'
import { addDays, occurrences, todayIn, whenText } from '@/lib/money/bills'
import { useMoneyStore } from '@/stores/moneyStore'
import { useUserStore } from '@/stores/userStore'
import { enabledSections } from '@/lib/sections'

const fmt = (n: number) => n.toLocaleString('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 2 })

// Home's heads-up for money going out soon: bills that are late or due in
// the next 3 days. Nothing shows when none are, or when Money is off.
export default function BillsDueSoon({ today: todayProp }: { today?: string }) {
  const profile = useUserStore((s) => s.profile)
  const moneyOn = enabledSections(profile?.enabled_sections).includes('money')
  const { loaded, bills, settings } = useMoneyStore()
  const fetchMoney = useMoneyStore((s) => s.fetch)
  const markBillPaid = useMoneyStore((s) => s.markBillPaid)
  useEffect(() => { if (moneyOn && !loaded) fetchMoney() }, [moneyOn, loaded, fetchMoney])

  const today = todayProp ?? todayIn(Intl.DateTimeFormat().resolvedOptions().timeZone)
  const soon = useMemo(
    () => occurrences(bills, today, addDays(today, 3)).filter((o, i, all) => all.findIndex((x) => x.bill.id === o.bill.id) === i).slice(0, 3),
    [bills, today]
  )
  if (!moneyOn || !settings?.consent_at || soon.length === 0) return null

  return (
    <section aria-label="Bills due soon" data-section="money" className="mb-4 rounded-2xl border border-section/25 bg-card/60 px-3.5 py-3">
      <div className="flex items-center gap-2">
        <CalendarClock className="w-3.5 h-3.5 text-section" />
        <p className="flex-1 text-[10px] font-medium tracking-[0.12em] uppercase text-muted-foreground">Bills to pay</p>
        <Link href="/money" className="text-[11px] text-muted-foreground/60 hover:text-foreground/80">Money</Link>
      </div>
      <ul className="mt-2 space-y-1.5">
        {soon.map((o) => (
          <li key={o.bill.id} className="flex items-center gap-2 text-[13px]">
            <span className="flex-1 min-w-0 truncate text-foreground/85">{o.bill.name}</span>
            <span className={cn('text-[11px]', o.days < 0 ? 'text-destructive' : o.days <= 1 ? 'text-amber-400' : 'text-muted-foreground/70')}>
              {o.days < 0 ? `late, due ${whenText(o.days)}` : `due ${whenText(o.days)}`}
            </span>
            <span className="tabular-nums text-foreground/85">{fmt(o.bill.amount)}</span>
            {!o.bill.autopay && (
              <button type="button" aria-label={`Mark ${o.bill.name} paid`} onClick={() => markBillPaid(o.bill.id)}
                className="px-2 py-0.5 rounded-lg text-[11px] font-medium bg-section-tint text-section-ink">Paid</button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
