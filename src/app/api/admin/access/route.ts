import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server-client'
import { createClient as createServiceClient } from '@supabase/supabase-js'

// Admin-project service client (admin_users lives in this project).
function adminDb() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  )
}

// Resolve the signed-in user to an admin_users record. Handles email invites:
// a row added by email (user_id null) gets linked to the user on first sign-in.
export async function GET() {
  try {
    const supa = await createClient()
    const { data: { user } } = await supa.auth.getUser()
    if (!user) return NextResponse.json({ admin: null }, { status: 401 })

    const db = adminDb()

    // 1) Already linked by user_id?
    const { data: byId } = await db.from('admin_users').select('*').eq('user_id', user.id).maybeSingle()
    if (byId) {
      return NextResponse.json({ admin: byId.is_active === false ? null : byId })
    }

    // 2) Pending invite by email (user_id not yet linked) → link it now.
    if (user.email) {
      const { data: byEmail } = await db
        .from('admin_users')
        .select('*')
        .ilike('email', user.email)
        .is('user_id', null)
        .maybeSingle()
      if (byEmail) {
        const { data: linked } = await db
          .from('admin_users')
          .update({ user_id: user.id })
          .eq('id', byEmail.id)
          .select('*')
          .single()
        return NextResponse.json({ admin: (linked && linked.is_active === false) ? null : linked })
      }
    }

    return NextResponse.json({ admin: null })
  } catch (error) {
    console.error('admin/access error:', error)
    return NextResponse.json({ admin: null }, { status: 500 })
  }
}
