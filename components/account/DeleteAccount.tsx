'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'

// Deletes the account and all of its data, after the user types DELETE.
export default function DeleteAccount() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleDelete = async () => {
    setBusy(true)
    setError(null)
    const res = await fetch('/api/account/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirm: typed }),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      setError(data.error ?? 'Could not delete the account. Please try again.')
      setBusy(false)
      return
    }
    try {
      localStorage.clear()
    } catch {
      // ignore
    }
    router.replace('/login')
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full flex items-center justify-center gap-2 mt-3 py-2.5 text-[12px] text-muted-foreground/50 hover:text-destructive/70 transition-colors"
      >
        <Trash2 className="w-3.5 h-3.5" />
        Delete my account
      </button>
    )
  }

  return (
    <div className="mt-3 rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-4">
      <p className="text-sm text-foreground/80">Delete your account?</p>
      <p className="mt-1 text-[12px] text-muted-foreground/70">
        This removes your account and everything in it: tasks, habits, plans, check-ins, friends and reminders.
        It can&apos;t be undone. Type DELETE to confirm.
      </p>
      <input
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        placeholder="DELETE"
        autoComplete="off"
        className="mt-3 w-full px-3 py-2 rounded-xl border border-border/50 bg-background text-[13px] outline-none focus:border-destructive/40"
      />
      {error && <p className="mt-2 text-[11px] text-destructive/80">{error}</p>}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={handleDelete}
          disabled={typed !== 'DELETE' || busy}
          className={cn(
            'px-3 py-1.5 rounded-xl text-[12px] font-medium',
            'bg-destructive text-destructive-foreground disabled:opacity-40'
          )}
        >
          {busy ? 'Deleting…' : 'Delete everything'}
        </button>
        <button
          type="button"
          onClick={() => { setOpen(false); setTyped(''); setError(null) }}
          className="px-3 py-1.5 rounded-xl text-[12px] text-muted-foreground/60 hover:text-muted-foreground"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}
