import type { Commitment, Habit, HabitCompletion, Task } from '@/types'

// ─── Today ring ──────────────────────────────────────────────────────────────
// The ring answers "how much of today did I get done?" from three sources the
// app already has: today's commitments, essential habits, and tasks for today.
// It never stores a number of its own — it's always worked out from the data,
// so it can't drift out of sync.

export interface RingPart {
  done: number
  total: number
}

export interface DayRing {
  commitments: RingPart
  habits: RingPart
  tasks: RingPart
  done: number
  total: number
  /** 0–1 */
  progress: number
}

export const COMMITMENT_WEIGHT: Record<Commitment['status'], number> = {
  open: 0,
  done: 1,
  partial: 0.5,
  missed: 0,
}

export interface DayRingInput {
  today: string                      // local YYYY-MM-DD
  commitments: Commitment[]
  habits: Habit[]
  habitCompletionsToday: HabitCompletion[]
  activeTasks: Task[]
  tasksCompletedToday: number
}

/** Tasks that belong on today's plan: due today, or a hard deadline already past. */
export function isTaskForToday(task: Task, today: string): boolean {
  if (task.status !== 'active') return false
  const due = task.due_date?.slice(0, 10)
  if (!due) return false
  return due === today || (task.is_hard_deadline && due < today)
}

export function computeDayRing(input: DayRingInput): DayRing {
  const { today } = input

  const todays = input.commitments.filter((c) => c.due_date === today)
  const commitments: RingPart = {
    done: todays.reduce((sum, c) => sum + COMMITMENT_WEIGHT[c.status], 0),
    total: todays.length,
  }

  // Essential habits are the "must do daily" ones. If someone has no
  // essentials yet, count every active habit instead.
  const active = input.habits.filter((h) => h.active)
  const essentials = active.filter((h) => h.priority === 'essential')
  const ringHabits = essentials.length > 0 ? essentials : active
  const doneIds = new Set(
    input.habitCompletionsToday
      .filter((c) => c.completed_date === today)
      .map((c) => c.habit_id)
  )
  const habits: RingPart = {
    done: ringHabits.filter((h) => doneIds.has(h.id)).length,
    total: ringHabits.length,
  }

  const openToday = input.activeTasks.filter((t) => isTaskForToday(t, today)).length
  const completed = Math.max(0, input.tasksCompletedToday)
  const tasks: RingPart = { done: completed, total: completed + openToday }

  const done = commitments.done + habits.done + tasks.done
  const total = commitments.total + habits.total + tasks.total
  const progress = total > 0 ? Math.min(1, done / total) : 0

  return { commitments, habits, tasks, done, total, progress }
}

/** Has the user reached the point in the day where the evening check-in makes sense? */
export function isCheckinTime(now: Date, workEndTime?: string | null): boolean {
  const [h, m] = (workEndTime ?? '18:00').split(':').map(Number)
  const endMinutes = (Number.isFinite(h) ? h : 18) * 60 + (Number.isFinite(m) ? m : 0)
  // Never earlier than 4 PM, so a 9-to-1 shift doesn't prompt at lunch.
  const threshold = Math.max(endMinutes, 16 * 60)
  return now.getHours() * 60 + now.getMinutes() >= threshold
}
