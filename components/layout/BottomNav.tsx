'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Home, Heart, User, ShieldCheck, BarChart2, Users, CalendarClock, ClipboardCheck, Wallet, MoreHorizontal, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { APP_VERSION } from '@/lib/version'
import { enabledSections } from '@/lib/sections'
import ThemeToggle from './ThemeToggle'
import { useUserStore } from '@/stores/userStore'

type NavItem = { href: string; label: string; icon: typeof Home }

const ADMIN_EMAIL = process.env.NEXT_PUBLIC_ADMIN_EMAIL ?? 'vithusan.business@gmail.com'
const VERSION_KEY = 'drivn_seen_version'

// The phone bar keeps the things used every day: Home, Habits, Money (when
// it's switched on) and the weekly Review. Everything else sits under More,
// so no tab has to shrink to an unreadable size.
export default function BottomNav() {
  const pathname = usePathname()
  const profile = useUserStore((s) => s.profile)
  const [hasNewVersion, setHasNewVersion] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)

  useEffect(() => {
    const seen = localStorage.getItem(VERSION_KEY)
    setHasNewVersion(seen !== APP_VERSION)
  }, [])

  // Mark as seen when user visits profile
  useEffect(() => {
    if (pathname === '/profile' && hasNewVersion) {
      localStorage.setItem(VERSION_KEY, APP_VERSION)
      setHasNewVersion(false)
    }
  }, [pathname, hasNewVersion])

  // Close the More sheet whenever the page changes.
  useEffect(() => { setMoreOpen(false) }, [pathname])

  const moneyOn = enabledSections(profile?.enabled_sections).includes('money')

  const primary: NavItem[] = [
    { href: '/', label: 'Home', icon: Home },
    { href: '/habits', label: 'Habits', icon: Heart },
    ...(moneyOn ? [{ href: '/money', label: 'Money', icon: Wallet }] : []),
    { href: '/review', label: 'Review', icon: ClipboardCheck },
  ]

  const more: NavItem[] = [
    { href: '/schedule', label: 'Schedule', icon: CalendarClock },
    { href: '/friends', label: 'Friends', icon: Users },
    { href: '/summary', label: 'Summary', icon: BarChart2 },
    { href: '/profile', label: 'Profile', icon: User },
    ...(profile?.email === ADMIN_EMAIL ? [{ href: '/admin', label: 'Admin', icon: ShieldCheck }] : []),
  ]

  const moreActive = more.some((m) => m.href === pathname)

  const itemClass = (active: boolean) => cn(
    'flex-1 min-w-0 flex flex-col items-center gap-1 px-1 py-2 touch-target',
    'transition-colors duration-150',
    active ? 'text-primary' : 'text-muted-foreground'
  )

  return (
    <>
      {moreOpen && (
        <div className="md:hidden fixed inset-0 z-40" role="dialog" aria-label="More pages">
          <button
            className="absolute inset-0 bg-black/40"
            aria-label="Close"
            onClick={() => setMoreOpen(false)}
          />
          <div className="absolute left-0 right-0 bottom-0 rounded-t-3xl border-t border-border bg-background px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+76px)]">
            <div className="flex items-center justify-between mb-2">
              <p className="text-[11px] font-medium tracking-[0.12em] uppercase text-muted-foreground">More</p>
              <div className="flex items-center gap-1">
                <ThemeToggle />
                <button onClick={() => setMoreOpen(false)} className="p-2 text-muted-foreground" aria-label="Close">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1">
              {more.map(({ href, label, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  className={cn(
                    'flex items-center gap-3 px-2 py-3 rounded-xl text-[15px]',
                    pathname === href ? 'text-primary' : 'text-foreground'
                  )}
                >
                  <Icon className="w-5 h-5" strokeWidth={1.5} />
                  <span className="flex-1">{label}</span>
                  {href === '/profile' && hasNewVersion && (
                    <span className="text-[11px] text-drivn-green">What&apos;s new</span>
                  )}
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}

      <nav className={cn(
        'md:hidden fixed bottom-0 left-0 right-0',
        'bg-background/95 backdrop-blur-sm border-t border-border',
        'flex items-center justify-around pb-safe z-50',
        // `min-h` (not `h`) — `.pb-safe` adds env(safe-area-inset-bottom) as
        // padding-bottom, which a fixed height would eat into on notched phones.
        'min-h-[60px]'
      )}>
        {primary.map(({ href, label, icon: Icon }) => {
          const isActive = pathname === href
          return (
            <Link key={href} href={href} className={itemClass(isActive)}>
              <Icon className="w-5 h-5" strokeWidth={isActive ? 2 : 1.5} />
              <span className="text-[10px] font-medium truncate max-w-full">{label}</span>
            </Link>
          )
        })}
        <button
          type="button"
          onClick={() => setMoreOpen((v) => !v)}
          className={itemClass(moreOpen || moreActive)}
          aria-expanded={moreOpen}
          aria-label="More pages"
        >
          <div className="relative">
            <MoreHorizontal className="w-5 h-5" strokeWidth={moreOpen || moreActive ? 2 : 1.5} />
            {hasNewVersion && (
              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-drivn-green border border-background" />
            )}
          </div>
          <span className="text-[10px] font-medium">More</span>
        </button>
      </nav>
    </>
  )
}
