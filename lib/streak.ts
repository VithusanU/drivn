// user_streaks is only written when something gets done, so its numbers go
// stale on quiet days: a 6-day streak from last week still reads 6, and
// "tasks done today" still shows last Tuesday's count. The database stamps
// last_completion_date with its own date (UTC), so compare in UTC too.

type StreakRow = {
  current_streak?: number | null
  last_completion_date?: string | null
  tasks_completed_today?: number | null
}

function utcDay(offsetDays: number, now: Date): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offsetDays))
  return d.toISOString().slice(0, 10)
}

/** The streak as it stands now: 0 once a whole day has passed with nothing done. */
export function liveStreak(row: StreakRow | null | undefined, now: Date = new Date()): number {
  if (!row?.last_completion_date) return 0
  const last = row.last_completion_date.slice(0, 10)
  return last >= utcDay(-1, now) ? Math.max(0, row.current_streak ?? 0) : 0
}

/** Bring a stored streak row up to date for display. */
export function withLiveStreak<T extends StreakRow>(row: T, now: Date = new Date()): T {
  const last = row.last_completion_date?.slice(0, 10) ?? null
  return {
    ...row,
    current_streak: liveStreak(row, now),
    tasks_completed_today: last === utcDay(0, now) ? row.tasks_completed_today ?? 0 : 0,
  }
}

export function dayLabel(n: number): string {
  return `${n} ${n === 1 ? 'day' : 'days'}`
}
