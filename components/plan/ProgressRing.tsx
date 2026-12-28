'use client'

import { motion } from 'framer-motion'
import { cn } from '@/lib/utils'

interface ProgressRingProps {
  /** 0–1 */
  progress: number
  size?: number
  stroke?: number
  className?: string
  children?: React.ReactNode
}

// A completion ring that fills as the day gets done. Pure SVG so it stays
// crisp at any size; the glow is a blurred copy of the arc underneath.
export default function ProgressRing({ progress, size = 112, stroke = 10, className, children }: ProgressRingProps) {
  const clamped = Math.min(1, Math.max(0, progress))
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const complete = clamped >= 1
  const color = complete ? 'hsl(var(--drivn-green))' : 'hsl(var(--primary))'

  return (
    <div className={cn('relative flex-shrink-0', className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="hsl(var(--border))" strokeOpacity={0.6} strokeWidth={stroke} />
        {clamped > 0 && (
          <motion.circle
            cx={size / 2} cy={size / 2} r={r} fill="none"
            stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c}
            initial={{ strokeDashoffset: c }}
            animate={{ strokeDashoffset: c * (1 - clamped) }}
            transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
            style={{ filter: `drop-shadow(0 0 6px ${color})` }}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {children}
      </div>
    </div>
  )
}
