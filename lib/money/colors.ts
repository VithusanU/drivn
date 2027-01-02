// One colour per Money category, matching the Spending tracker sheet:
// green groceries, orange eating out, blue gas and transit, red car,
// amber for anything not sorted. Mid-tone shades so they read on both the
// light and the dark theme. A category the user adds gets the next free
// colour from the spare list, in the order the categories are sorted.

export const NOT_SORTED_COLOR = '#F59E0B' // amber

const BY_NAME: [RegExp, string][] = [
  [/^groceries$|grocer/i, '#43A047'], // green
  [/^eating out$|restaurant|takeout|dining|coffee/i, '#FB8C00'], // orange
  [/^transport$|gas|transit|fuel|commute/i, '#1E88E5'], // blue
  [/^car$|\bcar\b|auto|vehicle/i, '#E53935'], // red
  [/^bills?$|utilit|rent|mortgage/i, '#8E24AA'], // purple
  [/^shopping$/i, '#D81B60'], // pink
  [/^subscriptions?$|streaming|membership/i, '#00ACC1'], // cyan
  [/^health$|medical|pharmacy|fitness|gym/i, '#5C6BC0'], // indigo
  [/^fun$|entertainment|hobb/i, '#8D6E63'], // brown
  [/^other$/i, '#78909C'], // blue grey
]

const SPARE = ['#26A69A', '#7E57C2', '#9CCC65', '#FF7043', '#29B6F6', '#EC407A', '#A1887F', '#FFCA28']

export function namedColor(name: string): string | null {
  for (const [re, color] of BY_NAME) if (re.test(name.trim())) return color
  return null
}

/** Colour for every category id, plus null for purchases not sorted yet. */
export function categoryColors(categories: { id: string; name: string; sort_order?: number }[]): Map<string | null, string> {
  const map = new Map<string | null, string>([[null, NOT_SORTED_COLOR]])
  const used = new Set<string>()
  const sorted = [...categories].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
  for (const c of sorted) {
    const named = namedColor(c.name)
    if (named && !used.has(named)) { map.set(c.id, named); used.add(named) }
  }
  let spare = 0
  for (const c of sorted) {
    if (map.has(c.id)) continue
    const free = SPARE.find((s) => !used.has(s)) ?? SPARE[spare++ % SPARE.length]
    map.set(c.id, free)
    used.add(free)
  }
  return map
}
