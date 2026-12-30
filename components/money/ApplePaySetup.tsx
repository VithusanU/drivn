'use client'

import { useState } from 'react'
import { Copy, Check, KeyRound } from 'lucide-react'
import { useMoneyStore } from '@/stores/moneyStore'

const ENDPOINT = 'https://getdrivn.app/api/money/capture'

// Sets up instant Apple Pay logging: Drivn makes a private key, and an
// iPhone Shortcuts automation sends each Apple Pay purchase with it.
export default function ApplePaySetup() {
  const hint = useMoneyStore((s) => s.settings?.capture_key_hint ?? null)
  const fetchMoney = useMoneyStore((s) => s.fetch)
  const [key, setKey] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(what)
      setTimeout(() => setCopied(null), 1500)
    } catch {
      // clipboard blocked; the text is on screen to copy by hand
    }
  }

  const makeKey = async () => {
    setBusy(true)
    setError(null)
    const res = await fetch('/api/money/key', { method: 'POST' })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) { setError(data.error ?? 'Could not make a key.'); return }
    setKey(data.key)
    fetchMoney()
  }

  const revoke = async () => {
    setBusy(true)
    await fetch('/api/money/key', { method: 'DELETE' })
    setKey(null)
    setBusy(false)
    fetchMoney()
  }

  return (
    <section className="rounded-3xl p-5 bg-card/60 border border-border/60">
      <div className="flex items-center gap-2">
        <KeyRound className="w-4 h-4 text-sky-400" />
        <h2 className="text-sm font-medium text-foreground">Log Apple Pay purchases as you pay</h2>
      </div>
      <p className="mt-1 text-[12px] text-muted-foreground/70">
        An iPhone Shortcut sends each Apple Pay purchase to Drivn the moment you&apos;re charged. It takes about two minutes to set up.
      </p>

      {key ? (
        <div className="mt-3 rounded-2xl border border-sky-400/30 bg-sky-400/5 p-3">
          <p className="text-[12px] text-foreground/80">Your key. Copy it now, it won&apos;t be shown again.</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="flex-1 truncate text-[11px] font-mono text-foreground/70">{key}</code>
            <button type="button" onClick={() => copy(key, 'key')} className="p-1.5 rounded-lg hover:bg-secondary" aria-label="Copy key">
              {copied === 'key' ? <Check className="w-3.5 h-3.5 text-drivn-green" /> : <Copy className="w-3.5 h-3.5 text-muted-foreground" />}
            </button>
          </div>
        </div>
      ) : hint ? (
        <p className="mt-3 text-[12px] text-muted-foreground">A key ending in <span className="font-mono">{hint}</span> is set up.</p>
      ) : null}

      <ol className="mt-3 space-y-1.5 text-[12px] text-foreground/75 list-decimal pl-4">
        <li>{hint || key ? 'Keep the key you copied, or make a new one below.' : 'Make your key below and copy it.'}</li>
        <li>On your iPhone, open <b>Shortcuts</b>, tap <b>Automation</b>, then <b>New Automation</b> and <b>Transaction</b>. Pick your cards, choose <b>Run Immediately</b>, then <b>New Blank Automation</b>.</li>
        <li>Add <b>Get Contents of URL</b>. Set the URL to the address below and Method to <b>POST</b>.</li>
        <li>Under Headers add <b>Authorization</b> with the value <b>Bearer</b>, a space, then your key.</li>
        <li>Under Request Body choose <b>JSON</b> and add <b>amount</b> (the Shortcut Input&apos;s Amount) and <b>merchant</b> (its Merchant).</li>
        <li>Pay with Apple Pay once. The purchase shows here within seconds.</li>
      </ol>
      <div className="mt-2 flex items-center gap-2 rounded-xl bg-secondary/60 px-3 py-2">
        <code className="flex-1 truncate text-[11px] font-mono text-foreground/70">{ENDPOINT}</code>
        <button type="button" onClick={() => copy(ENDPOINT, 'url')} className="p-1 rounded-lg hover:bg-secondary" aria-label="Copy address">
          {copied === 'url' ? <Check className="w-3.5 h-3.5 text-drivn-green" /> : <Copy className="w-3.5 h-3.5 text-muted-foreground" />}
        </button>
      </div>

      {error && <p className="mt-2 text-[11px] text-destructive/80">{error}</p>}
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={makeKey} disabled={busy} className="px-3 py-1.5 rounded-xl text-[12px] font-medium bg-primary text-primary-foreground disabled:opacity-50">
          {hint || key ? 'Make a new key' : 'Make my key'}
        </button>
        {(hint || key) && (
          <button type="button" onClick={revoke} disabled={busy} className="px-3 py-1.5 rounded-xl text-[12px] text-muted-foreground/70 hover:text-destructive/80">
            Turn the key off
          </button>
        )}
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground/50">
        The key only lets the Shortcut add purchases. It can&apos;t read anything. A new key stops the old one working.
      </p>
    </section>
  )
}
