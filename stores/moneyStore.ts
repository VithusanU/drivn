'use client'

import { create } from 'zustand'
import { createClient } from '@/lib/supabase/client'
import { DEFAULT_CATEGORIES, guessCategory, merchantKey } from '@/lib/money/categorize'
import { matchStatement, parseStatementCsv } from '@/lib/money/statement'
import type { MoneyCategory } from '@/lib/money/budget'
import { monthsEnding } from '@/lib/money/charts'
import { afterPaid, dueDayFor, matchBill, todayIn, type Bill, type BillRepeat } from '@/lib/money/bills'

export interface MoneySettings {
  consent_at: string | null
  currency: 'CAD' | 'USD'
  monthly_income: number | null
  capture_key_hint: string | null
  timezone?: string | null
}

export interface NewBill {
  name: string
  amount: number
  due_date: string
  repeat: BillRepeat
  remind_days_before: number
  autopay: boolean
  category_id?: string | null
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
  bill_id?: string | null
}

export interface HistoryTxn {
  occurred_on: string
  amount: number
  kind: Transaction['kind']
  category_id: string | null
}

export const HISTORY_MONTHS = 6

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
  loadError: boolean
  missingTables: boolean
  billsReady: boolean // false until the bills update reaches the database
  bills: Bill[]
  settings: MoneySettings | null
  categories: MoneyCategory[]
  rules: Record<string, string> // merchantKey -> category id
  transactions: Transaction[] // the month being viewed
  history: HistoryTxn[] // six months ending with the month being viewed, for the monthly chart
  historyMonths: string[]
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
  addBill: (b: NewBill) => Promise<boolean>
  updateBill: (id: string, patch: Partial<NewBill>) => Promise<boolean>
  removeBill: (id: string) => Promise<void>
  markBillPaid: (id: string, opts?: { paidOn?: string; amount?: number }) => Promise<boolean>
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

const BILL_COLUMNS = 'id, name, amount, category_id, due_date, due_day, repeat, remind_days_before, autopay, active, last_paid_on, last_reminded_on'

function toBill(row: Record<string, unknown>): Bill {
  return { ...(row as unknown as Bill), amount: Number(row.amount) }
}

function localTimeZone(): string | null {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || null } catch { return null }
}

async function uid() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  return { supabase, userId: user?.id ?? null }
}

export const useMoneyStore = create<MoneyState>((set, get) => {
  // Move a paid bill to its next due date (or switch off a one-time bill).
  const applyPaid = async (bill: Bill, paidOn: string): Promise<boolean> => {
    const { supabase } = await uid()
    const fields = afterPaid(bill, paidOn)
    const { error } = await supabase.from('bills').update(fields).eq('id', bill.id)
    if (error) return false
    set((st) => ({
      bills: fields.active
        ? st.bills.map((x) => (x.id === bill.id ? { ...x, ...fields } : x)).sort((x, y) => x.due_date.localeCompare(y.due_date))
        : st.bills.filter((x) => x.id !== bill.id),
    }))
    return true
  }

  return {
  loaded: false,
  loadError: false,
  missingTables: false,
  billsReady: false,
  bills: [],
  settings: null,
  categories: [],
  rules: {},
  transactions: [],
  history: [],
  historyMonths: [],
  month: currentMonth(),

  fetch: async (month) => {
    const m = month ?? get().month
    try {
      const { supabase, userId } = await uid()
      if (!userId) { set({ loaded: true, loadError: true }); return }
      const { start, end } = monthBounds(m)
      const months = monthsEnding(m, HISTORY_MONTHS)
      const [s, c, r, t, b, h] = await Promise.all([
        supabase.from('money_settings').select('consent_at, currency, monthly_income, capture_key_hint').eq('user_id', userId).maybeSingle(),
        supabase.from('money_categories').select('id, name, monthly_budget, sort_order').eq('user_id', userId).order('sort_order'),
        supabase.from('merchant_rules').select('merchant_key, category_id').eq('user_id', userId),
        supabase.from('transactions').select('*').eq('user_id', userId).gte('occurred_on', start).lte('occurred_on', end).order('occurred_on', { ascending: false }).order('created_at', { ascending: false }),
        supabase.from('bills').select(BILL_COLUMNS).eq('user_id', userId).eq('active', true).order('due_date'),
        supabase.from('transactions').select('occurred_on, amount, kind, category_id').eq('user_id', userId).gte('occurred_on', `${months[0]}-01`).lte('occurred_on', end).limit(5000),
      ])
      if (s.error && MISSING.has(s.error.code ?? '')) {
        set({ loaded: true, loadError: false, missingTables: true, month: m })
        return
      }
      if (s.error || c.error || t.error) { set({ loaded: true, loadError: true, month: m }); return }
      const rules: Record<string, string> = {}
      for (const row of r.data ?? []) rules[row.merchant_key] = row.category_id
      set({
        loaded: true,
        loadError: false,
        missingTables: false,
        month: m,
        settings: (s.data as MoneySettings | null) ?? null,
        categories: (c.data as MoneyCategory[]) ?? [],
        rules,
        transactions: ((t.data as Transaction[]) ?? []).map((x) => ({ ...x, amount: Number(x.amount) })),
        history: (h.data ?? []).map((x) => ({ ...(x as HistoryTxn), amount: Number(x.amount) })),
        historyMonths: months,
        billsReady: !b.error,
        bills: b.error ? [] : (b.data ?? []).map((row) => toBill(row as Record<string, unknown>)),
      })
      // Keep the user's time zone, so a bill is "due today" on their today.
      const tz = localTimeZone()
      if (!b.error && s.data?.consent_at && tz) {
        const { data: row } = await supabase.from('money_settings').select('timezone').eq('user_id', userId).maybeSingle()
        if (row && row.timezone !== tz) await supabase.from('money_settings').update({ timezone: tz }).eq('user_id', userId)
      }
    } catch {
      set({ loaded: true, loadError: true, month: m })
    }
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
    const steps = ['transactions', 'bills', 'merchant_rules', 'statement_imports', 'money_categories', 'money_settings'] as const
    for (const table of steps) {
      const { error } = await supabase.from(table).delete().eq('user_id', userId)
      // bills may not exist yet on an older database
      if (error && !(table === 'bills' && MISSING.has(error.code ?? ''))) return false
    }
    set({ settings: null, categories: [], rules: {}, transactions: [], bills: [], history: [] })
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
      const guess = guessCategory(clean, names, get().categories.map((c) => c.name))
      cat = get().categories.find((c) => c.name === guess)?.id ?? null
    }
    const { data, error } = await supabase
      .from('transactions')
      .insert({ user_id: userId, occurred_on, amount: Math.round(amount * 100) / 100, kind, merchant: clean, category_id: cat, source: 'manual' })
      .select('*')
      .single()
    if (error || !data) return false
    let row = { ...(data as Transaction), amount: Number(data.amount) }
    // A purchase that pays a bill marks the bill paid.
    const bill = matchBill(row, get().bills)
    if (bill) {
      const { error: linkErr } = await supabase.from('transactions').update({ bill_id: bill.id }).eq('id', row.id)
      if (!linkErr) {
        row = { ...row, bill_id: bill.id }
        await applyPaid(bill, row.occurred_on)
      }
    }
    if (occurred_on.startsWith(get().month)) {
      set((st) => ({ transactions: [row, ...st.transactions].sort((a, b) => b.occurred_on.localeCompare(a.occurred_on)) }))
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

  addBill: async (b) => {
    const name = b.name.replace(/\s+/g, ' ').trim().slice(0, 80)
    if (!name || !(b.amount > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(b.due_date)) return false
    const { supabase, userId } = await uid()
    if (!userId) return false
    let category = b.category_id ?? null
    if (category === null) category = get().categories.find((c) => c.name === 'Bills')?.id ?? null
    const { data, error } = await supabase
      .from('bills')
      .insert({
        user_id: userId,
        name,
        amount: Math.round(b.amount * 100) / 100,
        category_id: category,
        due_date: b.due_date,
        due_day: dueDayFor(b.due_date, b.repeat),
        repeat: b.repeat,
        remind_days_before: Math.max(0, Math.min(14, Math.round(b.remind_days_before))),
        autopay: b.autopay,
        active: true,
      })
      .select(BILL_COLUMNS)
      .single()
    if (error || !data) return false
    set((st) => ({ bills: [...st.bills, toBill(data as Record<string, unknown>)].sort((x, y) => x.due_date.localeCompare(y.due_date)) }))
    return true
  },

  updateBill: async (id, patch) => {
    const { supabase } = await uid()
    const current = get().bills.find((x) => x.id === id)
    if (!current) return false
    const next: Record<string, unknown> = {}
    if (patch.name !== undefined) next.name = patch.name.replace(/\s+/g, ' ').trim().slice(0, 80)
    if (patch.amount !== undefined) next.amount = Math.round(patch.amount * 100) / 100
    if (patch.remind_days_before !== undefined) next.remind_days_before = Math.max(0, Math.min(14, Math.round(patch.remind_days_before)))
    if (patch.autopay !== undefined) next.autopay = patch.autopay
    if (patch.category_id !== undefined) next.category_id = patch.category_id
    const repeat = patch.repeat ?? current.repeat
    if (patch.repeat !== undefined) next.repeat = repeat
    if (patch.due_date !== undefined) { next.due_date = patch.due_date; next.last_reminded_on = null }
    if (patch.due_date !== undefined || patch.repeat !== undefined) next.due_day = dueDayFor(patch.due_date ?? current.due_date, repeat)
    if (next.name === '' || (next.amount !== undefined && !((next.amount as number) > 0))) return false
    const { data, error } = await supabase.from('bills').update(next).eq('id', id).select(BILL_COLUMNS).single()
    if (error || !data) return false
    set((st) => ({ bills: st.bills.map((x) => (x.id === id ? toBill(data as Record<string, unknown>) : x)).sort((x, y) => x.due_date.localeCompare(y.due_date)) }))
    return true
  },

  removeBill: async (id) => {
    const { supabase } = await uid()
    set((st) => ({ bills: st.bills.filter((x) => x.id !== id) }))
    await supabase.from('bills').delete().eq('id', id)
  },

  markBillPaid: async (id, opts) => {
    const bill = get().bills.find((x) => x.id === id)
    if (!bill) return false
    const { supabase, userId } = await uid()
    if (!userId) return false
    const paidOn = opts?.paidOn ?? todayIn(localTimeZone())
    const amount = Math.round((opts?.amount ?? bill.amount) * 100) / 100
    const { data, error } = await supabase
      .from('transactions')
      .insert({ user_id: userId, occurred_on: paidOn, amount, kind: 'spend', merchant: bill.name, category_id: bill.category_id, source: 'manual', bill_id: bill.id })
      .select('*')
      .single()
    if (error || !data) return false
    if (!(await applyPaid(bill, paidOn))) return false
    if (paidOn.startsWith(get().month)) {
      set((st) => ({ transactions: [{ ...(data as Transaction), amount: Number(data.amount) }, ...st.transactions].sort((a, b) => b.occurred_on.localeCompare(a.occurred_on)) }))
    }
    return true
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
      // A statement line that pays a bill marks that bill paid, once.
      const open = [...get().bills]
      const paid: { bill: Bill; on: string }[] = []
      const billFor = (l: { description: string; amount: number; date: string; kind: string }) => {
        const bill = matchBill({ merchant: l.description, amount: l.amount, occurred_on: l.date, kind: l.kind }, open)
        if (!bill) return null
        open.splice(open.indexOf(bill), 1)
        paid.push({ bill, on: l.date })
        return bill.id
      }
      await supabase.from('transactions').insert(
        result.added.map((l) => {
          const guess = guessCategory(l.description, names, get().categories.map((c) => c.name))
          const billId = billFor(l)
          return {
            ...(billId ? { bill_id: billId } : {}),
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
      for (const p of paid) await applyPaid(p.bill, p.on)
    }
    await get().fetch()
    return { total: lines.length, matched: result.matched.length, added: result.added.length, flagged: result.notOnStatement.length, skipped, alreadyImported: result.alreadyImported.length, period }
  },
}
})
