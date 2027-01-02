// The five sections of Drivn. Plan and Money are live; the rest are named on
// Home as "on the way" until they ship. Each account can hide the sections it
// doesn't want (user_profiles.enabled_sections). Plan can't be hidden.

export type SectionId = 'plan' | 'money' | 'body' | 'food' | 'vision'

export interface SectionInfo {
  id: SectionId
  name: string
  promise: string
  href: string | null // null while the section isn't built yet
  dot: string // tailwind colour class for the section's dot
  ring: string // tailwind border colour class for the tile
}

export const SECTIONS: SectionInfo[] = [
  { id: 'plan', name: 'Plan', promise: 'Do the next thing, then check you did it', href: '/review', dot: 'bg-drivn-green', ring: 'border-drivn-green/30' },
  { id: 'money', name: 'Money', promise: 'Every purchase logged as you pay', href: '/money', dot: 'bg-sky-400', ring: 'border-sky-400/25' },
  { id: 'body', name: 'Body', promise: 'Workouts, weight, water and protein', href: null, dot: 'bg-rose-400', ring: 'border-rose-400/25' },
  { id: 'food', name: 'Food', promise: 'Easy healthy meals from links you save', href: null, dot: 'bg-amber-400', ring: 'border-amber-400/25' },
  { id: 'vision', name: 'Vision', promise: 'Your big goals, filling up from real progress', href: null, dot: 'bg-violet-400', ring: 'border-violet-400/25' },
]

export const ALL_SECTION_IDS: SectionId[] = SECTIONS.map((s) => s.id)

/** Sections this account shows. Plan is always on; a missing value means all. */
export function enabledSections(value: string[] | null | undefined): SectionId[] {
  const list = Array.isArray(value) ? value : ALL_SECTION_IDS
  const set = new Set<SectionId>(['plan', ...list.filter((v): v is SectionId => ALL_SECTION_IDS.includes(v as SectionId))])
  return ALL_SECTION_IDS.filter((id) => set.has(id))
}

/** The new list after switching one section on or off. Plan stays on. */
export function toggleSectionList(current: string[] | null | undefined, id: SectionId): SectionId[] {
  if (id === 'plan') return enabledSections(current)
  const on = enabledSections(current)
  return on.includes(id) ? on.filter((s) => s !== id) : enabledSections([...on, id])
}

/** The section a page belongs to, for its colour. Pages outside a section use Plan's. */
export function sectionForPath(pathname: string | null | undefined): SectionId {
  const p = pathname ?? '/'
  if (p === '/money' || p.startsWith('/money/')) return 'money'
  if (p === '/body' || p.startsWith('/body/')) return 'body'
  if (p === '/food' || p.startsWith('/food/')) return 'food'
  if (p === '/vision' || p.startsWith('/vision/')) return 'vision'
  return 'plan'
}
