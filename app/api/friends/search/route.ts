import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

// Escapes the LIKE wildcards (% and _) and the escape character itself so
// user input is matched literally.
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`)
}

// PostgREST also reads "*" in a like filter as a wildcard, so drop it.
function cleanInput(value: string): string {
  return value.replace(/\*/g, '')
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const q = cleanInput(searchParams.get('q') ?? '').trim()
  if (q.length < 2) return NextResponse.json({ results: [] })

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const admin = createAdminClient()
  // "@name" is a username search; anything else with an @ is an email.
  const isEmail = q.includes('@') && !q.startsWith('@')

  let query = admin
    .from('user_profiles')
    .select('id, full_name, username, avatar_url')
    .neq('id', user.id)
    .limit(8)

  if (isEmail) {
    // Whole-address match only (case-insensitive). Escaping % and _ stops a
    // search like "%@gmail.com" from listing every user with that domain.
    query = query.ilike('email', escapeLike(q))
  } else {
    const handle = (q.startsWith('@') ? q.slice(1) : q).trim()
    if (handle.length < 2) return NextResponse.json({ results: [] })
    // Prefix match on usernames, with the typed text treated literally, so
    // "%" or "_" can't turn the search into "list everyone".
    query = query.ilike('username', `${escapeLike(handle)}%`)
  }

  const { data } = await query
  return NextResponse.json({ results: data ?? [] })
}
