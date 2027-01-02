'use client'

import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus, Trash2, Wallet, AlertTriangle, Smartphone, FileText } from 'lucide-react'
import { cn, getTodayISO } from '@/lib/utils'
import { summarizeMonth } from '@/lib/money/budget'
import { currentMonth, useMoneyStore, type Transaction } from '@/stores/moneyStore'
import ApplePaySetup from '@/components/money/ApplePaySetup'
import StatementImport from '@/components/money/StatementImport'
import Bills from '@/components/money/Bills'
import SpendingBreakdown from '@/components/money/SpendingBreakdown'
import MonthlyChart from '@/components/money/MonthlyChart'
import { categoryColors } from '@/lib/money/colors'
import { billsLeftThisMonth, todayIn } from '@/lib/money/bills'

const fmt = (n: number) => n.toLocaleString('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 2 })

function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + by, 1))
  return d.toISOString().slice(0, 7)
}

function monthName(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('en-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

function TurnOn() {
  const turnOn = useMoneyStore((s) => s.turnOn)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  return (
    <div className="rounded-3xl p-6 bg-card/60 border border-sky-400/25">
      <Wallet className="w-6 h-6 text-sky-400" />
      <h2 className="mt-3 text-lg font-medium text-foreground">Money</h2>
      <p className="mt-1 text-[13px] text-muted-foreground">
        Log each purchase as you pay, check it against your monthly statement, and see what&apos;s left of your budget on any day.
      </p>
      <ul className="mt-4 space-y-1.5 text-[12px] text-foreground/75 list-disc pl-4">
        <li>Drivn will store the purchases, amounts, merchants, budgets and income you add.</li>
        <li>They&apos;re private to your account. Friends never see them, and they&apos;re never sent to analytics or AI services.</li>
        <li>No bank login. Drivn never connects to your bank.</li>
        <li>You can delete all of your Money data at any time from this page.</li>
      </ul>
      {error && <p className="mt-3 text-[12px] text-destructive/80">Couldn&apos;t turn Money on. Please try again.</p>}
      <button
        type="button"
        disabled={busy}
        onClick={async () => { setBusy(true); setError(!(await turnOn())); setBusy(false) }}
        className="mt-5 px-4 py-2 rounded-xl text-[13px] font-medium bg-primary text-primary-foreground disabled:opacity-50"
      >
        {busy ? 'Turning on…' : 'I agree, turn Money on'}
      </button>
    </div>
  )
}

function QuickAdd() {
  const addTransaction = useMoneyStore((s) => s.addTransaction)
  const [amount, setAmount] = useState('')
  const [merchant, setMerchant] = useState('')
  const [date, setDate] = useState(getTodayISO())
  const [kind, setKind] = useState<Transaction['kind']>('spend')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    const value = Number(amount.replace(/[$,\s]/g, ''))
    if (!(value > 0) || !merchant.trim()) return
    setBusy(true)
    const ok = await addTransaction({ amount: value, merchant, occurred_on: date, kind })
    setBusy(false)
    if (ok) { setAmount(''); setMerchant('') }
  }

  return (
    <section className="rounded-3xl p-4 bg-card/60 border border-border/60">
      <div className="flex gap-1 mb-3">
        {(['spend', 'refund', 'income'] as const).map((k) => (
          <button key={k} type="button" onClick={() => setKind(k)}
            className={cn('px-2.5 py-1 rounded-lg text-[11px] font-medium', kind === k ? 'bg-sky-400/15 text-sky-300' : 'text-muted-foreground/60 hover:text-muted-foreground')}>
            {k === 'spend' ? 'Spent' : k === 'refund' ? 'Refund' : 'Income'}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="$0.00" aria-label="Amount"
          className="w-24 px-3 py-2 rounded-xl border border-border/50 bg-background text-[13px] outline-none focus:border-sky-400/40" />
        <input value={merchant} onChange={(e) => setMerchant(e.target.value)} placeholder={kind === 'income' ? 'From' : 'Where'} aria-label="Merchant"
          onKeyDown={(e) => { if (e.key === 'Enter') submit() }}
          className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-border/50 bg-background text-[13px] outline-none focus:border-sky-400/40" />
      </div>
      <div className="mt-2 flex items-center gap-2">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date"
          className="px-3 py-1.5 rounded-xl border border-border/50 bg-background text-[12px] text-foreground/70 outline-none" />
        <button type="button" onClick={submit} disabled={busy}
          className="ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12px] font-medium bg-primary text-primary-foreground disabled:opacity-50">
          <Plus className="w-3.5 h-3.5" /> Add
        </button>
      </div>
    </section>
  )
}

function BudgetInput({ value, onSave, label }: { value: number | null; onSave: (v: number | null) => void; label: string }) {
  const [text, setText] = useState(value === null ? '' : String(value))
  useEffect(() => { setText(value === null ? '' : String(value)) }, [value])
  return (
    <input inputMode="decimal" value={text} aria-label={label} placeholder="Budget"
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const t = text.replace(/[$,\s]/g, '')
        const n = t === '' ? null : Number(t)
        if (n === null || (Number.isFinite(n) && n >= 0)) onSave(n)
      }}
      className="w-20 px-2 py-1 rounded-lg border border-border/40 bg-background text-[12px] text-right outline-none focus:border-sky-400/40" />
  )
}

export default function MoneyPage() {
  const { loaded, loadError, missingTables, settings, categories, transactions, month, bills, billsReady, history, historyMonths } = useMoneyStore()
  const fetchMoney = useMoneyStore((s) => s.fetch)
  const setCategory = useMoneyStore((s) => s.setCategory)
  const removeTransaction = useMoneyStore((s) => s.removeTransaction)
  const setBudget = useMoneyStore((s) => s.setBudget)
  const setIncome = useMoneyStore((s) => s.setIncome)
  const addCategory = useMoneyStore((s) => s.addCategory)
  const deleteAll = useMoneyStore((s) => s.deleteAllMoneyData)
  const [newCat, setNewCat] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  // A category picked in the chart; undefined shows every purchase.
  const [picked, setPicked] = useState<string | null | undefined>(undefined)
  useEffect(() => { setPicked(undefined) }, [month])

  useEffect(() => { fetchMoney(currentMonth()) }, [fetchMoney])

  const summary = useMemo(
    () => summarizeMonth(transactions, categories, settings?.monthly_income ?? null),
    [transactions, categories, settings?.monthly_income]
  )
  const catName = (id: string | null) => categories.find((c) => c.id === id)?.name ?? 'Not sorted'
  const today = todayIn(typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : null)
  const billsLeft = useMemo(() => billsLeftThisMonth(bills, today), [bills, today])
  const colors = useMemo(() => categoryColors(categories), [categories])
  // The viewed month from its live list, so a purchase added now shows at once.
  const chartRows = useMemo(() => history.filter((t) => !t.occurred_on.startsWith(month)).concat(transactions), [history, transactions, month])
  const knownCategory = (id: string | null) => id !== null && categories.some((c) => c.id === id)
  const shownTransactions = picked === undefined
    ? transactions
    : transactions.filter((t) => t.kind !== 'income' && (picked === null ? !knownCategory(t.category_id) : t.category_id === picked))

  if (!loaded) return <div className="px-4 pt-6"><div className="h-40 rounded-3xl bg-card/40 border border-border/40 animate-pulse" /></div>

  if (loadError) {
    return (
      <div className="px-4 pt-6 pb-28">
        <h1 className="text-[22px] font-medium text-foreground">Money</h1>
        <p className="mt-3 text-[13px] text-muted-foreground">Money couldn&apos;t load. Check your connection and try again.</p>
        <button type="button" onClick={() => fetchMoney(month)} className="mt-3 px-3 py-1.5 rounded-xl text-[12px] bg-secondary text-foreground/80">Try again</button>
      </div>
    )
  }

  if (missingTables) {
    return (
      <div className="px-4 pt-6 pb-28">
        <h1 className="text-[22px] font-medium text-foreground">Money</h1>
        <p className="mt-3 text-[13px] text-muted-foreground">Money isn&apos;t switched on for Drivn yet. It arrives with the next update.</p>
      </div>
    )
  }

  if (!settings?.consent_at) {
    return <div className="px-4 pt-6 pb-28"><TurnOn /></div>
  }

  const thisMonth = month === currentMonth()

  return (
    <div className="px-4 pt-6 pb-28 space-y-5">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-medium text-foreground">Money</h1>
          <p className="text-[13px] text-muted-foreground mt-1">{monthName(month)}</p>
        </div>
        <div className="flex items-center gap-1">
          <button aria-label="Previous month" onClick={() => fetchMoney(shiftMonth(month, -1))} className="p-1.5 rounded-lg hover:bg-secondary"><ChevronLeft className="w-4 h-4 text-muted-foreground" /></button>
          <button aria-label="Next month" disabled={thisMonth} onClick={() => fetchMoney(shiftMonth(month, 1))} className="p-1.5 rounded-lg hover:bg-secondary disabled:opacity-30"><ChevronRight className="w-4 h-4 text-muted-foreground" /></button>
        </div>
      </div>

      {/* Where the month stands */}
      <section className="rounded-3xl p-5 bg-card/60 border border-sky-400/25">
        {summary.left !== null ? (
          <>
            <p className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">Left this month</p>
            <p className={cn('mt-1 text-[32px] font-semibold tabular-nums', summary.left < 0 ? 'text-destructive' : 'text-foreground')}>{fmt(summary.left)}</p>
            <p className="text-[12px] text-muted-foreground">{fmt(summary.spent)} spent of {fmt(summary.income)} income</p>
            {thisMonth && billsLeft.count > 0 && (
              <p className={cn('mt-1 text-[12px]', summary.left - billsLeft.total < 0 ? 'text-destructive' : 'text-foreground/75')}>
                {fmt(summary.left - billsLeft.total)} after {billsLeft.count === 1 ? 'the bill' : `the ${billsLeft.count} bills`} still due this month ({fmt(billsLeft.total)})
              </p>
            )}
          </>
        ) : (
          <>
            <p className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">Spent this month</p>
            <p className="mt-1 text-[32px] font-semibold tabular-nums text-foreground">{fmt(summary.spent)}</p>
            {thisMonth && billsLeft.count > 0 && (
              <p className="mt-1 text-[12px] text-foreground/75">{fmt(billsLeft.total)} in bills still due this month. Add your income to see what&apos;s left after them.</p>
            )}
          </>
        )}
        <div className="mt-3 flex items-center gap-2 text-[12px] text-muted-foreground">
          <span>Monthly income</span>
          <BudgetInput label="Monthly income" value={settings.monthly_income} onSave={(v) => setIncome(v)} />
        </div>
      </section>

      {thisMonth && <QuickAdd />}

      {thisMonth && billsReady && <Bills today={today} />}

      <SpendingBreakdown transactions={transactions} categories={categories} colors={colors} selected={picked} onSelect={setPicked} />

      <MonthlyChart history={chartRows} months={historyMonths} viewed={month} current={currentMonth()} categories={categories} colors={colors}
        onOpen={(m) => { if (m !== month) fetchMoney(m) }} />

      {/* Budgets */}
      <section className="rounded-3xl p-5 bg-card/60 border border-border/60">
        <h2 className="text-sm font-medium text-foreground">Budgets</h2>
        <div className="mt-3 space-y-3">
          {summary.categories.map((c) => (
            <div key={c.id ?? 'none'}>
              <div className="flex items-center gap-2 text-[13px]">
                <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: colors.get(c.id) }} aria-hidden="true" />
                <span className="flex-1 text-foreground/80">{c.name}</span>
                <span className="tabular-nums text-foreground/80">{fmt(c.spent)}</span>
                {c.id && <BudgetInput label={`${c.name} budget`} value={c.budget} onSave={(v) => setBudget(c.id!, v)} />}
              </div>
              {c.budget ? (
                <div className="mt-1.5 h-1.5 rounded-full bg-secondary overflow-hidden">
                  <div className={cn('h-full rounded-full', c.share >= 1 && 'bg-destructive')}
                    style={{ width: `${Math.min(100, Math.round(c.share * 100))}%`, ...(c.share >= 1 ? {} : { backgroundColor: colors.get(c.id) }) }} />
                </div>
              ) : null}
              {c.budget !== null && c.left !== null && c.low && (
                <p className="mt-1 text-[11px] text-amber-400/90">{c.left >= 0 ? `${fmt(c.left)} left` : `${fmt(-c.left)} over`}</p>
              )}
            </div>
          ))}
        </div>
        <div className="mt-4 flex gap-2">
          <input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="New category" aria-label="New category"
            className="flex-1 px-3 py-1.5 rounded-xl border border-border/50 bg-background text-[12px] outline-none" />
          <button type="button" onClick={() => { addCategory(newCat); setNewCat('') }} className="px-3 py-1.5 rounded-xl text-[12px] bg-secondary text-foreground/80">Add</button>
        </div>
      </section>

      {/* Purchases */}
      <section className="rounded-3xl p-5 bg-card/60 border border-border/60">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-medium text-foreground flex-1">
            {picked === undefined ? 'Purchases' : `${picked === null ? 'Not sorted' : catName(picked)} purchases`}
          </h2>
          {picked !== undefined && (
            <button type="button" onClick={() => setPicked(undefined)} className="text-[11px] text-muted-foreground/70 hover:text-foreground/80">Show all</button>
          )}
        </div>
        {shownTransactions.length === 0 ? (
          <p className="mt-2 text-[12px] text-muted-foreground/70">Nothing logged for {monthName(month)} yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-border/40">
            {shownTransactions.map((t) => (
              <li key={t.id} className="py-2.5 flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-[13px] text-foreground/85">{t.merchant}</p>
                    {t.source === 'apple_pay' && <Smartphone className="w-3 h-3 text-muted-foreground/50 flex-shrink-0" aria-label="Apple Pay" />}
                    {t.source === 'statement' && <FileText className="w-3 h-3 text-muted-foreground/50 flex-shrink-0" aria-label="From statement" />}
                    {t.flagged && <AlertTriangle className="w-3 h-3 text-amber-400 flex-shrink-0" aria-label="Not on the statement" />}
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-[11px] text-muted-foreground/60">
                    <span>{t.occurred_on.slice(5).replace('-', '/')}</span>
                    {t.kind !== 'income' && <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: colors.get(knownCategory(t.category_id) ? t.category_id : null) }} aria-hidden="true" />}
                    {t.kind === 'income' ? <span>Income</span> : (
                      <select value={t.category_id ?? ''} onChange={(e) => setCategory(t.id, e.target.value || null)} aria-label="Category"
                        className="bg-transparent text-[11px] text-muted-foreground/80 outline-none">
                        <option value="">Not sorted</option>
                        {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    )}
                    {t.flagged && <span className="text-amber-400/80">not on statement</span>}
                  </div>
                </div>
                <span className={cn('text-[13px] tabular-nums', t.kind === 'spend' ? 'text-foreground/85' : 'text-drivn-green')}>
                  {t.kind === 'spend' ? '' : '+'}{fmt(t.amount)}
                </span>
                <button type="button" aria-label={`Delete ${t.merchant} ${catName(t.category_id)}`} onClick={() => removeTransaction(t.id)} className="p-1 text-muted-foreground/30 hover:text-destructive/70">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <StatementImport />
      <ApplePaySetup />

      {/* Delete Money data */}
      <section className="text-center">
        {confirmDelete ? (
          <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-left">
            <p className="text-[13px] text-foreground/80">Delete all of your Money data?</p>
            <p className="mt-1 text-[12px] text-muted-foreground/70">Purchases, budgets, categories, statements and your Apple Pay key are removed for good, and Money turns off.</p>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={async () => { await deleteAll(); setConfirmDelete(false) }} className="px-3 py-1.5 rounded-xl text-[12px] font-medium bg-destructive text-destructive-foreground">Delete Money data</button>
              <button type="button" onClick={() => setConfirmDelete(false)} className="px-3 py-1.5 rounded-xl text-[12px] text-muted-foreground/70">Cancel</button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirmDelete(true)} className="text-[12px] text-muted-foreground/50 hover:text-destructive/70">Delete all Money data</button>
        )}
      </section>
    </div>
  )
}
