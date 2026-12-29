import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

// Deletes the signed-in user's account and everything Drivn stores for it.
// Every table references auth.users with ON DELETE CASCADE, so removing the
// auth user removes their tasks, habits, plan, push subscriptions, friends
// and the rest. Required by the App Store (5.1.1(v)) and by PIPEDA.
export async function POST(req: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  let confirm = ''
  try {
    confirm = (await req.json())?.confirm ?? ''
  } catch {
    // fall through to the check below
  }
  if (confirm !== 'DELETE') {
    return NextResponse.json({ error: 'Type DELETE to confirm' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { error } = await admin.auth.admin.deleteUser(user.id)
  if (error) {
    console.error('[account delete]', error.message)
    return NextResponse.json({ error: 'Could not delete the account. Please try again.' }, { status: 500 })
  }

  await supabase.auth.signOut()
  return NextResponse.json({ ok: true })
}
