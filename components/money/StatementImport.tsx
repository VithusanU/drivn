'use client'

import { useRef, useState } from 'react'
import { FileUp } from 'lucide-react'
import { useMoneyStore, type ImportResult } from '@/stores/moneyStore'

// Monthly check: upload the bank's CSV export and Drivn matches each line
// against what was already logged.
export default function StatementImport() {
  const importStatement = useMoneyStore((s) => s.importStatement)
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ImportResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    setResult(null)
    if (file.size > 2_000_000) { setError('That file is too big. Statement exports are usually under 200 KB.'); return }
    if (!/\.csv$/i.test(file.name) && file.type !== 'text/csv') { setError('Choose the CSV export from your bank. PDF statements are coming later.'); return }
    setBusy(true)
    const text = await file.text()
    const res = await importStatement(text, file.name)
    setBusy(false)
    if ('error' in res) setError(res.error)
    else setResult(res)
    if (input.current) input.current.value = ''
  }

  return (
    <section className="rounded-3xl p-5 bg-card/60 border border-border/60">
      <div className="flex items-center gap-2">
        <FileUp className="w-4 h-4 text-section" />
        <h2 className="text-sm font-medium text-foreground">Check against your statement</h2>
      </div>
      <p className="mt-1 text-[12px] text-muted-foreground/70">
        Once a month, download the CSV from TD (EasyWeb, then the account, then Download) and add it here. Drivn ticks off what
        it already has, adds anything it missed, and flags purchases the statement didn&apos;t list.
      </p>
      <input ref={input} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={busy}
        className="mt-3 px-3 py-1.5 rounded-xl text-[12px] font-medium bg-secondary border border-border/50 text-foreground/80 disabled:opacity-50"
      >
        {busy ? 'Checking…' : 'Add statement CSV'}
      </button>
      {error && <p className="mt-2 text-[12px] text-destructive/80">{error}</p>}
      {result && (
        <div className="mt-3 rounded-2xl bg-secondary/50 px-3 py-2.5 text-[12px] text-foreground/80 space-y-0.5">
          <p>{result.total} lines from {result.period.start} to {result.period.end}.</p>
          <p>{result.matched} matched what you&apos;d logged, {result.added} added.</p>
          {result.flagged > 0 && <p className="text-amber-400/90">{result.flagged} logged {result.flagged === 1 ? 'purchase isn’t' : 'purchases aren’t'} on the statement, marked below.</p>}
          {result.alreadyImported > 0 && <p className="text-muted-foreground/60">{result.alreadyImported} lines were already checked in an earlier upload.</p>}
          {result.skipped > 0 && <p className="text-muted-foreground/60">{result.skipped} lines skipped (payments, transfers and deposits).</p>}
        </div>
      )}
    </section>
  )
}
