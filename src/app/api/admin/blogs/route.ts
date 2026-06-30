import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server-client'
import { createMainClient } from '@/lib/supabase/main-client'

// Only an active admin (admin_users in the admin auth DB) may review blogs.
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

const COLUMNS =
  'id, practitioner_id, title, slug, excerpt, content, images, cover_image_url, language, status, published_snapshot, review_note, submitted_at, reviewed_at, published_at, created_at, updated_at'

// GET — review queue (pending) + currently-live posts, from the MAIN (care) DB.
export async function GET() {
  try {
    if (!(await requireAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const main = createMainClient()

    const [{ data: pending }, { data: live }, { data: unpublished }] = await Promise.all([
      main.from('blog_posts').select(COLUMNS).eq('status', 'pending').order('submitted_at', { ascending: true }),
      main.from('blog_posts').select(COLUMNS).not('published_snapshot', 'is', null).order('published_at', { ascending: false }),
      main.from('blog_posts').select(COLUMNS).eq('status', 'unpublished').order('reviewed_at', { ascending: false }),
    ])

    const ids = Array.from(new Set([...(pending || []), ...(live || []), ...(unpublished || [])].map((p) => p.practitioner_id)))
    const authors: Record<string, { name: string; avatar_url: string | null }> = {}
    if (ids.length) {
      const { data: users } = await main.from('users').select('id, full_name, email, avatar_url').in('id', ids)
      for (const u of users || []) authors[u.id] = { name: u.full_name || u.email || 'Practitioner', avatar_url: u.avatar_url || null }
    }

    return NextResponse.json({ pending: pending || [], live: live || [], unpublished: unpublished || [], authors })
  } catch (error) {
    console.error('admin/blogs GET error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// POST — { action: 'approve' | 'request_changes' | 'unpublish', postId, note? }
export async function POST(request: Request) {
  try {
    const adminId = await requireAdmin()
    if (!adminId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const body = await request.json() as { action: string; postId: string; note?: string; fields?: { title?: string; excerpt?: string; content?: string; cover_image_url?: string | null } }
    const { action, postId, note } = body
    if (!postId || !action) return NextResponse.json({ error: 'bad_request' }, { status: 400 })

    const main = createMainClient()
    const { data: post } = await main.from('blog_posts').select(COLUMNS).eq('id', postId).maybeSingle()
    if (!post) return NextResponse.json({ error: 'not_found' }, { status: 404 })

    const now = new Date().toISOString()

    // Admin edits the post on the practitioner's behalf — author is unchanged.
    // Saves to the working copy only; the live snapshot updates on approve.
    if (action === 'save') {
      const f = body.fields || {}
      const updates: Record<string, unknown> = {}
      if (typeof f.title === 'string') updates.title = f.title
      if (typeof f.excerpt === 'string') updates.excerpt = f.excerpt
      if (typeof f.content === 'string') updates.content = f.content
      if (f.cover_image_url !== undefined) updates.cover_image_url = f.cover_image_url
      if (Object.keys(updates).length === 0) return NextResponse.json({ ok: true })
      const { error } = await main.from('blog_posts').update(updates).eq('id', postId)
      if (error) throw error
      return NextResponse.json({ ok: true })
    }

    if (action === 'approve') {
      const { data: author } = await main.from('users').select('full_name, email, avatar_url').eq('id', post.practitioner_id).maybeSingle()
      // Public profile: title (headline) + slug for the "View profile" link.
      const { data: profile } = await main.from('practitioner_profiles').select('headline, slug').eq('user_id', post.practitioner_id).maybeSingle()
      const snapshot = {
        title: post.title,
        excerpt: post.excerpt,
        content: post.content,
        images: post.images || [],
        cover_image_url: post.cover_image_url,
        language: post.language,
        author_name: author?.full_name || author?.email || 'A Bloomsline practitioner',
        author_avatar: author?.avatar_url || null,
        author_title: profile?.headline || null,
        author_slug: profile?.slug || null,
      }
      const { error } = await main.from('blog_posts').update({
        status: 'published',
        published_snapshot: snapshot,
        published_at: post.published_at || now,
        reviewed_at: now,
        reviewed_by: adminId,
        review_note: null,
      }).eq('id', postId)
      if (error) throw error
      return NextResponse.json({ ok: true })
    }

    if (action === 'request_changes') {
      const { error } = await main.from('blog_posts').update({
        status: 'changes_requested',
        review_note: (note || '').trim() || 'Please review and resubmit.',
        reviewed_at: now,
        reviewed_by: adminId,
      }).eq('id', postId)
      if (error) throw error
      return NextResponse.json({ ok: true })
    }

    if (action === 'unpublish') {
      // Take it off bloomsline.com but keep it as 'unpublished' (not deleted),
      // so it stays in the admin's Unpublished list and can be re-published.
      const { error } = await main.from('blog_posts').update({
        status: 'unpublished',
        published_snapshot: null,
        reviewed_at: now,
        reviewed_by: adminId,
      }).eq('id', postId)
      if (error) throw error
      return NextResponse.json({ ok: true })
    }

    return NextResponse.json({ error: 'unknown_action' }, { status: 400 })
  } catch (error) {
    console.error('admin/blogs POST error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
