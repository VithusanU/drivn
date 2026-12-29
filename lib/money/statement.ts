// Reading a bank statement export (CSV) and matching it against purchases
// already logged during the month.

const REFUND_WORDS = /\b(refund|return|reversal|rev\b|credit voucher|cashback|chargeback|remboursement)/i

export interface StatementLine {
  date: string // YYYY-MM-DD
  description: string
  amount: number // positive
  kind: 'spend' | 'refund'
}

function splitCsvLine(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++ }
      else if (ch === '"') quoted = false
      else cur += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') { out.push(cur); cur = '' }
    else cur += ch
  }
  out.push(cur)
  return out.map((s) => s.trim())
}

function parseDate(s: string): string | null {
  const t = s.trim()
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/) // TD: MM/DD/YYYY
  if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`
  const months: Record<string, string> = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' }
  m = t.match(/^([A-Za-z]{3})[a-z]* (\d{1,2}),? (\d{4})$/)
  if (m && months[m[1].toLowerCase()]) return `${m[3]}-${months[m[1].toLowerCase()]}-${m[2].padStart(2, '0')}`
  return null
}

function money(s: string | undefined): number | null {
  if (s === undefined) return null
  const t = s.replace(/[$,\s]/g, '')
  if (t === '') return null
  const n = Number(t.replace(/^\((.*)\)$/, '-$1'))
  return Number.isFinite(n) ? n : null
}

/**
 * Reads TD's CSV export (Date, Description, Debit, Credit, Balance, no
 * header) and simple exports with a header row naming Date, Description and
 * Amount (or Debit/Credit). Credits are kept only when they read as refunds.
 */
export function parseStatementCsv(text: string): { lines: StatementLine[]; skipped: number } {
  const rows = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim() !== '').map(splitCsvLine)
  if (rows.length === 0) return { lines: [], skipped: 0 }

  let dateI = 0, descI = 1, debitI = 2, creditI = 3, amountI = -1
  let start = 0
  const header = rows[0].map((h) => h.toLowerCase())
  if (!parseDate(rows[0][0] ?? '')) {
    start = 1
    const find = (...names: string[]) => header.findIndex((h) => names.some((n) => h.includes(n)))
    dateI = find('date')
    descI = find('description', 'merchant', 'name', 'details')
    debitI = find('debit', 'withdrawal')
    creditI = find('credit', 'deposit')
    amountI = find('amount')
    if (amountI >= 0 && (header[amountI].includes('debit') || header[amountI].includes('credit'))) amountI = -1
  }

  const body = rows.slice(start)
  // With one Amount column, spending is negative when the file has any
  // negative amounts; a file of only positive amounts is all spending.
  const anyNegative = amountI >= 0 && body.some((r) => (money(r[amountI]) ?? 0) < 0)

  const lines: StatementLine[] = []
  let skipped = 0
  for (const r of body) {
    const date = parseDate(r[dateI] ?? '')
    const description = (r[descI] ?? '').replace(/\s+/g, ' ').trim()
    let value: number | null = null // positive = spend, negative = refund
    if (amountI >= 0) {
      const a = money(r[amountI])
      value = a === null ? null : anyNegative ? -a : a
    } else {
      const debit = money(r[debitI])
      const credit = money(r[creditI])
      value = debit !== null && debit !== 0 ? Math.abs(debit) : credit !== null && credit !== 0 ? -Math.abs(credit) : null
    }
    if (!date || !description || value === null || value === 0) { skipped++; continue }
    // Money coming in is only kept when it reads as a refund. Card payments,
    // transfers and pay deposits aren't spending, and income is set in Money.
    if (value < 0 && !REFUND_WORDS.test(description)) { skipped++; continue }
    lines.push({ date, description: description.slice(0, 120), amount: Math.round(Math.abs(value) * 100) / 100, kind: value > 0 ? 'spend' : 'refund' })
  }
  return { lines, skipped }
}

export interface LoggedPurchase {
  id: string
  occurred_on: string
  amount: number
  kind: 'spend' | 'refund' | 'income'
  matched_at: string | null
}

export interface MatchResult {
  matched: { line: StatementLine; transactionId: string }[]
  added: StatementLine[] // on the statement, not logged yet
  alreadyImported: StatementLine[] // matched by an earlier import of the same statement
  notOnStatement: string[] // logged in the period, not on the statement
  period: { start: string; end: string }
}

function dayDiff(a: string, b: string): number {
  return Math.abs((Date.parse(a + 'T12:00:00Z') - Date.parse(b + 'T12:00:00Z')) / 86_400_000)
}

/**
 * Pairs each statement line with a logged purchase of the same amount and
 * kind within `windowDays` (card purchases often post a day or two later),
 * nearest date first. Each logged purchase is used once.
 */
export function matchStatement(lines: StatementLine[], logged: LoggedPurchase[], windowDays = 4): MatchResult {
  const dates = lines.map((l) => l.date).sort()
  const period = { start: dates[0] ?? '', end: dates[dates.length - 1] ?? '' }
  const pool = logged.filter((t) => !t.matched_at && t.kind !== 'income')
  const confirmed = logged.filter((t) => t.matched_at && t.kind !== 'income')
  const used = new Set<string>()
  const matched: MatchResult['matched'] = []
  const added: StatementLine[] = []
  const alreadyImported: StatementLine[] = []

  const nearest = (line: StatementLine, list: LoggedPurchase[]): LoggedPurchase | null => {
    let best: LoggedPurchase | null = null
    for (const t of list) {
      if (used.has(t.id) || t.kind !== line.kind) continue
      if (Math.abs(t.amount - line.amount) > 0.005) continue
      const d = dayDiff(t.occurred_on, line.date)
      if (d > windowDays) continue
      if (!best || d < dayDiff(best.occurred_on, line.date)) best = t
    }
    return best
  }

  for (const line of [...lines].sort((a, b) => a.date.localeCompare(b.date))) {
    const open = nearest(line, pool)
    if (open) { used.add(open.id); matched.push({ line, transactionId: open.id }); continue }
    // Already ticked off by an earlier upload of this statement: skip it.
    const done = nearest(line, confirmed)
    if (done) { used.add(done.id); alreadyImported.push(line); continue }
    added.push(line)
  }

  const notOnStatement = pool
    .filter((t) => !used.has(t.id) && t.occurred_on >= period.start && t.occurred_on <= period.end)
    .map((t) => t.id)
  return { matched, added, alreadyImported, notOnStatement, period }
}
