'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { X } from 'lucide-react'
import { useTaskStore } from '@/stores/taskStore'
import { useUserStore } from '@/stores/userStore'
import AppHeader from '@/components/layout/AppHeader'
import NextBestAction from '@/components/dashboard/NextBestAction'
import TaskGroups from '@/components/dashboard/TaskGroups'
import HabitStrip from '@/components/dashboard/HabitStrip'
import QuickCapture from '@/components/dashboard/QuickCapture'
import TodayFocus from '@/components/dashboard/TodayFocus'
import UpcomingEvents from '@/components/dashboard/UpcomingEvents'
import MiniCalendar from '@/components/dashboard/MiniCalendar'
import TodayPlan from '@/components/plan/TodayPlan'
import SectionTiles from '@/components/sections/SectionTiles'
import BillsDueSoon from '@/components/money/BillsDueSoon'

const PROFILE_NUDGE_KEY = 'drivn_profile_nudge_dismissed'

export default function HomePage() {
  const router = useRouter()
  const profile = useUserStore((s) => s.profile)
  const tasks = useTaskStore((s) => s.tasks)
  const hasFetched = useTaskStore((s) => s.hasFetched)
  const [nudgeDismissed, setNudgeDismissed] = useState(true) // start hidden to avoid flash

  useEffect(() => {
    setNudgeDismissed(!!localStorage.getItem(PROFILE_NUDGE_KEY))
  }, [])

  useEffect(() => {
    if (!hasFetched || !profile) return
    if (!profile.onboarded_at && tasks.length === 0) {
      router.replace('/onboarding')
    }
  }, [hasFetched, profile, tasks, router])

  const profileIncomplete = profile && !nudgeDismissed && (!profile.full_name || !profile.username)

  const dismissNudge = () => {
    localStorage.setItem(PROFILE_NUDGE_KEY, '1')
    setNudgeDismissed(true)
  }

  return (
    <>
      <AppHeader />

      {/* `home-grid` (see globals.css) keeps the DOM/fetch order identical to
          the mobile visual order — every widget renders exactly once — while
          `grid-template-areas` re-arranges things into a 65/35 two-column
          layout on `lg:`+ screens. Mobile renders this as a plain single
          column stack, pixel-identical to the previous `space-y-6` layout.
          No px-4 here — AppLayout's inner div already provides it.
          No overflow-y-auto — body scrolling handles the page; setting
          overflow-y on this element would implicitly set overflow-x:auto
          and trigger horizontal scroll on narrow viewports. */}
      <div className="home-grid pb-4">
        {/* Profile completeness nudge */}
        {profileIncomplete && (
          <div className="home-grid__nudge flex items-center gap-3 px-3.5 py-2.5 rounded-xl border border-amber-400/20 bg-amber-400/5">
            <span className="text-sm flex-shrink-0">👤</span>
            <p className="flex-1 text-[12px] text-muted-foreground/70">
              Complete your profile so friends can find you.{' '}
              <Link href="/profile" className="text-amber-400/80 underline underline-offset-2">Set up now</Link>
            </p>
            <button onClick={dismissNudge} className="flex-shrink-0 text-muted-foreground/30 hover:text-muted-foreground transition-colors">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Today's plan: completion ring, today's commitments, evening check-in */}
        <div className="home-grid__plan">
          <TodayPlan />
        </div>

        {/* Drivn's live sections beyond Plan (Money today) */}
        <div className="home-grid__sections empty:hidden">
          <BillsDueSoon />
          <SectionTiles />
        </div>

        {/* Core: Next Best Action — anchors the left "do stuff" spine on desktop */}
        <div className="home-grid__nba">
          <NextBestAction />
        </div>

        {/* Upcoming events this week — top of the right context rail on desktop */}
        <div className="home-grid__upcoming">
          <UpcomingEvents />
        </div>

        {/* Today's Focus — hard deadlines + tasks due today */}
        <div className="home-grid__todayfocus">
          <TodayFocus />
        </div>

        {/* Task Groups: Now / Soon / Later — spans the full left column height on desktop */}
        <div className="home-grid__taskgroups">
          <TaskGroups />
        </div>

        {/* Month at a glance — desktop rail only, beside the task list */}
        <div className="hidden lg:block home-grid__calendar">
          <MiniCalendar />
        </div>

        {/* Habits strip */}
        <section className="home-grid__habits">
          <p className="text-[10px] font-medium tracking-[0.12em] uppercase text-muted-foreground mb-3">
            Today&apos;s habits
          </p>
          <HabitStrip />
        </section>
      </div>

      {/* Persistent quick capture */}
      <QuickCapture />
    </>
  )
}
