import { addDays, format, startOfWeek } from 'date-fns'
import type { Commitment, DailyCheckin } from '@/types'
import { COMMITMENT_WEIGHT } from './ring'

// ─── Weekly review ───────────────────────────────────────────────────────────

export interface WeekRange {
  start: string   // Monday, YYYY-MM-DD
  end: string     // Sunday, YYYY-MM-DD
  days: string[]  // Mon..Sun
}

/** The Monday–Sunday week containing `date`, shifted by `offset` weeks. */
export function weekRange(date: Date, offset = 0): WeekRange {
  const monday = addDays(startOfWeek(date, { weekStartsOn: 1 }), offset * 7)
  const days = Array.from({ length: 7 }, (_, i) => format(addDays(monday, i), 'yyyy-MM-dd'))
  return { start: days[0], end: days[6], days }
}

export interface DayPoint {
  date: string
  energy: number | null
  focus: number | null
  motivation: number | null
  tasksDone: number
}

export interface WeekSummary {
  promised: number
  kept: number          // done + half of partial
  keptRate: number      // 0–1, 0 when nothing was promised
  byStatus: Record<Commitment['status'], Commitment[]>
  checkinDays: number
  averages: { energy: number | null; focus: number | null; motivation: number | null }
  lowestEnergy: { date: string; energy: number } | null
  topReason: { reason: string; count: number } | null
  tasksDone: number
  series: DayPoint[]
}

function avg(values: number[]): number | null {
  if (values.length === 0) return null
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10
}

export function summarizeWeek(
  range: WeekRange,
  commitments: Commitment[],
  checkins: DailyCheckin[],
  tasksDoneByDay: Record<string, number>,
): WeekSummary {
  const inWeek = commitments.filter((c) => c.due_date >= range.start && c.due_date <= range.end)
  const weekCheckins = checkins.filter((c) => c.checkin_date >= range.start && c.checkin_date <= range.end)

  const byStatus: WeekSummary['byStatus'] = { open: [], done: [], partial: [], missed: [] }
  for (const c of inWeek) byStatus[c.status].push(c)

  const kept = inWeek.reduce((sum, c) => sum + COMMITMENT_WEIGHT[c.status], 0)

  const reasonCounts = new Map<string, number>()
  for (const c of [...byStatus.partial, ...byStatus.missed]) {
    const r = c.reason?.trim()
    if (r) reasonCounts.set(r, (reasonCounts.get(r) ?? 0) + 1)
  }
  let topReason: WeekSummary['topReason'] = null
  for (const [reason, count] of Array.from(reasonCounts.entries())) {
    if (!topReason || count > topReason.count) topReason = { reason, count }
  }

  let lowestEnergy: WeekSummary['lowestEnergy'] = null
  for (const c of weekCheckins) {
    if (!lowestEnergy || c.energy < lowestEnergy.energy) lowestEnergy = { date: c.checkin_date, energy: c.energy }
  }

  const byDate = new Map(weekCheckins.map((c) => [c.checkin_date, c]))
  const series: DayPoint[] = range.days.map((date) => {
    const c = byDate.get(date)
    return {
      date,
      energy: c?.energy ?? null,
      focus: c?.focus ?? null,
      motivation: c?.motivation ?? null,
      tasksDone: tasksDoneByDay[date] ?? 0,
    }
  })

  return {
    promised: inWeek.length,
    kept,
    keptRate: inWeek.length > 0 ? kept / inWeek.length : 0,
    byStatus,
    checkinDays: weekCheckins.length,
    averages: {
      energy: avg(weekCheckins.map((c) => c.energy)),
      focus: avg(weekCheckins.map((c) => c.focus)),
      motivation: avg(weekCheckins.map((c) => c.motivation)),
    },
    lowestEnergy,
    topReason,
    tasksDone: series.reduce((sum, d) => sum + d.tasksDone, 0),
    series,
  }
}
