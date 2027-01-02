import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

// The admin page used to read and change every user's Spotify and beta
// requests straight from the browser, which needed database rules that let
// anyone do the same. It now goes through here, and only the owner's
// account gets an answer.
const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? 'vithusan.business@gmail.com'

async function requireAdmin() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user || !user.email || user.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) return null
  return user
}

export async function GET() {
  if (!(await requireAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const admin = createAdminClient()
  // get_admin_metrics can only be called by the service role (migration 029),
  // so the counts come from here rather than straight from the browser.
  const [spotify, beta, metrics] = await Promise.all([
    admin.from('spotify_requests').select('*').order('created_at', { ascending: false }),
    admin.from('beta_requests').select('*').order('requested_at', { ascending: false }),
    admin.rpc('get_admin_metrics'),
  ])
  return NextResponse.json({
    spotify: spotify.data ?? [],
    beta: beta.data ?? [],
    metrics: metrics.error ? null : metrics.data ?? null,
  })
}

type Body =
  | { kind: 'spotify'; id: string; status: 'approved' | 'denied' }
  | { kind: 'beta'; id: string; status: 'approved' | 'denied' }

export async function POST(req: Request) {
  if (!(await requireAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  let body: Body
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  }
  if (!body?.id || (body.status !== 'approved' && body.status !== 'denied')) {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  }
  const admin = createAdminClient()

  if (body.kind === 'spotify') {
    const { error } = await admin.from('spotify_requests').update({ status: body.status }).eq('id', body.id)
    if (error) return NextResponse.json({ error: 'Update failed' }, { status: 500 })
    return NextResponse.json({ ok: true })
  }

  if (body.kind === 'beta') {
    const reviewedAt = new Date().toISOString()
    const { data: request, error } = await admin
      .from('beta_requests')
      .update({ status: body.status, reviewed_at: reviewedAt })
      .eq('id', body.id)
      .select('user_id')
      .single()
    if (error || !request) return NextResponse.json({ error: 'Update failed' }, { status: 500 })
    await admin
      .from('user_profiles')
      .update({ beta_access: body.status === 'approved' })
      .eq('id', request.user_id)
    return NextResponse.json({ ok: true, reviewed_at: reviewedAt })
  }

  return NextResponse.json({ error: 'Bad request' }, { status: 400 })
}
