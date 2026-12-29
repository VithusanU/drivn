'use client'

import Link from 'next/link'
import { cn } from '@/lib/utils'
import { useUserStore } from '@/stores/userStore'
import { SECTIONS, enabledSections } from '@/lib/sections'

// One row of tiles for Drivn's sections. Live sections link in; the rest
// say "Coming soon" so the whole picture shows from day one. Sections an
// account switched off in Profile don't show here.
export default function SectionTiles() {
  const profile = useUserStore((s) => s.profile)
  const on = enabledSections(profile?.enabled_sections)
  const tiles = SECTIONS.filter((s) => on.includes(s.id))
  if (tiles.length <= 1) return null

  return (
    <section aria-label="Your sections">
      <p className="text-[10px] font-medium tracking-[0.12em] uppercase text-muted-foreground mb-3">
        Your sections
      </p>
      <div className="flex gap-2.5 overflow-x-auto pb-1 -mx-1 px-1 snap-x">
        {tiles.map((s) => {
          const body = (
            <>
              <div className="flex items-center gap-2">
                <span className={cn('w-2 h-2 rounded-full', s.dot)} />
                <span className="text-[13px] font-medium text-foreground">{s.name}</span>
              </div>
              <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground/70">{s.promise}</p>
              <p className={cn('mt-2 text-[10px] font-medium tracking-wide uppercase', s.href ? 'text-drivn-green/80' : 'text-muted-foreground/50')}>
                {s.href ? 'Open' : 'Coming soon'}
              </p>
            </>
          )
          const cls = cn(
            'snap-start flex-shrink-0 w-[150px] rounded-2xl border bg-card/60 backdrop-blur px-3.5 py-3',
            s.ring,
            s.href ? 'hover:bg-card transition-colors' : 'opacity-80'
          )
          return s.href ? (
            <Link key={s.id} href={s.href} className={cls}>{body}</Link>
          ) : (
            <div key={s.id} className={cls} aria-disabled="true">{body}</div>
          )
        })}
      </div>
    </section>
  )
}
