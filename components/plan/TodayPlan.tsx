'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, Circle, Minus, Moon, Plus, X, ChevronRight, HardDrive } from 'lucide-react'
import { cn, getTodayISO } from '@/lib/utils'
import { computeDayRing, isCheckinTime } from '@/lib/plan/ring'
import { usePlanStore } from '@/stores/planStore'
import { useTaskStore } from '@/stores/taskStore'
import { useHabitStore } from '@/stores/habitStore'
import { useUserStore } from '@/stores/userStore'
import ProgressRing from './ProgressRing'
import CheckInSheet from './CheckInSheet'
import type { Commitment } from '@/types'

const SUGGESTED_MAX = 3

function StatusIcon({ status }: { status: Commitment['status'] }) {
  if (status === 'done') return <Check className="w-3.5 h-3.5 text-drivn-green" strokeWidth={2.5} />
  if (status === 'partial') return <Minus className="w-3.5 h-3.5 text-amber-400" strokeWidth={2.5} />
  if (status === 'missed') return <X className="w-3.5 h-3.5 text-destructive" strokeWidth={2.5} />
  return <Circle className="w-3.5 h-3.5 text-muted-foreground/40" />
}

function Part({ label, done, total, dot }: { label: string; done: number; total: number; dot: string }) {
  return (
    <div className="flex items-center gap-2 min-w-0">
      <span className={cn('w-1.5 h-1.5 rounded-full flex-shrink-0', dot)} />
      <span className="text-[12px] text-muted-foreground truncate">{label}</span>
      <span className="ml-auto text-[12px] font-medium text-foreground tabular-nums">
        {total === 0 ? '–' : `${Number.isInteger(done) ? done : done.toFixed(1)}/${total}`}
      </span>
    </div>
  )
}

export default function TodayPlan() {
  const today = getTodayISO()

  const hasFetched = usePlanStore((s) => s.hasFetched)
  const habitsFetched = useHabitStore((s) => s.hasFetched)
  const ready = hasFetched && habitsFetched
  const localMode = usePlanStore((s) => s.localMode)
  const commitments = usePlanStore((s) => s.commitments)
  const checkins = usePlanStore((s) => s.checkins)
  const tasksCompletedToday = usePlanStore((s) => s.tasksCompletedToday)
  const addCommitment = usePlanStore((s) => s.addCommitment)
  const removeCommitment = usePlanStore((s) => s.removeCommitment)
  const refreshTasksCompletedToday = usePlanStore((s) => s.refreshTasksCompletedToday)

  const tasks = useTaskStore((s) => s.tasks)
  const habits = useHabitStore((s) => s.habits)
  const completions = useHabitStore((s) => s.completions)
  const profile = useUserStore((s) => s.profile)

  const [draft, setDraft] = useState('')
  const [adding, setAdding] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)

  // A completed task leaves the task list, so when the list shrinks, re-count
  // today's completed tasks for the ring.
  const prevTaskCount = useRef(tasks.length)
  useEffect(() => {
    if (tasks.length < prevTaskCount.current) refreshTasksCompletedToday()
    prevTaskCount.current = tasks.length
  }, [tasks.length, refreshTasksCompletedToday])

  const ring = useMemo(
    () => computeDayRing({
      today,
      commitments,
      habits,
      habitCompletionsToday: completions,
      activeTasks: tasks,
      tasksCompletedToday,
    }),
    [today, commitments, habits, completions, tasks, tasksCompletedToday]
  )

  const todays = commitments.filter((c) => c.due_date === today)
  const carriedOver = commitments.filter((c) => c.status === 'open' && c.due_date < today)
  const todaysCheckin = checkins.find((c) => c.checkin_date === today) ?? null
  const evening = isCheckinTime(new Date(), profile?.work_end_time)
  const percent = Math.round(ring.progress * 100)

  const handleAdd = async () => {
    if (!draft.trim() || adding) return
    setAdding(true)
    const created = await addCommitment(draft)
    setAdding(false)
    if (created) setDraft('')
  }

  return (
    <section
      className={cn(
        'relative overflow-hidden rounded-3xl p-4 sm:p-5',
        'bg-card/60 backdrop-blur-xl border border-border/60',
        'shadow-[0_0_40px_-12px_hsl(var(--primary)/0.35)]'
      )}
    >
      {/* soft glow */}
      <div className="pointer-events-none absolute -top-16 -right-16 w-48 h-48 rounded-full bg-primary/10 blur-3xl" />

      <div className="relative flex items-center justify-between mb-4">
        <p className="text-[10px] font-medium tracking-[0.12em] uppercase text-muted-foreground">
          Today&apos;s plan
        </p>
        <Link
          href="/review"
          className="flex items-center gap-0.5 text-[11px] text-muted-foreground hover:text-foreground transition-colors"
        >
          Weekly review <ChevronRight className="w-3 h-3" />
        </Link>
      </div>

      <div className="relative flex flex-col lg:flex-row gap-5">
        {/* Ring + parts */}
        <div className="flex items-center gap-5 lg:w-[46%]">
          <ProgressRing progress={ready ? ring.progress : 0}>
            <span className="text-[24px] font-semibold text-foreground leading-none tabular-nums">
              {!ready ? '…' : ring.total === 0 ? '–' : `${percent}%`}
            </span>
            <span className="text-[10px] text-muted-foreground mt-1">
              {!ready ? 'loading' : ring.total === 0 ? 'nothing yet' : percent >= 100 ? 'day done' : 'of today'}
            </span>
          </ProgressRing>
          <div className={cn('flex-1 min-w-0 space-y-2 transition-opacity', !ready && 'opacity-40')}>
            <Part label="Commitments" done={ring.commitments.done} total={ring.commitments.total} dot="bg-primary" />
            <Part label={habits.some((h) => h.active && h.priority === 'essential') ? 'Must-do habits' : 'Habits'} done={ring.habits.done} total={ring.habits.total} dot="bg-drivn-green" />
            <Part label="Tasks" done={ring.tasks.done} total={ring.tasks.total} dot="bg-amber-400" />
          </div>
        </div>

        {/* Commitments */}
        <div className="flex-1 min-w-0">
          <p className="text-[12px] font-medium text-foreground mb-2">
            Today I will…
          </p>

          <ul className="space-y-1.5 mb-2">
            <AnimatePresence initial={false}>
              {todays.map((c) => (
                <motion.li
                  key={c.id}
                  layout
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, height: 0 }}
                  className="group flex items-center gap-2.5 px-3 py-2 rounded-xl bg-background/40 border border-border/50"
                >
                  <StatusIcon status={c.status} />
                  <span
                    className={cn(
                      'flex-1 min-w-0 text-[13px] truncate',
                      c.status === 'done' ? 'text-muted-foreground line-through' : 'text-foreground'
                    )}
                  >
                    {c.title}
                  </span>
                  {c.status === 'open' && (
                    <button
                      onClick={() => removeCommitment(c.id)}
                      aria-label={`Remove ${c.title}`}
                      className="p-0.5 rounded text-muted-foreground/40 hover:text-foreground sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>

          {todays.length === 0 && (
            <p className="text-[12px] text-muted-foreground/60 mb-2">
              Pick up to {SUGGESTED_MAX} things that would make today a win.
            </p>
          )}

          <div className="flex items-center gap-2">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleAdd() }}
              maxLength={200}
              disabled={!hasFetched}
              placeholder={todays.length >= SUGGESTED_MAX ? 'Add one more (keep it small)' : 'e.g. Finish the report draft'}
              aria-label="Add a commitment for today"
              className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-background/60 border border-border/60 text-[13px] text-foreground placeholder:text-muted-foreground/40 focus:outline-none focus:border-primary/50 disabled:opacity-50"
            />
            <button
              onClick={handleAdd}
              disabled={!draft.trim() || adding}
              aria-label="Add commitment"
              className="h-9 w-9 flex items-center justify-center rounded-xl bg-primary/15 text-primary disabled:opacity-40 transition-opacity"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Check-in */}
      <div className="relative mt-4">
        {todaysCheckin ? (
          <button
            onClick={() => setSheetOpen(true)}
            className="w-full flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-drivn-green/25 bg-drivn-green/5 text-left"
          >
            <Check className="w-3.5 h-3.5 text-drivn-green flex-shrink-0" />
            <span className="flex-1 text-[12px] text-muted-foreground">
              Checked in · energy {todaysCheckin.energy} · focus {todaysCheckin.focus} · motivation {todaysCheckin.motivation}
            </span>
            <span className="text-[11px] text-muted-foreground/60">Edit</span>
          </button>
        ) : evening || carriedOver.length > 0 ? (
          <button
            onClick={() => setSheetOpen(true)}
            className="w-full flex items-center justify-center gap-2 h-11 rounded-2xl bg-primary text-primary-foreground text-[13px] font-medium shadow-[0_0_20px_hsl(var(--primary)/0.35)]"
          >
            <Moon className="w-4 h-4" />
            {carriedOver.length > 0 && !evening
              ? `Check in on ${carriedOver.length} from before`
              : 'Evening check-in · 30 seconds'}
          </button>
        ) : (
          <button
            onClick={() => setSheetOpen(true)}
            className="flex items-center gap-1.5 text-[11px] text-muted-foreground/60 hover:text-foreground transition-colors"
          >
            <Moon className="w-3 h-3" /> Check in tonight
          </button>
        )}
      </div>

      {localMode && (
        <p className="relative mt-3 flex items-center gap-1.5 text-[10px] text-muted-foreground/50">
          <HardDrive className="w-3 h-3" />
          Saved on this device for now, until the database update is applied.
        </p>
      )}

      {sheetOpen && <CheckInSheet date={today} onClose={() => setSheetOpen(false)} />}
    </section>
  )
}
