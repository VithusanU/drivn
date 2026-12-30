import { redirect } from 'next/navigation'

// Summary now lives inside Review, as its "Stats" view.
export default function SummaryPage() {
  redirect('/review?view=all')
}
