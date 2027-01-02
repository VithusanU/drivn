'use client'

import Link from 'next/link'
import { cn } from '@/lib/utils'
import { useUserStore } from '@/stores/userStore'
import { SECTIONS, enabledSections } from '@/lib/sections'

// One row of tiles for the live sections beyond Plan (Home is Plan). Sections
// that aren't built yet get one quiet line instead of dead tiles. Sections an
// account switched off in Profile don't show here.
function listNames(names: string[]): string {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

export default function SectionTiles() {
  const profile = useUserStore((s) => s.profile)
  const on = enabledSections(profile?.enabled_sections)
  const chosen = SECTIONS.filter((s) => on.includes(s.id) && s.id !== 'plan')
  const tiles = chosen.filter((s) => s.href)
  const soon = chosen.filter((s) => !s.href).map((s) => s.name)
  if (tiles.length === 0) return null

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
                <span className="w-2 h-2 rounded-full bg-section" />
                <span className="text-[13px] font-medium text-foreground">{s.name}</span>
              </div>
              <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground/70">{s.promise}</p>
              <p className={cn('mt-2 text-[10px] font-medium tracking-wide uppercase', s.href ? 'text-section-ink' : 'text-muted-foreground/50')}>
                {s.href ? 'Open' : 'Coming soon'}
              </p>
            </>
          )
          const cls = cn(
            'snap-start flex-shrink-0 w-[150px] rounded-2xl border border-section/25 bg-section-tint px-3.5 py-3',
            s.href ? 'hover:brightness-105 transition' : 'opacity-80'
          )
          return s.href ? (
            <Link key={s.id} href={s.href} data-section={s.id} className={cls}>{body}</Link>
          ) : (
            <div key={s.id} data-section={s.id} className={cls} aria-disabled="true">{body}</div>
          )
        })}
      </div>
      {soon.length > 0 && (
        <p className="mt-2 text-[11px] text-muted-foreground/60">
          {listNames(soon)} {soon.length === 1 ? 'is' : 'are'} on the way.
        </p>
      )}
    </section>
  )
}
