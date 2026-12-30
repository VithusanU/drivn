'use client'

import { create } from 'zustand'
import { createClient } from '@/lib/supabase/client'
import { DEFAULT_CATEGORIES, guessCategory, merchantKey } from '@/lib/money/categorize'
import { matchStatement, parseStatementCsv } from '@/lib/money/statement'
import type { MoneyCategory } from '@/lib/money/budget'

export interface MoneySettings {
  consent_at: string | null
  currency: 'CAD' | 'USD'
  monthly_income: number | null
  capture_key_hint: string | null
}

export interface Transaction {
  id: string
  occurred_on: string
  amount: number
  kind: 'spend' | 'refund' | 'income'
  merchant: string
  category_id: string | null
  source: 'apple_pay' | 'manual' | 'statement'
  note: string | null
  matched_at: string | null
  flagged: boolean
  created_at: string
}

export interface ImportResult {
  total: number
  matched: number
  added: number
  flagged: number
  skipped: number
  alreadyImported: number
  period: { start: string; end: string }
}

interface MoneyState {
  loaded: boolean
  missingTables: boolean
  settings: MoneySettings | null
  categories: MoneyCategory[]
  rules: Record<string, string> // merchantKey -> category id
  transactions: Transaction[] // the month being viewed
  month: string // YYYY-MM
  fetch: (month?: string) => Promise<void>
  turnOn: () => Promise<boolean>
  deleteAllMoneyData: () => Promise<boolean>
  setIncome: (income: number | null) => Promise<void>
  setBudget: (categoryId: string, budget: number | null) => Promise<void>
  addCategory: (name: string) => Promise<void>
  addTransaction: (t: { amount: number; merchant: string; occurred_on: string; kind?: Transaction['kind']; category_id?: string | null }) => Promise<boolean>
  setCategory: (txnId: string, categoryId: string | null) => Promise<void>
  removeTransaction: (txnId: string) => Promise<void>
  importStatement: (csv: string, fileName: string) => Promise<ImportResult | { error: string }>
  spentBetween: (start: string, end: string) => Promise<number | null>
}

const MISSING = new Set(['PGRST205', '42P01'])

function monthBounds(month: string): { start: string; end: string } {
  const [y, m] = month.split('-').map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return { start: `${month}-01`, end: `${month}-${String(last).padStart(2, '0')}` }
}

export function currentMonth(): string {
  return new Date().toLocaleDateString('en-CA').slice(0, 7)
}

function addDays(date: string, n: number): string {
  const d = new Date(date + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

async function uid() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  return { supabase, userId: user?.id ?? null }
}

export const useMoneyStore = create<MoneyState>((set, get) => ({
  loaded: false,
  missingTables: false,
  settings: null,
  categories: [],
  rules: {},
  transactions: [],
  month: currentMonth(),

  fetch: async (month) => {
    const m = month ?? get().month
    const { supabase, userId } = await uid()
    if (!userId) return
    const { start, end } = monthBounds(m)
    const [s, c, r, t] = await Promise.all([
      supabase.from('money_settings').select('consent_at, currency, monthly_income, capture_key_hint').eq('user_id', userId).maybeSingle(),
      supabase.from('money_categories').select('id, name, monthly_budget, sort_order').eq('user_id', userId).order('sort_order'),
      supabase.from('merchant_rules').select('merchant_key, category_id').eq('user_id', userId),
      supabase.from('transactions').select('*').eq('user_id', userId).gte('occurred_on', start).lte('occurred_on', end).order('occurred_on', { ascending: false }).order('created_at', { ascending: false }),
    ])
    if (s.error && MISSING.has(s.error.code ?? '')) {
      set({ loaded: true, missingTables: true, month: m })
      return
    }
    const rules: Record<string, string> = {}
    for (const row of r.data ?? []) rules[row.merchant_key] = row.category_id
    set({
      loaded: true,
      missingTables: false,
      month: m,
      settings: (s.data as MoneySettings | null) ?? null,
      categories: (c.data as MoneyCategory[]) ?? [],
      rules,
      transactions: ((t.data as Transaction[]) ?? []).map((x) => ({ ...x, amount: Number(x.amount) })),
    })
  },

  turnOn: async () => {
    const { supabase, userId } = await uid()
    if (!userId) return false
    const { error } = await supabase.from('money_settings').upsert({ user_id: userId, consent_at: new Date().toISOString() }, { onConflict: 'user_id' })
    if (error) return false
    if (get().categories.length === 0) {
      await supabase.from('money_categories').insert(
        DEFAULT_CATEGORIES.map((c, i) => ({ user_id: userId, name: c.name, monthly_budget: c.budget, sort_order: i }))
      )
    }
    await get().fetch()
    return true
  },

  deleteAllMoneyData: async () => {
    const { supabase, userId } = await uid()
    if (!userId) return false
    // Transactions first (they point at categories and imports), then the rest.
    const steps = ['transactions', 'merchant_rules', 'statement_imports', 'money_categories', 'money_settings'] as const
    for (const table of steps) {
      const { error } = await supabase.from(table).delete().eq('user_id', userId)
      if (error) return false
    }
    set({ settings: null, categories: [], rules: {}, transactions: [] })
    return true
  },

  setIncome: async (income) => {
    const { supabase, userId } = await uid()
    if (!userId) return
    set((st) => ({ settings: st.settings ? { ...st.settings, monthly_income: income } : st.settings }))
    await supabase.from('money_settings').update({ monthly_income: income }).eq('user_id', userId)
  },

  setBudget: async (categoryId, budget) => {
    const { supabase } = await uid()
    set((st) => ({ categories: st.categories.map((c) => (c.id === categoryId ? { ...c, monthly_budget: budget } : c)) }))
    await supabase.from('money_categories').update({ monthly_budget: budget }).eq('id', categoryId)
  },

  addCategory: async (name) => {
    const clean = name.trim().slice(0, 40)
    if (!clean) return
    const { supabase, userId } = await uid()
    if (!userId) return
    const sort = get().categories.length
    const { data } = await supabase.from('money_categories').insert({ user_id: userId, name: clean, sort_order: sort }).select('id, name, monthly_budget, sort_order').single()
    if (data) set((st) => ({ categories: [...st.categories, data as MoneyCategory] }))
  },

  addTransaction: async ({ amount, merchant, occurred_on, kind = 'spend', category_id }) => {
    const clean = merchant.replace(/\s+/g, ' ').trim().slice(0, 120)
    if (!clean || !(amount > 0)) return false
    const { supabase, userId } = await uid()
    if (!userId) return false
    let cat = category_id ?? null
    if (cat === null && kind !== 'income') {
      const names = Object.fromEntries(Object.entries(get().rules).map(([k, id]) => [k, get().categories.find((c) => c.id === id)?.name ?? '']))
      const guess = guessCategory(clean, names)
      cat = get().categories.find((c) => c.name === guess)?.id ?? null
    }
    const { data, error } = await supabase
      .from('transactions')
      .insert({ user_id: userId, occurred_on, amount: Math.round(amount * 100) / 100, kind, merchant: clean, category_id: cat, source: 'manual' })
      .select('*')
      .single()
    if (error || !data) return false
    if (occurred_on.startsWith(get().month)) {
      set((st) => ({ transactions: [{ ...(data as Transaction), amount: Number(data.amount) }, ...st.transactions].sort((a, b) => b.occurred_on.localeCompare(a.occurred_on)) }))
    }
    return true
  },

  setCategory: async (txnId, categoryId) => {
    const { supabase, userId } = await uid()
    if (!userId) return
    const txn = get().transactions.find((t) => t.id === txnId)
    set((st) => ({ transactions: st.transactions.map((t) => (t.id === txnId ? { ...t, category_id: categoryId } : t)) }))
    await supabase.from('transactions').update({ category_id: categoryId }).eq('id', txnId)
    // Remember the choice for the next purchase from the same place.
    if (txn && categoryId) {
      const key = merchantKey(txn.merchant)
      if (key) {
        set((st) => ({ rules: { ...st.rules, [key]: categoryId } }))
        await supabase.from('merchant_rules').upsert({ user_id: userId, merchant_key: key, category_id: categoryId, updated_at: new Date().toISOString() }, { onConflict: 'user_id,merchant_key' })
      }
    }
  },

  removeTransaction: async (txnId) => {
    const { supabase } = await uid()
    set((st) => ({ transactions: st.transactions.filter((t) => t.id !== txnId) }))
    await supabase.from('transactions').delete().eq('id', txnId)
  },

  // Spending in a date range, for the weekly review. Null when Money is off.
  spentBetween: async (start, end) => {
    const { supabase, userId } = await uid()
    if (!userId) return null
    const { data: s } = await supabase.from('money_settings').select('consent_at').eq('user_id', userId).maybeSingle()
    if (!s?.consent_at) return null
    const { data } = await supabase.from('transactions').select('amount, kind').eq('user_id', userId).gte('occurred_on', start).lte('occurred_on', end)
    let total = 0
    for (const t of data ?? []) total += t.kind === 'spend' ? Number(t.amount) : t.kind === 'refund' ? -Number(t.amount) : 0
    return Math.round(total * 100) / 100
  },

  importStatement: async (csv, fileName) => {
    const { lines, skipped } = parseStatementCsv(csv)
    if (lines.length === 0) return { error: "That file had no purchases Drivn could read. Use your bank's CSV export." }
    const { supabase, userId } = await uid()
    if (!userId) return { error: 'Sign in again and retry.' }

    const dates = lines.map((l) => l.date).sort()
    const period = { start: dates[0], end: dates[dates.length - 1] }
    const { data: logged, error: loggedErr } = await supabase
      .from('transactions')
      .select('id, occurred_on, amount, kind, matched_at')
      .eq('user_id', userId)
      .gte('occurred_on', addDays(period.start, -4))
      .lte('occurred_on', addDays(period.end, 4))
    if (loggedErr) return { error: "Couldn't read your purchases. Please try again." }

    const result = matchStatement(lines, (logged ?? []).map((t) => ({ ...t, amount: Number(t.amount) })))

    const { data: imp, error: impErr } = await supabase
      .from('statement_imports')
      .insert({ user_id: userId, file_name: fileName.slice(0, 200), period_start: period.start, period_end: period.end, lines_total: lines.length, lines_matched: result.matched.length, lines_added: result.added.length })
      .select('id')
      .single()
    if (impErr || !imp) return { error: "Couldn't save the import. Please try again." }

    const now = new Date().toISOString()
    for (const m of result.matched) {
      await supabase.from('transactions').update({ statement_import_id: imp.id, matched_at: now, flagged: false }).eq('id', m.transactionId)
    }
    if (result.notOnStatement.length) {
      await supabase.from('transactions').update({ flagged: true }).in('id', result.notOnStatement)
    }
    if (result.added.length) {
      const names = Object.fromEntries(Object.entries(get().rules).map(([k, id]) => [k, get().categories.find((c) => c.id === id)?.name ?? '']))
      await supabase.from('transactions').insert(
        result.added.map((l) => {
          const guess = guessCategory(l.description, names)
          return {
            user_id: userId,
            occurred_on: l.date,
            amount: l.amount,
            kind: l.kind,
            merchant: l.description,
            category_id: get().categories.find((c) => c.name === guess)?.id ?? null,
            source: 'statement',
            statement_import_id: imp.id,
            matched_at: now,
          }
        })
      )
    }
    await get().fetch()
    return { total: lines.length, matched: result.matched.length, added: result.added.length, flagged: result.notOnStatement.length, skipped, alreadyImported: result.alreadyImported.length, period }
  },
}))
