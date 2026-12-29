// Where the month stands: spent per category against its budget, and money
// left against the month's income.

export interface MoneyCategory { id: string; name: string; monthly_budget: number | null; sort_order: number }
export interface MoneyTxn { id: string; occurred_on: string; amount: number; kind: 'spend' | 'refund' | 'income'; category_id: string | null }

export interface CategoryLine {
  id: string | null
  name: string
  spent: number
  budget: number | null
  left: number | null
  share: number // spent / budget, 0 when no budget
  low: boolean // 80% or more of the budget used
}

export interface MonthSummary {
  spent: number
  income: number // set income plus income transactions
  left: number | null // null when no income is set
  categories: CategoryLine[]
  budgetTotal: number
}

const r2 = (n: number) => Math.round(n * 100) / 100

export function summarizeMonth(
  txns: MoneyTxn[],
  categories: MoneyCategory[],
  monthlyIncome: number | null,
): MonthSummary {
  const byCat = new Map<string | null, number>()
  let spent = 0
  let extraIncome = 0
  for (const t of txns) {
    if (t.kind === 'income') { extraIncome += t.amount; continue }
    const v = t.kind === 'refund' ? -t.amount : t.amount
    spent += v
    byCat.set(t.category_id, (byCat.get(t.category_id) ?? 0) + v)
  }
  const lines: CategoryLine[] = [...categories]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((c) => {
      const s = r2(byCat.get(c.id) ?? 0)
      const budget = c.monthly_budget
      return {
        id: c.id,
        name: c.name,
        spent: s,
        budget,
        left: budget === null ? null : r2(budget - s),
        share: budget ? s / budget : 0,
        low: !!budget && s >= budget * 0.8,
      }
    })
  const uncategorized = r2(byCat.get(null) ?? 0)
  if (uncategorized !== 0) lines.push({ id: null, name: 'Not sorted', spent: uncategorized, budget: null, left: null, share: 0, low: false })
  const income = r2((monthlyIncome ?? 0) + extraIncome)
  return {
    spent: r2(spent),
    income,
    left: monthlyIncome === null && extraIncome === 0 ? null : r2(income - spent),
    categories: lines,
    budgetTotal: r2(categories.reduce((s, c) => s + (c.monthly_budget ?? 0), 0)),
  }
}
