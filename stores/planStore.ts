'use client'

import { create } from 'zustand'
import { addDays, format } from 'date-fns'
import { createClient } from '@/lib/supabase/client'
import { getTodayISO } from '@/lib/utils'
import { Analytics } from '@/lib/analytics'
import type { CheckinInput, Commitment, DailyCheckin } from '@/types'

// ─── Plan loop store ─────────────────────────────────────────────────────────
// Commitments ("I will X by <day>") and the evening check-in.
//
// Device fallback: until migration 025 has been run on a database, the two
// tables don't exist. Rather than break the home screen, the store notices
// the "missing table" error once, switches to `localMode`, and keeps the
// user's commitments and check-ins in this browser's localStorage instead.
// That keeps a preview deploy fully usable without touching the live schema.

const LOCAL_KEY_PREFIX = 'drivn:plan:'
const FETCH_BACK_DAYS = 14
const FETCH_AHEAD_DAYS = 14
// Re-fetching on every tab focus adds database reads for little gain, so a
// refocus only re-fetches once the data is this old (or a new day started).
const STALE_AFTER_MS = 5 * 60 * 1000

interface LocalPlanData {
  commitments: Commitment[]
  checkins: DailyCheckin[]
}

function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false
  if (error.code === 'PGRST205' || error.code === '42P01') return true
  return /does not exist|schema cache/i.test(error.message ?? '')
}

function readLocal(userId: string): LocalPlanData {
  if (typeof window === 'undefined') return { commitments: [], checkins: [] }
  try {
    const raw = localStorage.getItem(LOCAL_KEY_PREFIX + userId)
    if (!raw) return { commitments: [], checkins: [] }
    const parsed = JSON.parse(raw) as Partial<LocalPlanData>
    return { commitments: parsed.commitments ?? [], checkins: parsed.checkins ?? [] }
  } catch {
    return { commitments: [], checkins: [] }
  }
}

function writeLocal(userId: string, data: LocalPlanData) {
  try {
    localStorage.setItem(LOCAL_KEY_PREFIX + userId, JSON.stringify(data))
  } catch {
    // Storage full or blocked — nothing sensible to do beyond keeping state in memory.
  }
}

function localId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `local-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function sortCommitments(list: Commitment[]): Commitment[] {
  return [...list].sort((a, b) =>
    a.due_date === b.due_date ? a.created_at.localeCompare(b.created_at) : a.due_date.localeCompare(b.due_date)
  )
}

export interface PlanRangeData {
  commitments: Commitment[]
  checkins: DailyCheckin[]
  tasksDoneByDay: Record<string, number>
}

interface PlanStore {
  userId: string | null
  commitments: Commitment[]
  checkins: DailyCheckin[]
  tasksCompletedToday: number
  localMode: boolean
  hasFetched: boolean
  lastFetchedAt: number
  lastFetchedDay: string | null

  fetchPlan: () => Promise<void>
  /** Re-fetch only when the data is older than a few minutes or the day changed. */
  fetchPlanIfStale: () => Promise<void>
  refreshTasksCompletedToday: () => Promise<void>
  addCommitment: (title: string, dueDate?: string) => Promise<Commitment | null>
  removeCommitment: (id: string) => Promise<void>
  checkIn: (date: string, input: CheckinInput) => Promise<boolean>
  fetchRange: (start: string, end: string) => Promise<PlanRangeData>

  getCheckin: (date: string) => DailyCheckin | null
  /** Open commitments due on or before `date` — what the check-in asks about. */
  getOpenCommitments: (date: string) => Commitment[]
}

async function countTasksCompletedSince(sinceISO: string): Promise<number> {
  const supabase = createClient()
  const { count } = await supabase
    .from('tasks')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'completed')
    .gte('completed_at', sinceISO)
  return count ?? 0
}

function startOfLocalDayISO(): string {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d.toISOString()
}

export const usePlanStore = create<PlanStore>((set, get) => ({
  userId: null,
  commitments: [],
  checkins: [],
  tasksCompletedToday: 0,
  localMode: false,
  hasFetched: false,
  lastFetchedAt: 0,
  lastFetchedDay: null,

  fetchPlanIfStale: async () => {
    const { lastFetchedAt, lastFetchedDay } = get()
    if (Date.now() - lastFetchedAt < STALE_AFTER_MS && lastFetchedDay === getTodayISO()) return
    await get().fetchPlan()
  },

  fetchPlan: async () => {
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return

    const from = format(addDays(new Date(), -FETCH_BACK_DAYS), 'yyyy-MM-dd')
    const to = format(addDays(new Date(), FETCH_AHEAD_DAYS), 'yyyy-MM-dd')

    const [cRes, kRes, tasksDone] = await Promise.all([
      supabase.from('commitments').select('*').gte('due_date', from).lte('due_date', to),
      supabase.from('daily_checkins').select('*').gte('checkin_date', from).lte('checkin_date', to),
      countTasksCompletedSince(startOfLocalDayISO()).catch(() => 0),
    ])

    if (isMissingTable(cRes.error) || isMissingTable(kRes.error)) {
      const local = readLocal(user.id)
      set({
        userId: user.id,
        localMode: true,
        commitments: sortCommitments(local.commitments),
        checkins: local.checkins,
        tasksCompletedToday: tasksDone,
        hasFetched: true,
        lastFetchedAt: Date.now(),
        lastFetchedDay: getTodayISO(),
      })
      return
    }

    set({
      userId: user.id,
      localMode: false,
      commitments: sortCommitments((cRes.data ?? []) as Commitment[]),
      checkins: (kRes.data ?? []) as DailyCheckin[],
      tasksCompletedToday: tasksDone,
      hasFetched: true,
      lastFetchedAt: Date.now(),
      lastFetchedDay: getTodayISO(),
    })
  },

  refreshTasksCompletedToday: async () => {
    try {
      const n = await countTasksCompletedSince(startOfLocalDayISO())
      set({ tasksCompletedToday: n })
    } catch {
      // keep the last known count
    }
  },

  addCommitment: async (title, dueDate) => {
    const clean = title.trim().slice(0, 200)
    if (!clean) return null
    const { userId, localMode } = get()
    if (!userId) return null
    const due = dueDate ?? getTodayISO()
    const now = new Date().toISOString()

    if (localMode) {
      const commitment: Commitment = {
        id: localId(), user_id: userId, title: clean, due_date: due, status: 'open',
        reason: null, checked_in_at: null, created_at: now, updated_at: now,
      }
      const next = sortCommitments([...get().commitments, commitment])
      set({ commitments: next })
      writeLocal(userId, { commitments: next, checkins: get().checkins })
      Analytics.commitmentCreated(due === getTodayISO() ? 'today' : 'later')
      return commitment
    }

    const supabase = createClient()
    const { data, error } = await supabase
      .from('commitments')
      .insert({ user_id: userId, title: clean, due_date: due })
      .select()
      .single()
    if (error || !data) return null
    set((s) => ({ commitments: sortCommitments([...s.commitments, data as Commitment]) }))
    Analytics.commitmentCreated(due === getTodayISO() ? 'today' : 'later')
    return data as Commitment
  },

  removeCommitment: async (id) => {
    const { userId, localMode } = get()
    if (!userId) return
    const next = get().commitments.filter((c) => c.id !== id)
    set({ commitments: next })
    if (localMode) {
      writeLocal(userId, { commitments: next, checkins: get().checkins })
      return
    }
    const supabase = createClient()
    await supabase.from('commitments').delete().eq('id', id)
  },

  checkIn: async (date, input) => {
    const { userId, localMode } = get()
    if (!userId) return false
    const now = new Date().toISOString()
    const clamp = (n: number) => Math.min(5, Math.max(1, Math.round(n)))
    const note = input.note?.trim() ? input.note.trim().slice(0, 500) : null
    const scores = { energy: clamp(input.energy), focus: clamp(input.focus), motivation: clamp(input.motivation) }
    const outcomes = new Map(input.outcomes.map((o) => [o.id, o]))

    const applyOutcomes = (list: Commitment[]) =>
      list.map((c) => {
        const o = outcomes.get(c.id)
        if (!o) return c
        return {
          ...c,
          status: o.status,
          reason: o.status === 'done' ? null : (o.reason?.trim().slice(0, 300) || null),
          checked_in_at: now,
          updated_at: now,
        }
      })

    if (localMode) {
      const existing = get().checkins.find((c) => c.checkin_date === date)
      const checkin: DailyCheckin = {
        id: existing?.id ?? localId(), user_id: userId, checkin_date: date, ...scores, note,
        created_at: existing?.created_at ?? now, updated_at: now,
      }
      const checkins = [...get().checkins.filter((c) => c.checkin_date !== date), checkin]
      const commitments = applyOutcomes(get().commitments)
      set({ checkins, commitments })
      writeLocal(userId, { commitments, checkins })
      Analytics.checkinCompleted(input.outcomes.length)
      return true
    }

    const supabase = createClient()
    const { data, error } = await supabase
      .from('daily_checkins')
      .upsert({ user_id: userId, checkin_date: date, ...scores, note }, { onConflict: 'user_id,checkin_date' })
      .select()
      .single()
    if (error || !data) return false

    const updated = applyOutcomes(get().commitments).filter((c) => outcomes.has(c.id))
    const results = await Promise.all(
      updated.map((c) =>
        supabase
          .from('commitments')
          .update({ status: c.status, reason: c.reason, checked_in_at: c.checked_in_at })
          .eq('id', c.id)
      )
    )
    const failed = results.some((r) => r.error)

    set((s) => ({
      checkins: [...s.checkins.filter((c) => c.checkin_date !== date), data as DailyCheckin],
      commitments: failed ? s.commitments : applyOutcomes(s.commitments),
    }))
    if (failed) await get().fetchPlan()
    Analytics.checkinCompleted(input.outcomes.length)
    return !failed
  },

  fetchRange: async (start, end) => {
    const supabase = createClient()
    const { userId, localMode } = get()

    // Tasks completed per local day, read from the tasks table either way.
    const startISO = new Date(`${start}T00:00:00`).toISOString()
    const endISO = new Date(`${end}T23:59:59.999`).toISOString()
    const { data: doneTasks } = await supabase
      .from('tasks')
      .select('completed_at')
      .eq('status', 'completed')
      .gte('completed_at', startISO)
      .lte('completed_at', endISO)
    const tasksDoneByDay: Record<string, number> = {}
    for (const t of doneTasks ?? []) {
      if (!t.completed_at) continue
      const day = format(new Date(t.completed_at), 'yyyy-MM-dd')
      tasksDoneByDay[day] = (tasksDoneByDay[day] ?? 0) + 1
    }

    if (localMode && userId) {
      const local = readLocal(userId)
      return {
        commitments: sortCommitments(local.commitments.filter((c) => c.due_date >= start && c.due_date <= end)),
        checkins: local.checkins.filter((c) => c.checkin_date >= start && c.checkin_date <= end),
        tasksDoneByDay,
      }
    }

    const [cRes, kRes] = await Promise.all([
      supabase.from('commitments').select('*').gte('due_date', start).lte('due_date', end),
      supabase.from('daily_checkins').select('*').gte('checkin_date', start).lte('checkin_date', end),
    ])
    return {
      commitments: sortCommitments((cRes.data ?? []) as Commitment[]),
      checkins: (kRes.data ?? []) as DailyCheckin[],
      tasksDoneByDay,
    }
  },

  getCheckin: (date) => get().checkins.find((c) => c.checkin_date === date) ?? null,

  getOpenCommitments: (date) =>
    get().commitments.filter((c) => c.status === 'open' && c.due_date <= date),
}))
