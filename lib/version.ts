export const APP_VERSION = '0.13.2'

export interface ChangelogEntry {
  version: string
  date: string
  changes: string[]
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '0.13.2',
    date: 'Jan 2027',
    changes: [
      'Each section has its own colour, light and dark: Plan green, Money blue, Body rose, Food orange, Vision violet',
      'The menu shows each tab in its section’s colour, and Money’s buttons and cards are blue',
    ],
  },
  {
    version: '0.13.1',
    date: 'Jan 2027',
    changes: [
      'Each Money category has its own colour: green groceries, orange eating out, blue transport, red car, amber for not sorted',
      'Where it went: this month by category, biggest first; tap one to see just its purchases',
      'Spending by month: six months stacked by category, with your average; tap a month to open it',
      'New Car category for Tesla charging, car insurance and upkeep',
    ],
  },
  {
    version: '0.13.0',
    date: 'Dec 2026',
    changes: [
      'Bills in Money: add rent, phone or insurance with a due date and how often it repeats',
      'Reminders a few days before a bill is due, on the day, and the day after if it isn’t paid',
      'Money shows what’s left after the bills still due this month, and Home shows bills due soon',
      'A payment that fits a bill marks it paid, from Apple Pay, a quick add or a statement',
      'Category choices for a purchase are remembered again',
    ],
  },
  {
    version: '0.12.3',
    date: 'Dec 2026',
    changes: ['New accounts get 7 days of AI planning free'],
  },
  {
    version: '0.12.2',
    date: 'Dec 2026',
    changes: [
      'The sign-in screen says what Drivn is, and links the new Terms page',
      'Your own OpenRouter key now works for AI planning',
      'Clear message instead of an error when AI isn’t open to you yet',
      'Summary is now the Stats view inside Review',
    ],
  },
  {
    version: '0.12.1',
    date: 'Dec 2026',
    changes: [
      'Streaks and “done today” now match what you actually did',
      'Money and Review are on the phone’s bottom bar; the rest sit under More',
      'A calmer Home: fewer cards, and no empty numbers while it loads',
    ],
  },
  {
    version: '0.12.0',
    date: 'Dec 2026',
    changes: [
      'Money: log purchases as you pay, with an iPhone Shortcut for Apple Pay',
      'Quick add for cash, e-transfers and anything else',
      'Monthly budgets per category, and what’s left of your income',
      'Check your TD statement CSV against what you logged',
      'Purchases sort themselves and learn from your fixes',
      'The weekly review shows what you spent',
    ],
  },
  {
    version: '0.11.0',
    date: 'Dec 2026',
    changes: [
      'Your sections on Home: Plan today, with Money, Body, Food and Vision coming soon',
      'Choose which sections show, in Profile',
      'Share my week: a picture of your week’s numbers to post or send',
      'Delete your account and all its data from Profile',
      'A plain privacy policy',
      'Tighter privacy: other people can no longer see your profile details',
    ],
  },
  {
    version: '0.10.0',
    date: 'Dec 2026',
    changes: [
      "Today's plan: a ring that fills as your commitments, habits and tasks get done",
      'Daily commitments: pick up to three things that make today a win',
      'Evening check-in: rate energy, focus and motivation, and mark each commitment',
      'Weekly review: what you promised, what you kept, and your patterns',
      'Plan next week from the review',
    ],
  },
  {
    version: '0.9.0',
    date: 'Jun 2026',
    changes: [
      'Personal events & appointments with reminders',
      'Upcoming this week dashboard widget',
      'Push notifications — even when app is closed',
      'Task notes & descriptions',
      'Recurring tasks (daily, weekly, monthly)',
      'Task templates for common workflows',
      'Focus session history in Summary',
      'Search & flat view for tasks',
      'Bulk complete and archive tasks',
      'Quick wins suggested after completing a task',
      'Estimated vs actual time tracking',
      'Light mode fully supported',
      'Summary page with weekly insights',
      'Habits step added to onboarding',
      'Share your streak with friends',
      'Spotify connect visible in Profile',
      'Version changelog (you are here)',
    ],
  },
  {
    version: '0.8.0',
    date: 'May 2026',
    changes: [
      'AI-powered task recommendations (Beta)',
      'Sticky note scanner — photo to tasks',
      'BYOK — bring your own Groq API key',
      'Undo deleted tasks & habits',
      'Account switching',
      'Blocked task dependencies',
    ],
  },
  {
    version: '0.7.0',
    date: 'Apr 2026',
    changes: [
      'Focus timer with break support',
      'Habit tracking with streaks',
      'Activity heatmap in Summary',
      'Momentum card on dashboard',
      'Quick capture at the bottom of every screen',
    ],
  },
]
