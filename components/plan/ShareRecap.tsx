'use client'

import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Download, Share2, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Analytics } from '@/lib/analytics'
import { buildRecap, drawRecap, RECAP_HEIGHT, RECAP_WIDTH } from '@/lib/plan/recap'
import type { WeekRange, WeekSummary } from '@/lib/plan/week'

interface Props {
  range: WeekRange
  summary: WeekSummary
  streak: number
}

async function makeImage(range: WeekRange, summary: WeekSummary, streak: number): Promise<Blob | null> {
  const canvas = document.createElement('canvas')
  canvas.width = RECAP_WIDTH
  canvas.height = RECAP_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  try {
    await document.fonts?.ready
  } catch {
    // fonts not ready; system font is fine
  }
  drawRecap(ctx, buildRecap(range, summary, streak))
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'))
}

// "Share my week": a picture of the week's numbers (no titles or notes)
// to post or send, made on the device.
export default function ShareRecap({ range, summary, streak }: Props) {
  const [open, setOpen] = useState(false)
  const [blob, setBlob] = useState<Blob | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setError(null)
    makeImage(range, summary, streak).then((b) => {
      if (cancelled) return
      if (!b) { setError("Couldn't make the picture on this device."); return }
      setBlob(b)
      setUrl(URL.createObjectURL(b))
    })
    return () => { cancelled = true }
  }, [open, range, summary, streak])

  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])

  const fileName = `drivn-week-${range.start}.png`
  const file = blob ? new File([blob], fileName, { type: 'image/png' }) : null
  const canShare = typeof navigator !== 'undefined' && !!file && !!navigator.canShare?.({ files: [file] })

  const handleShare = async () => {
    if (!file) return
    try {
      await navigator.share({ files: [file], title: 'My week on Drivn' })
      Analytics.recapShared('share')
    } catch {
      // the share sheet was closed
    }
  }

  const handleDownload = () => {
    if (!url) return
    const a = document.createElement('a')
    a.href = url
    a.download = fileName
    a.click()
    Analytics.recapShared('download')
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12px] font-medium bg-secondary border border-border/50 text-foreground/80 hover:border-drivn-green/40 transition-colors"
      >
        <Share2 className="w-3.5 h-3.5" />
        Share my week
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOpen(false)}
          >
            <motion.div
              role="dialog"
              aria-label="Share my week"
              className="w-full max-w-sm rounded-3xl border border-border/50 bg-card p-4"
              initial={{ y: 40 }}
              animate={{ y: 0 }}
              exit={{ y: 40 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-medium text-foreground">Share my week</p>
                <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="p-1 rounded-lg hover:bg-secondary">
                  <X className="w-4 h-4 text-muted-foreground" />
                </button>
              </div>
              <div className="aspect-[4/5] w-full rounded-2xl overflow-hidden bg-secondary">
                {url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={url} alt="Your week on Drivn" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[12px] text-muted-foreground">
                    {error ?? 'Making your picture…'}
                  </div>
                )}
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground/60">
                Only your numbers are shown, never what your commitments were.
              </p>
              <div className="mt-3 flex gap-2">
                {canShare && (
                  <button
                    type="button"
                    onClick={handleShare}
                    className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-[13px] font-medium bg-primary text-primary-foreground"
                  >
                    <Share2 className="w-3.5 h-3.5" /> Share
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDownload}
                  disabled={!url}
                  className={cn(
                    'flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-[13px] font-medium disabled:opacity-40',
                    canShare ? 'bg-secondary text-foreground/80' : 'bg-primary text-primary-foreground'
                  )}
                >
                  <Download className="w-3.5 h-3.5" /> Save picture
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
