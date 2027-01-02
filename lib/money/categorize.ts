// Sorting purchases into categories without sending anything to an AI
// service: the user's own past choices first, then a keyword list.

export const DEFAULT_CATEGORIES: { name: string; budget: number | null }[] = [
  { name: 'Groceries', budget: null },
  { name: 'Eating out', budget: null },
  { name: 'Transport', budget: null },
  { name: 'Car', budget: null },
  { name: 'Bills', budget: null },
  { name: 'Shopping', budget: null },
  { name: 'Subscriptions', budget: null },
  { name: 'Health', budget: null },
  { name: 'Fun', budget: null },
  { name: 'Other', budget: null },
]

const KEYWORDS: [string, RegExp][] = [
  ['Groceries', /\b(no ?frills|loblaws?|metro|sobeys|freshco|food basics|walmart|costco|farm boy|t ?& ?t|fortinos|zehrs|real canadian|superstore|grocer|longo'?s|whole foods)\b/i],
  ['Eating out', /\b(tim hortons?|starbucks|mcdonald'?s|uber ?eats|doordash|skip ?the ?dishes|a ?& ?w|subway|wendy'?s|burger|pizza|popeyes|kfc|chipotle|restaurant|cafe|coffee|bar|grill|sushi|shawarma|wings)\b/i],
  // Car before Transport and Bills, for accounts that have a Car category.
  ['Car', /\b(tesla|supercharg\w*|car ?wash|jiffy ?lube|mr\.? ?lube|midas|kal tire|oil change|auto insurance|car insurance|belair ?direct|intact insurance|ontario ?drive|serviceontario|car payment|auto ?loan)\b/i],
  ['Transport', /\b(presto|ttc|go transit|uber(?! ?eats)|lyft|petro|esso|shell|pioneer|ultramar|husky|gas|parking|impark|tesla supercharg|supercharger|407 etr|metrolinx)\b/i],
  ['Bills', /\b(rogers|bell|telus|fido|koodo|freedom mobile|virgin|enbridge|hydro|toronto hydro|alectra|insurance|rent|mortgage|condo fee|property tax)\b/i],
  ['Subscriptions', /\b(netflix|spotify|apple\.com\/bill|apple ?music|icloud|youtube|google ?storage|disney|crave|prime video|amazon prime|openai|chatgpt|claude|anthropic|adobe|microsoft|xbox|playstation|nintendo|patreon)\b/i],
  ['Shopping', /\b(amazon|best ?buy|canadian tire|home ?depot|ikea|winners|marshalls|h ?& ?m|zara|uniqlo|sport ?chek|apple store|shoppers|dollarama|staples|indigo)\b/i],
  ['Health', /\b(pharmacy|rexall|shoppers drug|dental|dentist|clinic|physio|optometr|goodlife|fit ?for ?less|planet fitness|gym)\b/i],
  ['Fun', /\b(cineplex|ticketmaster|steam|eventbrite|bowling|arcade|museum|concert)\b/i],
]

/** A merchant name made comparable: lower case, no store numbers or punctuation. */
export function merchantKey(merchant: string): string {
  return merchant
    .toLowerCase()
    .replace(/#\s*\d+/g, ' ')
    .replace(/\b\d{3,}\b/g, ' ')
    .replace(/[^a-z0-9&' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
}

/** Category name for a merchant, from the user's rules, then keywords. */
export function guessCategory(
  merchant: string,
  rules: Record<string, string>, // merchantKey -> category name
  available?: string[], // the user's category names; a keyword for one they don't have is skipped
): string | null {
  const key = merchantKey(merchant)
  if (rules[key]) return rules[key]
  for (const [name, re] of KEYWORDS) {
    if (available && !available.includes(name)) continue
    if (re.test(merchant)) return name
  }
  return null
}
