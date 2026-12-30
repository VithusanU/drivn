import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { newCaptureKey } from '@/lib/money/captureKey'

// Makes (or replaces) the user's Apple Pay capture key and returns it once.
export async function POST() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: settings } = await supabase.from('money_settings').select('consent_at').eq('user_id', user.id).maybeSingle()
  if (!settings?.consent_at) return NextResponse.json({ error: 'Turn Money on first' }, { status: 400 })

  const { key, hash, hint } = newCaptureKey()
  const { error } = await supabase
    .from('money_settings')
    .update({ capture_key_hash: hash, capture_key_hint: hint })
    .eq('user_id', user.id)
  if (error) return NextResponse.json({ error: 'Could not make a key' }, { status: 500 })
  return NextResponse.json({ key, hint })
}

// Turns the key off, so the Shortcut stops working until a new key is made.
export async function DELETE() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  await supabase.from('money_settings').update({ capture_key_hash: null, capture_key_hint: null }).eq('user_id', user.id)
  return NextResponse.json({ ok: true })
}
