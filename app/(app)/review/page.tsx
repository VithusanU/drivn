'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { format } from 'date-fns'
import { ChevronLeft, ChevronRight, Check, Minus, X, Circle, Plus, HardDrive } from 'lucide-react'
import { cn } from '@/lib/utils'
import { weekRange, summarizeWeek } from '@/lib/plan/week'
import { usePlanStore, type PlanRangeData } from '@/stores/planStore'
import { Analytics } from '@/lib/analytics'
import ProgressRing from '@/components/plan/ProgressRing'
import StatsView from '@/components/review/StatsView'
import ShareRecap from '@/components/plan/ShareRecap'
import { useUserStore } from '@/stores/userStore'
import { useMoneyStore } from '@/stores/moneyStore'
import type { Commitment } from '@/types'

function parseLocal(date: string): Date {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d)
}

const STATUS_META: Record<Commitment['status'], { label: string; icon: React.ReactNode }> = {
  done: { label: 'Kept', icon: <Check className="w-3.5 h-3.5 text-drivn-green" strokeWidth={2.5} /> },
  partial: { label: 'Partly', icon: <Minus className="w-3.5 h-3.5 text-amber-400" strokeWidth={2.5} /> },
  missed: { label: 'Missed', icon: <X className="w-3.5 h-3.5 text-destructive" strokeWidth={2.5} /> },
  open: { label: 'Not checked in', icon: <Circle className="w-3.5 h-3.5 text-muted-foreground/40" /> },
}

const BAR_COLORS = {
  energy: 'bg-amber-400',
  focus: 'bg-primary',
  motivation: 'bg-drivn-green',
} as const

export default function ReviewPage() {
  // "Weekly review" is the week's commitments; "Stats" is what used to be Summary.
  const [view, setView] = useState<'week' | 'all'>('week')
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('view') === 'all') setView('all')
  }, [])
  const chooseView = (v: 'week' | 'all') => {
    setView(v)
    window.history.replaceState(null, '', v === 'all' ? '/review?view=all' : '/review')
  }
  const [offset, setOffset] = useState(0)
  const [data, setData] = useState<PlanRangeData | null>(null)
  const [loading, setLoading] = useState(true)

  const hasFetched = usePlanStore((s) => s.hasFetched)
  const localMode = usePlanStore((s) => s.localMode)
  const storeCommitments = usePlanStore((s) => s.commitments)
  const fetchPlan = usePlanStore((s) => s.fetchPlan)
  const fetchRange = usePlanStore((s) => s.fetchRange)
  const addCommitment = usePlanStore((s) => s.addCommitment)
  const removeCommitment = usePlanStore((s) => s.removeCommitment)

  const streak = useUserStore((st) => st.streak?.current_streak ?? 0)
  const spentBetween = useMoneyStore((st) => st.spentBetween)
  const [spent, setSpent] = useState<number | null>(null)
  const range = useMemo(() => weekRange(new Date(), offset), [offset])
  const nextWeek = useMemo(() => weekRange(new Date(), 1), [])

  const load = useCallback(async () => {
    setLoading(true)
    if (!usePlanStore.getState().hasFetched) await fetchPlan()
    const result = await fetchRange(range.start, range.end)
    setData(result)
    setLoading(false)
  }, [fetchPlan, fetchRange, range.start, range.end])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    let live = true
    spentBetween(range.start, range.end).then((v) => { if (live) setSpent(v) }).catch(() => {})
    return () => { live = false }
  }, [spentBetween, range.start, range.end])
  useEffect(() => { Analytics.weeklyReviewViewed(offset) }, [offset])

  const summary = useMemo(
    () => (data ? summarizeWeek(range, data.commitments, data.checkins, data.tasksDoneByDay) : null),
    [data, range]
  )

  // Next week's commitments come from the store so adds show up straight away.
  const upcoming = storeCommitments.filter((c) => c.due_date >= nextWeek.start && c.due_date <= nextWeek.end)
  const [draft, setDraft] = useState('')
  const [draftDay, setDraftDay] = useState(nextWeek.start)
  const [adding, setAdding] = useState(false)

  const handleAdd = async () => {
    if (!draft.trim() || adding) return
    setAdding(true)
    const created = await addCommitment(draft, draftDay)
    setAdding(false)
    if (created) setDraft('')
  }

  const weekLabel = `${format(parseLocal(range.start), 'MMM d')} – ${format(parseLocal(range.end), 'MMM d')}`
  const keptPct = summary ? Math.round(summary.keptRate * 100) : 0

  return (
    <div className="px-4 pt-6 pb-28 space-y-6">
      {/* Header */}
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-medium text-foreground">Review</h1>
          <p className="text-[13px] text-muted-foreground mt-1">
            {view === 'week' ? 'What you promised, what you did' : 'Your activity over time'}
          </p>
        </div>
        <div className={cn('flex items-center gap-1', view !== 'week' && 'invisible')}>
          <button
            onClick={() => setOffset((o) => o - 1)}
            aria-label="Previous week"
            className="p-1.5 rounded-lg hover:bg-secondary transition-colors"
          >
            <ChevronLeft className="w-4 h-4 text-muted-foreground" />
          </button>
          <span className="text-[12px] text-muted-foreground tabular-nums min-w-[96px] text-center">
            {offset === 0 ? 'This week' : offset === -1 ? 'Last week' : weekLabel}
          </span>
          <button
            onClick={() => setOffset((o) => Math.min(0, o + 1))}
            disabled={offset === 0}
            aria-label="Next week"
            className="p-1.5 rounded-lg hover:bg-secondary transition-colors disabled:opacity-30"
          >
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          </button>
        </div>
      </div>

      <div className="flex rounded-xl border border-border bg-secondary p-0.5 gap-0.5 w-fit" role="tablist" aria-label="Review view">
        {([['week', 'Weekly review'], ['all', 'Stats']] as const).map(([v, label]) => (
          <button
            key={v}
            role="tab"
            aria-selected={view === v}
            onClick={() => chooseView(v)}
            className={cn(
              'px-3.5 py-1.5 rounded-lg text-[12px] font-medium transition-colors',
              view === v ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {view === 'all' ? (
        <StatsView />
      ) : (
        <>
          {localMode && (
            <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground/60">
              <HardDrive className="w-3 h-3" />
              Commitments and check-ins are saved on this device for now, until the database update is applied.
            </p>
          )}

          {loading || !summary || !hasFetched ? (
            <div className="h-40 rounded-3xl bg-card/40 border border-border/40 animate-pulse" />
          ) : (
            <>
              {/* Share a picture of the week's numbers */}
              <div className="flex justify-end -mb-3">
                <ShareRecap range={range} summary={summary} streak={offset === 0 ? streak : 0} />
              </div>

              {/* Headline numbers */}
              <section className="rounded-3xl p-5 bg-card/60 backdrop-blur-xl border border-border/60 shadow-[0_0_40px_-12px_hsl(var(--primary)/0.35)]">
                <div className="flex items-center gap-5">
                  <ProgressRing progress={summary.keptRate} size={104}>
                    <span className="text-[22px] font-semibold text-foreground leading-none tabular-nums">
                      {summary.promised === 0 ? '–' : `${keptPct}%`}
                    </span>
                    <span className="text-[10px] text-muted-foreground mt-1">kept</span>
                  </ProgressRing>
                  <div className="grid grid-cols-1 gap-2 flex-1 min-w-0">
                    <p className="text-[13px] text-foreground">
                      <span className="font-medium tabular-nums">{summary.kept % 1 === 0 ? summary.kept : summary.kept.toFixed(1)}</span>
                      <span className="text-muted-foreground"> of {summary.promised} commitments kept</span>
                    </p>
                    <p className="text-[13px] text-foreground">
                      <span className="font-medium tabular-nums">{summary.checkinDays}</span>
                      <span className="text-muted-foreground"> of 7 evenings checked in</span>
                    </p>
                    <p className="text-[13px] text-foreground">
                      <span className="font-medium tabular-nums">{summary.tasksDone}</span>
                      <span className="text-muted-foreground"> {summary.tasksDone === 1 ? "task" : "tasks"} done</span>
                    </p>
                    {spent !== null && (
                      <p className="text-[13px]">
                        <span className="font-medium tabular-nums">{spent.toLocaleString('en-CA', { style: 'currency', currency: 'CAD' })}</span>
                        <span className="text-muted-foreground"> spent</span>
                      </p>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground/60 mt-3">{weekLabel}</p>
              </section>

              {/* Patterns */}
              {(summary.lowestEnergy || summary.topReason || summary.averages.energy !== null) && (
                <section className="space-y-2">
                  <p className="text-[10px] font-medium tracking-[0.12em] uppercase text-muted-foreground">Patterns</p>
                  <ul className="space-y-1.5">
                    {summary.averages.energy !== null && (
                      <li className="text-[13px] text-foreground">
                        Average energy {summary.averages.energy}, focus {summary.averages.focus}, motivation {summary.averages.motivation} out of 5.
                      </li>
                    )}
                    {summary.lowestEnergy && summary.checkinDays > 1 && (
                      <li className="text-[13px] text-foreground">
                        Your lowest-energy day was {format(parseLocal(summary.lowestEnergy.date), 'EEEE')} ({summary.lowestEnergy.energy}/5).
                      </li>
                    )}
                    {summary.topReason && (
                      <li className="text-[13px] text-foreground">
                        The most common thing in the way: “{summary.topReason.reason}”
                        {summary.topReason.count > 1 ? ` (${summary.topReason.count} times)` : ''}.
                      </li>
                    )}
                  </ul>
                </section>
              )}

              {/* Daily chart */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-medium tracking-[0.12em] uppercase text-muted-foreground">Each evening</p>
                  <div className="flex items-center gap-3">
                    {(['energy', 'focus', 'motivation'] as const).map((k) => (
                      <span key={k} className="flex items-center gap-1 text-[10px] text-muted-foreground capitalize">
                        <span className={cn('w-1.5 h-1.5 rounded-full', BAR_COLORS[k])} /> {k}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-7 gap-2 rounded-2xl p-3 bg-card/50 border border-border/50">
                  {summary.series.map((d) => (
                    <div key={d.date} className="flex flex-col items-center gap-1.5">
                      <div className="h-20 w-full flex items-end justify-center gap-[3px]" aria-label={`${format(parseLocal(d.date), 'EEEE')}: energy ${d.energy ?? 'none'}, focus ${d.focus ?? 'none'}, motivation ${d.motivation ?? 'none'}`}>
                        {(['energy', 'focus', 'motivation'] as const).map((k) => (
                          <div
                            key={k}
                            className={cn('w-1.5 rounded-full', d[k] ? BAR_COLORS[k] : 'bg-border/50')}
                            style={{ height: d[k] ? `${(d[k]! / 5) * 100}%` : '6%' }}
                          />
                        ))}
                      </div>
                      <span className="text-[10px] text-muted-foreground">{format(parseLocal(d.date), 'EEEEE')}</span>
                      <span className="text-[9px] text-muted-foreground/50 tabular-nums">{d.tasksDone > 0 ? `${d.tasksDone}✓` : ''}</span>
                    </div>
                  ))}
                </div>
              </section>

              {/* Commitments by outcome */}
              <section className="space-y-3">
                <p className="text-[10px] font-medium tracking-[0.12em] uppercase text-muted-foreground">What you promised</p>
                {summary.promised === 0 ? (
                  <p className="text-[13px] text-muted-foreground/70">
                    No commitments this week. Add a few for next week below.
                  </p>
                ) : (
                  (['done', 'partial', 'missed', 'open'] as const).map((status) =>
                    summary.byStatus[status].length > 0 ? (
                      <div key={status} className="space-y-1.5">
                        <p className="text-[11px] text-muted-foreground">
                          {STATUS_META[status].label} · {summary.byStatus[status].length}
                        </p>
                        {summary.byStatus[status].map((c) => (
                          <div key={c.id} className="flex items-start gap-2.5 px-3 py-2 rounded-xl bg-card/50 border border-border/50">
                            <span className="mt-0.5">{STATUS_META[status].icon}</span>
                            <div className="flex-1 min-w-0">
                              <p className="text-[13px] text-foreground">{c.title}</p>
                              <p className="text-[10px] text-muted-foreground/60">
                                {format(parseLocal(c.due_date), 'EEE, MMM d')}
                                {c.reason ? ` · ${c.reason}` : ''}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : null
                  )
                )}
              </section>
        </>
      )}

      {/* Plan next week */}
      {offset === 0 && (
        <section className="space-y-3 rounded-3xl p-4 bg-card/60 border border-border/60">
          <div>
            <p className="text-[14px] font-medium text-foreground">Next week I will…</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {format(parseLocal(nextWeek.start), 'MMM d')} – {format(parseLocal(nextWeek.end), 'MMM d')}. A few that matter beat a long list.
            </p>
          </div>

          {upcoming.length > 0 && (
            <ul className="space-y-1.5">
              {upcoming.map((c) => (
                <li key={c.id} className="group flex items-center gap-2.5 px-3 py-2 rounded-xl bg-background/40 border border-border/50">
                  <span className="text-[10px] font-medium text-muted-foreground w-8">{format(parseLocal(c.due_date), 'EEE')}</span>
                  <span className="flex-1 min-w-0 text-[13px] text-foreground truncate">{c.title}</span>
                  <button
                    onClick={() => removeCommitment(c.id)}
                    aria-label={`Remove ${c.title}`}
                    className="p-0.5 text-muted-foreground/40 hover:text-foreground"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="flex gap-1 overflow-x-auto pb-0.5" role="radiogroup" aria-label="Day">
            {nextWeek.days.map((day) => (
              <button
                key={day}
                role="radio"
                aria-checked={draftDay === day}
                onClick={() => setDraftDay(day)}
                className={cn(
                  'flex-1 min-w-[40px] py-1.5 rounded-lg border text-[11px] font-medium transition-all',
                  draftDay === day
                    ? 'bg-primary/15 border-primary/50 text-primary'
                    : 'border-border/50 text-muted-foreground hover:border-border'
                )}
              >
                {format(parseLocal(day), 'EEE')}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleAdd() }}
              maxLength={200}
              disabled={!hasFetched}
              placeholder="e.g. Gym before work"
              aria-label="Add a commitment for next week"
              className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-background/60 border border-border/60 text-[13px] text-foreground placeholder:text-muted-foreground/40 focus:outline-none focus:border-primary/50"
            />
            <button
              onClick={handleAdd}
              disabled={!draft.trim() || adding}
              aria-label="Add commitment"
              className="h-9 w-9 flex items-center justify-center rounded-xl bg-primary/15 text-primary disabled:opacity-40"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </section>
      )}
        </>
      )}
    </div>
  )
}
