'use client'

import { useEffect, useMemo, useState } from 'react'
import { CalendarClock, Check, Pencil, Plus, Trash2, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { addDays, occurrences, REPEAT_LABELS, todayIn, whenText, type Bill, type BillRepeat } from '@/lib/money/bills'
import { useMoneyStore, type NewBill } from '@/stores/moneyStore'
import { isSubscribed, subscribeToPush } from '@/lib/notifications'

const fmt = (n: number) => n.toLocaleString('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 2 })

function shortDate(date: string): string {
  return new Date(date + 'T12:00:00Z').toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
}

const REMIND_OPTIONS = [0, 1, 2, 3, 5, 7]

function BillForm({ initial, onDone }: { initial?: Bill; onDone: () => void }) {
  const addBill = useMoneyStore((s) => s.addBill)
  const updateBill = useMoneyStore((s) => s.updateBill)
  const categories = useMoneyStore((s) => s.categories)
  const [name, setName] = useState(initial?.name ?? '')
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '')
  const [due, setDue] = useState(initial?.due_date ?? '')
  const [repeat, setRepeat] = useState<BillRepeat>(initial?.repeat ?? 'monthly')
  const [remind, setRemind] = useState(initial?.remind_days_before ?? 3)
  const [autopay, setAutopay] = useState(initial?.autopay ?? false)
  const [category, setCategory] = useState<string>(initial?.category_id ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async () => {
    const value = Number(amount.replace(/[$,\s]/g, ''))
    if (!name.trim()) return setError('Give the bill a name.')
    if (!(value > 0)) return setError('Enter the amount.')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return setError('Pick the next due date.')
    setBusy(true)
    const fields: NewBill = { name, amount: value, due_date: due, repeat, remind_days_before: remind, autopay, category_id: category || null }
    const ok = initial ? await updateBill(initial.id, fields) : await addBill(fields)
    setBusy(false)
    if (ok) onDone()
    else setError("Couldn't save the bill. Please try again.")
  }

  const input = 'px-3 py-2 rounded-xl border border-border/50 bg-background text-[13px] outline-none focus:border-sky-400/40'
  return (
    <div className="mt-3 rounded-2xl border border-border/50 p-3 space-y-2">
      <div className="flex gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Rent, phone, car insurance" aria-label="Bill name" className={cn(input, 'flex-1 min-w-0')} />
        <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="$0.00" aria-label="Bill amount" className={cn(input, 'w-24')} />
      </div>
      <div className="flex flex-wrap gap-2 items-center">
        <label className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
          Next due
          <input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Next due date" className={cn(input, 'py-1.5 text-[12px]')} />
        </label>
        <select value={repeat} onChange={(e) => setRepeat(e.target.value as BillRepeat)} aria-label="Repeats" className={cn(input, 'py-1.5 text-[12px]')}>
          {(Object.keys(REPEAT_LABELS) as BillRepeat[]).map((r) => <option key={r} value={r}>{REPEAT_LABELS[r]}</option>)}
        </select>
      </div>
      <div className="flex flex-wrap gap-2 items-center text-[12px] text-muted-foreground">
        <label className="flex items-center gap-1.5">
          Remind me
          <select value={remind} onChange={(e) => setRemind(Number(e.target.value))} aria-label="Remind days before" className={cn(input, 'py-1.5 text-[12px]')}>
            {REMIND_OPTIONS.map((d) => <option key={d} value={d}>{d === 0 ? 'only on the day' : `${d} day${d === 1 ? '' : 's'} before`}</option>)}
          </select>
        </label>
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Bill category" className={cn(input, 'py-1.5 text-[12px]')}>
          <option value="">Bills (default)</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={autopay} onChange={(e) => setAutopay(e.target.checked)} aria-label="Comes out automatically" />
          Comes out automatically
        </label>
      </div>
      {error && <p className="text-[12px] text-destructive/80">{error}</p>}
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={onDone} className="px-3 py-1.5 rounded-xl text-[12px] text-muted-foreground/70">Cancel</button>
        <button type="button" onClick={submit} disabled={busy} className="px-3 py-1.5 rounded-xl text-[12px] font-medium bg-primary text-primary-foreground disabled:opacity-50">
          {busy ? 'Saving…' : initial ? 'Save bill' : 'Add bill'}
        </button>
      </div>
    </div>
  )
}

function dueTone(days: number) {
  if (days < 0) return 'text-destructive'
  if (days <= 3) return 'text-amber-400'
  return 'text-muted-foreground/70'
}

export default function Bills({ today: todayProp }: { today?: string }) {
  const { bills, billsReady } = useMoneyStore()
  const markBillPaid = useMoneyStore((s) => s.markBillPaid)
  const removeBill = useMoneyStore((s) => s.removeBill)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const today = todayProp ?? todayIn(Intl.DateTimeFormat().resolvedOptions().timeZone)
  const [pushOn, setPushOn] = useState<boolean | null>(null)
  useEffect(() => {
    let live = true
    isSubscribed().then((v) => { if (live) setPushOn(v) }).catch(() => { if (live) setPushOn(null) })
    return () => { live = false }
  }, [])

  // The next 30 days, late bills first, each repeat shown on its own date.
  const upcoming = useMemo(() => occurrences(bills, today, addDays(today, 30)), [bills, today])

  if (!billsReady) return null

  return (
    <section className="rounded-3xl p-5 bg-card/60 border border-border/60">
      <div className="flex items-center gap-2">
        <CalendarClock className="w-4 h-4 text-sky-400" />
        <h2 className="text-sm font-medium text-foreground flex-1">Bills</h2>
        {!adding && (
          <button type="button" onClick={() => { setAdding(true); setEditing(null) }} className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[12px] bg-secondary text-foreground/80">
            <Plus className="w-3.5 h-3.5" /> Add bill
          </button>
        )}
      </div>
      {adding && <BillForm onDone={() => setAdding(false)} />}
      {bills.length > 0 && pushOn === false && (
        <div className="mt-3 flex items-center gap-2 rounded-xl bg-amber-400/10 px-3 py-2 text-[12px] text-amber-300/90">
          <span className="flex-1">Reminders come as notifications, and they&apos;re off on this device.</span>
          <button type="button" onClick={async () => setPushOn(await subscribeToPush())} className="px-2 py-1 rounded-lg bg-amber-400/20 font-medium">Turn on</button>
        </div>
      )}

      {bills.length === 0 && !adding ? (
        <p className="mt-2 text-[12px] text-muted-foreground/70">
          Add rent, phone, insurance or a card payment. Drivn reminds you before each one is due and on the day, and counts it against what&apos;s left this month.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-border/40">
          {upcoming.map((o, i) => {
            const first = upcoming.findIndex((x) => x.bill.id === o.bill.id) === i
            return (
              <li key={`${o.bill.id}-${o.date}`} className="py-2.5">
                <div className="flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="truncate text-[13px] text-foreground/85">{o.bill.name}</p>
                    <p className="mt-0.5 text-[11px]">
                      <span className={dueTone(o.days)}>{o.days < 0 ? `Late, was due ${whenText(o.days)}` : `Due ${whenText(o.days)}`}</span>
                      <span className="text-muted-foreground/50"> · {shortDate(o.date)} · {REPEAT_LABELS[o.bill.repeat]}{o.bill.autopay ? ' · automatic' : ''}</span>
                    </p>
                  </div>
                  <span className="text-[13px] tabular-nums text-foreground/85">{fmt(o.bill.amount)}</span>
                  {first ? (
                    <>
                      <button type="button" disabled={busy === o.bill.id} aria-label={`Mark ${o.bill.name} paid`}
                        onClick={async () => { setBusy(o.bill.id); await markBillPaid(o.bill.id); setBusy(null) }}
                        className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-sky-400/15 text-sky-300 disabled:opacity-50">
                        <Check className="w-3 h-3" /> Paid
                      </button>
                      <button type="button" aria-label={`Edit ${o.bill.name}`} onClick={() => { setEditing(editing === o.bill.id ? null : o.bill.id); setAdding(false) }} className="p-1 text-muted-foreground/40 hover:text-foreground/70">
                        {editing === o.bill.id ? <X className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
                      </button>
                    </>
                  ) : <span className="w-[84px]" />}
                </div>
                {editing === o.bill.id && first && (
                  <>
                    <BillForm initial={o.bill} onDone={() => setEditing(null)} />
                    <button type="button" onClick={() => { removeBill(o.bill.id); setEditing(null) }} className="mt-2 flex items-center gap-1 text-[11px] text-muted-foreground/50 hover:text-destructive/70">
                      <Trash2 className="w-3 h-3" /> Delete this bill
                    </button>
                  </>
                )}
              </li>
            )
          })}
          {bills.filter((b) => !upcoming.some((o) => o.bill.id === b.id)).map((b) => (
            <li key={b.id} className="py-2.5">
              <div className="flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <p className="truncate text-[13px] text-foreground/60">{b.name}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground/50">Next due {shortDate(b.due_date)} · {REPEAT_LABELS[b.repeat]}</p>
                </div>
                <span className="text-[13px] tabular-nums text-foreground/60">{fmt(b.amount)}</span>
                <button type="button" aria-label={`Edit ${b.name}`} onClick={() => setEditing(editing === b.id ? null : b.id)} className="p-1 text-muted-foreground/40 hover:text-foreground/70">
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>
              {editing === b.id && <BillForm initial={b} onDone={() => setEditing(null)} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
