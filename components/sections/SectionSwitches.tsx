'use client'

import { cn } from '@/lib/utils'
import { useUserStore } from '@/stores/userStore'
import { SECTIONS, enabledSections } from '@/lib/sections'

// Profile list that switches each section's Home tile on or off.
// Plan is the core of the app, so it can't be switched off.
export default function SectionSwitches() {
  const profile = useUserStore((s) => s.profile)
  const toggleSection = useUserStore((s) => s.toggleSection)
  const on = enabledSections(profile?.enabled_sections)

  return (
    <>
      <p className="text-[10px] font-medium tracking-[0.12em] uppercase text-muted-foreground mb-3 mt-8">
        Sections
      </p>
      <div className="rounded-2xl border border-border/50 overflow-hidden">
        {SECTIONS.map((s, i) => {
          const isOn = on.includes(s.id)
          const locked = s.id === 'plan'
          return (
            <button
              key={s.id}
              type="button"
              role="switch"
              aria-checked={isOn}
              disabled={locked}
              onClick={() => toggleSection(s.id)}
              data-section={s.id}
              className={cn(
                'w-full flex items-center justify-between px-4 py-3.5 text-sm text-foreground/65',
                'hover:bg-secondary/50 transition-colors',
                i < SECTIONS.length - 1 && 'border-b border-border/50',
                locked && 'cursor-default hover:bg-transparent'
              )}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-2 h-2 rounded-full flex-shrink-0 bg-section" />
                <span>{s.name}</span>
                {!s.href && <span className="text-[11px] text-muted-foreground/45">Coming soon</span>}
              </div>
              <span className={cn('text-xs font-medium', isOn ? 'text-section-ink' : 'text-muted-foreground/50')}>
                {locked ? 'Always on' : isOn ? 'On' : 'Off'}
              </span>
            </button>
          )
        })}
      </div>
    </>
  )
}
