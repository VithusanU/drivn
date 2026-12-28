'use client'

import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { X, Check } from 'lucide-react'
import { format } from 'date-fns'
import { cn } from '@/lib/utils'
import { usePlanStore } from '@/stores/planStore'
import type { CommitmentStatus } from '@/types'

type Outcome = Exclude<CommitmentStatus, 'open'>

const SCALES: { key: 'energy' | 'focus' | 'motivation'; label: string; low: string; high: string }[] = [
  { key: 'energy', label: 'Energy', low: 'Drained', high: 'Charged' },
  { key: 'focus', label: 'Focus', low: 'Scattered', high: 'Locked in' },
  { key: 'motivation', label: 'Motivation', low: 'Flat', high: 'Fired up' },
]

const OUTCOMES: { value: Outcome; label: string; active: string }[] = [
  { value: 'done', label: 'Done', active: 'bg-drivn-green/15 border-drivn-green/50 text-drivn-green' },
  { value: 'partial', label: 'Partly', active: 'bg-amber-400/15 border-amber-400/50 text-amber-400' },
  { value: 'missed', label: 'Missed', active: 'bg-destructive/15 border-destructive/50 text-destructive' },
]

const REASONS = ['Ran out of time', 'Low energy', 'Plans changed', 'Forgot', 'Too big']

function parseLocal(date: string): Date {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d)
}

interface CheckInSheetProps {
  date: string
  onClose: () => void
}

export default function CheckInSheet({ date, onClose }: CheckInSheetProps) {
  const [mounted, setMounted] = useState(false)
  useEffect(() => { setMounted(true) }, [])

  const existing = usePlanStore((s) => s.getCheckin(date))
  const allCommitments = usePlanStore((s) => s.commitments)
  const checkIn = usePlanStore((s) => s.checkIn)

  // Ask about anything still open up to today, plus today's ones already
  // checked in (so an edit can change them).
  const commitments = useMemo(
    () => allCommitments.filter((c) => c.due_date <= date && (c.status === 'open' || c.due_date === date)),
    [allCommitments, date]
  )

  const [scores, setScores] = useState({
    energy: existing?.energy ?? 0,
    focus: existing?.focus ?? 0,
    motivation: existing?.motivation ?? 0,
  })
  const [outcomes, setOutcomes] = useState<Record<string, { status: Outcome | null; reason: string }>>(() =>
    Object.fromEntries(
      commitments.map((c) => [c.id, { status: c.status === 'open' ? null : c.status, reason: c.reason ?? '' }])
    )
  )
  const [note, setNote] = useState(existing?.note ?? '')
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)

  const scoresDone = scores.energy > 0 && scores.focus > 0 && scores.motivation > 0
  const outcomesDone = commitments.every((c) => outcomes[c.id]?.status)
  const canSave = scoresDone && outcomesDone && !saving

  const setOutcome = (id: string, status: Outcome) =>
    setOutcomes((prev) => ({ ...prev, [id]: { status, reason: prev[id]?.reason ?? '' } }))
  const setReason = (id: string, reason: string) =>
    setOutcomes((prev) => ({ ...prev, [id]: { status: prev[id]?.status ?? null, reason } }))

  const handleSave = async () => {
    if (!canSave) return
    setSaving(true)
    setFailed(false)
    const ok = await checkIn(date, {
      ...scores,
      note,
      outcomes: commitments.map((c) => ({
        id: c.id,
        status: outcomes[c.id].status as Outcome,
        reason: outcomes[c.id].reason,
      })),
    })
    setSaving(false)
    if (ok) onClose()
    else setFailed(true)
  }

  const sheet = (
    <div className="fixed inset-0 z-[100] flex items-end bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <motion.div
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 32 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Evening check-in"
        className={cn(
          'w-full max-w-md mx-auto max-h-[92vh] overflow-y-auto',
          'rounded-t-3xl bg-card border-t border-border',
          'px-5 pt-5 pb-32'
        )}
      >
        <div className="w-10 h-1 rounded-full bg-border mx-auto mb-5" />

        <div className="flex items-start justify-between mb-5">
          <div>
            <p className="text-[15px] font-medium text-foreground">Evening check-in</p>
            <p className="text-[11px] text-muted-foreground">
              {format(parseLocal(date), 'EEEE, MMM d')} · about 30 seconds
            </p>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg hover:bg-secondary transition-colors">
            <X className="w-4 h-4 text-muted-foreground" />
          </button>
        </div>

        {/* Scores */}
        <div className="space-y-4 mb-6">
          {SCALES.map(({ key, label, low, high }) => (
            <div key={key}>
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-[12px] font-medium text-foreground">{label}</p>
                <p className="text-[10px] text-muted-foreground/60">{low} → {high}</p>
              </div>
              <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label={label}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    role="radio"
                    aria-checked={scores[key] === n}
                    onClick={() => setScores((s) => ({ ...s, [key]: n }))}
                    className={cn(
                      'h-10 rounded-xl border text-[13px] font-medium transition-all',
                      scores[key] === n
                        ? 'bg-primary/15 border-primary/50 text-primary shadow-[0_0_12px_hsl(var(--primary)/0.25)]'
                        : scores[key] > n
                          ? 'bg-primary/5 border-primary/20 text-primary/70'
                          : 'border-border/60 text-muted-foreground hover:border-border'
                    )}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Commitments */}
        {commitments.length > 0 && (
          <div className="space-y-3 mb-6">
            <p className="text-[11px] font-medium tracking-[0.1em] uppercase text-muted-foreground/60">
              What you committed to
            </p>
            {commitments.map((c) => {
              const o = outcomes[c.id]
              const needsReason = o?.status === 'partial' || o?.status === 'missed'
              return (
                <div key={c.id} className="rounded-2xl border border-border/60 bg-background/40 p-3 space-y-2.5">
                  <div>
                    <p className="text-[13px] text-foreground leading-snug">{c.title}</p>
                    {c.due_date < date && (
                      <p className="text-[10px] text-amber-400/80 mt-0.5">From {format(parseLocal(c.due_date), 'EEE, MMM d')}</p>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {OUTCOMES.map(({ value, label, active }) => (
                      <button
                        key={value}
                        onClick={() => setOutcome(c.id, value)}
                        aria-pressed={o?.status === value}
                        className={cn(
                          'h-9 rounded-xl border text-[12px] font-medium transition-all',
                          o?.status === value ? active : 'border-border/60 text-muted-foreground hover:border-border'
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {needsReason && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-1.5">
                        {REASONS.map((r) => (
                          <button
                            key={r}
                            onClick={() => setReason(c.id, o.reason === r ? '' : r)}
                            className={cn(
                              'px-2.5 py-1 rounded-full border text-[11px] transition-all',
                              o.reason === r
                                ? 'bg-secondary border-border text-foreground'
                                : 'border-border/50 text-muted-foreground/70 hover:text-foreground'
                            )}
                          >
                            {r}
                          </button>
                        ))}
                      </div>
                      <input
                        value={o.reason}
                        onChange={(e) => setReason(c.id, e.target.value)}
                        maxLength={300}
                        placeholder="What got in the way? (optional)"
                        className="w-full h-9 px-3 rounded-xl bg-background/60 border border-border/60 text-[12px] text-foreground placeholder:text-muted-foreground/40 focus:outline-none focus:border-primary/50"
                      />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {/* Note */}
        <div className="mb-6">
          <p className="text-[11px] font-medium tracking-[0.1em] uppercase text-muted-foreground/60 mb-2">
            One line about today (optional)
          </p>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            rows={2}
            placeholder="Slept late, crushed the gym, long shift…"
            className="w-full px-3 py-2 rounded-xl bg-background/60 border border-border/60 text-[13px] text-foreground placeholder:text-muted-foreground/40 focus:outline-none focus:border-primary/50 resize-none"
          />
        </div>

        {failed && (
          <p className="text-[12px] text-destructive mb-3">Couldn&apos;t save your check-in. Please try again.</p>
        )}

        <button
          onClick={handleSave}
          disabled={!canSave}
          className={cn(
            'w-full h-12 rounded-2xl flex items-center justify-center gap-2 text-[14px] font-medium transition-all',
            canSave
              ? 'bg-primary text-primary-foreground shadow-[0_0_20px_hsl(var(--primary)/0.35)]'
              : 'bg-secondary text-muted-foreground/60'
          )}
        >
          <Check className="w-4 h-4" />
          {saving ? 'Saving…' : existing ? 'Update check-in' : 'Save check-in'}
        </button>
        {!scoresDone && (
          <p className="text-[11px] text-muted-foreground/50 text-center mt-2">Rate all three to save</p>
        )}
        {scoresDone && !outcomesDone && (
          <p className="text-[11px] text-muted-foreground/50 text-center mt-2">Mark each commitment to save</p>
        )}
      </motion.div>
    </div>
  )

  if (!mounted) return null
  return createPortal(sheet, document.body)
}
