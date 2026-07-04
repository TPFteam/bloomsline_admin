import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server-client'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { createMainClient } from '@/lib/supabase/main-client'

// Reviews live on the ADMIN project (practitioner_reviews), NOT the main/care DB.
function adminProjectDb() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  )
}

const COLUMNS =
  'id, practitioner_id, rating, content, consent_publish, status, review_note, submitted_at, reviewed_at, reviewed_by, published_at, created_at, updated_at'

type ReviewRow = {
  id: string
  practitioner_id: string
  rating: number | null
  content: string
  consent_publish: boolean
  status: string
  review_note: string | null
  submitted_at: string | null
  reviewed_at: string | null
  published_at: string | null
}

async function requireAdmin(): Promise<string | null> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data } = await supabase
    .from('admin_users')
    .select('user_id')
    .eq('user_id', user.id)
    .eq('is_active', true)
    .maybeSingle()
  return data ? user.id : null
}

// GET — pending, published, unpublished reviews + author names (from MAIN).
export async function GET() {
  try {
    if (!(await requireAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const db = adminProjectDb()

    const [pendingRes, liveRes, unpubRes] = await Promise.all([
      db.from('practitioner_reviews').select(COLUMNS).eq('status', 'pending').order('submitted_at', { ascending: true }),
      db.from('practitioner_reviews').select(COLUMNS).eq('status', 'published').order('published_at', { ascending: false }),
      db.from('practitioner_reviews').select(COLUMNS).eq('status', 'unpublished').order('reviewed_at', { ascending: false }),
    ])
    const pending = (pendingRes.data || []) as unknown as ReviewRow[]
    const live = (liveRes.data || []) as unknown as ReviewRow[]
    const unpublished = (unpubRes.data || []) as unknown as ReviewRow[]
    const all = [...pending, ...live, ...unpublished]

    const ids = Array.from(new Set(all.map((r) => r.practitioner_id)))
    const authors: Record<string, { name: string; avatar_url: string | null }> = {}
    if (ids.length) {
      const main = createMainClient()
      const { data: users } = await main.from('users').select('id, full_name, email, avatar_url').in('id', ids)
      for (const u of users || []) authors[u.id] = { name: u.full_name || u.email || 'Practitioner', avatar_url: u.avatar_url || null }
    }

    return NextResponse.json({ pending, live, unpublished, authors })
  } catch (error) {
    console.error('admin/reviews GET error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// POST — { action: 'approve' | 'request_changes' | 'unpublish', id, note? }
export async function POST(request: Request) {
  try {
    const adminId = await requireAdmin()
    if (!adminId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const body = await request.json() as { action: string; id: string; note?: string }
    const { action, id, note } = body
    if (!id || !action) return NextResponse.json({ error: 'bad_request' }, { status: 400 })

    const db = adminProjectDb()
    const now = new Date().toISOString()

    if (action === 'approve') {
      const { data: cur } = await db.from('practitioner_reviews').select('published_at, consent_publish').eq('id', id).maybeSingle()
      // A review can only go public if the practitioner consented.
      if (!cur?.consent_publish) return NextResponse.json({ error: 'no_consent' }, { status: 400 })
      const { error } = await db.from('practitioner_reviews').update({
        status: 'published',
        published_at: (cur?.published_at as string | null) || now,
        reviewed_at: now,
        reviewed_by: adminId,
        review_note: null,
      }).eq('id', id)
      if (error) throw error
      return NextResponse.json({ ok: true })
    }

    if (action === 'request_changes') {
      const { error } = await db.from('practitioner_reviews').update({
        status: 'changes_requested',
        review_note: (note || '').trim() || 'Please review and resubmit.',
        reviewed_at: now,
        reviewed_by: adminId,
      }).eq('id', id)
      if (error) throw error
      return NextResponse.json({ ok: true })
    }

    if (action === 'unpublish') {
      const { error } = await db.from('practitioner_reviews').update({
        status: 'unpublished',
        reviewed_at: now,
        reviewed_by: adminId,
      }).eq('id', id)
      if (error) throw error
      return NextResponse.json({ ok: true })
    }

    return NextResponse.json({ error: 'unknown_action' }, { status: 400 })
  } catch (error) {
    console.error('admin/reviews POST error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
