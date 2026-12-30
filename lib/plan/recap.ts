import { format, parseISO } from 'date-fns'
import type { WeekRange, WeekSummary } from './week'

// A shareable picture of one week, made for posting. It shows numbers only:
// no commitment titles, notes or reasons, since those are private.

export interface RecapDay {
  label: string // M T W T F S S
  checkedIn: boolean
  tasksDone: number
  active: boolean // checked in or got something done
}

export interface RecapData {
  weekLabel: string // "Dec 22 – Dec 28"
  keptPct: number | null // null when nothing was promised
  kept: number
  promised: number
  checkinDays: number
  tasksDone: number
  streak: number
  activeDays: number
  days: RecapDay[]
  headline: string
}

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

function headlineFor(d: Omit<RecapData, 'headline'>): string {
  if (d.keptPct !== null && d.keptPct >= 80) return 'Kept my word this week'
  if (d.activeDays >= 5) return 'Showed up five days or more'
  if (d.streak >= 7) return `${d.streak}-day streak and counting`
  if (d.keptPct !== null && d.keptPct >= 50) return 'More kept than missed'
  return 'Another week on the board'
}

export function buildRecap(range: WeekRange, summary: WeekSummary, streak: number): RecapData {
  const days: RecapDay[] = summary.series.map((p, i) => {
    const checkedIn = p.energy !== null
    return { label: DAY_LETTERS[i] ?? '', checkedIn, tasksDone: p.tasksDone, active: checkedIn || p.tasksDone > 0 }
  })
  const base = {
    weekLabel: `${format(parseISO(range.start), 'MMM d')} – ${format(parseISO(range.end), 'MMM d')}`,
    keptPct: summary.promised > 0 ? Math.round(summary.keptRate * 100) : null,
    kept: summary.kept,
    promised: summary.promised,
    checkinDays: summary.checkinDays,
    tasksDone: summary.tasksDone,
    streak: Math.max(0, Math.floor(streak || 0)),
    activeDays: days.filter((d) => d.active).length,
    days,
  }
  return { ...base, headline: headlineFor(base) }
}

// ── Drawing ─────────────────────────────────────────────────────────────────

export const RECAP_WIDTH = 1080
export const RECAP_HEIGHT = 1350

type Ctx = Pick<
  CanvasRenderingContext2D,
  | 'fillStyle' | 'strokeStyle' | 'lineWidth' | 'lineCap' | 'font' | 'textAlign' | 'textBaseline'
  | 'fillRect' | 'fillText' | 'beginPath' | 'arc' | 'stroke' | 'fill' | 'roundRect' | 'createLinearGradient'
>

const GREEN = '#22c55e'
const TEXT = '#f4f4f5'
const MUTED = '#a1a1aa'
const FAINT = '#3f3f46'
const FONT = '"Geist", "Inter", system-ui, -apple-system, sans-serif'

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1)
}

/** Draws the recap onto a 1080×1350 canvas context. */
export function drawRecap(ctx: Ctx, d: RecapData): void {
  const W = RECAP_WIDTH
  const H = RECAP_HEIGHT

  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0b1410')
  bg.addColorStop(1, '#09090b')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // Header
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  ctx.fillStyle = GREEN
  ctx.font = `600 44px ${FONT}`
  ctx.fillText('Drivn', 90, 140)
  ctx.fillStyle = MUTED
  ctx.font = `400 34px ${FONT}`
  ctx.textAlign = 'right'
  ctx.fillText(d.weekLabel, W - 90, 140)

  ctx.textAlign = 'left'
  ctx.fillStyle = TEXT
  ctx.font = `600 64px ${FONT}`
  ctx.fillText(d.headline, 90, 250)

  // Ring
  const cx = W / 2
  const cy = 560
  const r = 210
  ctx.lineCap = 'round'
  ctx.lineWidth = 40
  ctx.strokeStyle = FAINT
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.stroke()
  const pct = d.keptPct ?? 0
  if (pct > 0) {
    ctx.strokeStyle = GREEN
    ctx.beginPath()
    ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * Math.min(pct, 100)) / 100)
    ctx.stroke()
  }
  ctx.textAlign = 'center'
  ctx.fillStyle = TEXT
  ctx.font = `600 120px ${FONT}`
  ctx.fillText(d.keptPct === null ? '–' : `${d.keptPct}%`, cx, cy + 30)
  ctx.fillStyle = MUTED
  ctx.font = `400 34px ${FONT}`
  ctx.fillText(d.promised > 0 ? `${fmt(d.kept)} of ${d.promised} commitments kept` : 'no commitments set', cx, cy + r + 75)

  // Stats row
  const stats: [string, string][] = [
    [String(d.checkinDays), d.checkinDays === 1 ? 'check-in' : 'check-ins'],
    [String(d.tasksDone), d.tasksDone === 1 ? 'task done' : 'tasks done'],
    [String(d.streak), 'day streak'],
  ]
  const colW = (W - 180) / 3
  stats.forEach(([value, label], i) => {
    const x = 90 + colW * i + colW / 2
    ctx.fillStyle = TEXT
    ctx.font = `600 72px ${FONT}`
    ctx.fillText(value, x, 960)
    ctx.fillStyle = MUTED
    ctx.font = `400 30px ${FONT}`
    ctx.fillText(label, x, 1005)
  })

  // Week strip
  const size = 96
  const gap = (W - 180 - size * 7) / 6
  d.days.forEach((day, i) => {
    const x = 90 + i * (size + gap)
    const y = 1080
    ctx.fillStyle = day.active ? GREEN : FAINT
    ctx.beginPath()
    ctx.roundRect(x, y, size, size, 24)
    ctx.fill()
    ctx.fillStyle = day.active ? '#052e16' : MUTED
    ctx.font = `600 36px ${FONT}`
    ctx.fillText(day.label, x + size / 2, y + size / 2 + 12)
  })

  // Footer
  ctx.fillStyle = MUTED
  ctx.font = `400 30px ${FONT}`
  ctx.fillText('Plan it. Do it. Check it. · getdrivn.app', cx, H - 70)
}
