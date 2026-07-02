import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server-client'
import { createMainClient } from '@/lib/supabase/main-client'

// Active admin only (admin_users in the admin auth project).
async function requireAdmin(): Promise<boolean> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return false
  const { data } = await supabase.from('admin_users').select('user_id').eq('user_id', user.id).eq('is_active', true).maybeSingle()
  return !!data
}

interface Row {
  key: string
  name: string
  avatar: string | null
  slug: string
  userId: string | null
  profileId: string | null
  publicId: string | null
  hasAccount: boolean
  isDemo: boolean
  visible: boolean
}

// GET — every practitioner from both sources (self-signup profiles + admin
// directory entries), merged per person, with their demo + directory-visibility
// state. "visible" = shown on /our-practitioners (is_public or is_published).
export async function GET() {
  try {
    if (!(await requireAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const care = createMainClient()

    const [{ data: profs }, { data: pubs }] = await Promise.all([
      care.from('practitioner_profiles').select('id, slug, is_public, user_id'),
      care.from('public_practitioners').select('id, slug, is_published, user_id, full_name, avatar_url'),
    ])

    const userIds = Array.from(new Set([
      ...(profs || []).map((p) => p.user_id as string),
      ...(pubs || []).map((p) => p.user_id as string),
    ].filter(Boolean)))
    const userMap = new Map<string, { name: string; avatar: string | null; isDemo: boolean }>()
    if (userIds.length) {
      const { data: users } = await care.from('users').select('id, full_name, avatar_url, is_demo').in('id', userIds)
      for (const u of users || []) userMap.set(u.id as string, { name: (u.full_name as string) || '', avatar: (u.avatar_url as string) || null, isDemo: u.is_demo === true })
    }

    const persons = new Map<string, Row>()
    for (const p of profs || []) {
      const uid = (p.user_id as string) || null
      const u = uid ? userMap.get(uid) : undefined
      const key = uid ? `u:${uid}` : `prof:${p.id}`
      persons.set(key, {
        key, name: u?.name || '', avatar: u?.avatar || null, slug: p.slug as string,
        userId: uid, profileId: p.id as string, publicId: null,
        hasAccount: !!uid, isDemo: !!u?.isDemo, visible: p.is_public === true,
      })
    }
    for (const p of pubs || []) {
      const uid = (p.user_id as string) || null
      const key = uid ? `u:${uid}` : `pub:${p.id}`
      const existing = persons.get(key)
      if (existing) {
        existing.publicId = p.id as string
        if (!existing.name) existing.name = (p.full_name as string) || ''
        if (!existing.avatar) existing.avatar = (p.avatar_url as string) || null
        if (!existing.slug) existing.slug = p.slug as string
        existing.visible = existing.visible || p.is_published === true
      } else {
        const u = uid ? userMap.get(uid) : undefined
        persons.set(key, {
          key, name: (p.full_name as string) || u?.name || '', avatar: (p.avatar_url as string) || u?.avatar || null, slug: p.slug as string,
          userId: uid, profileId: null, publicId: p.id as string,
          hasAccount: !!uid, isDemo: !!u?.isDemo, visible: p.is_published === true,
        })
      }
    }

    const practitioners = [...persons.values()].filter((r) => r.name).sort((a, b) => a.name.localeCompare(b.name))
    return NextResponse.json({ practitioners })
  } catch (error) {
    console.error('practitioner-directory GET error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

interface Change {
  profileId?: string | null
  publicId?: string | null
  userId?: string | null
  isDemo?: boolean
  visible?: boolean
}

// PATCH — { changes: Change[] } — applies all edits in one request (the admin
// page saves everything at once). Sets demo (on the user) and/or directory
// visibility (is_public / is_published). Turning demo ON forces visibility OFF.
export async function PATCH(request: Request) {
  try {
    if (!(await requireAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const care = createMainClient()

    const body = await request.json() as { changes?: Change[] }
    const changes = Array.isArray(body.changes) ? body.changes : []

    for (const c of changes) {
      const { profileId, publicId, userId } = c
      let visible = c.visible
      if (c.isDemo === true) visible = false // demo → hidden by default

      if (c.isDemo !== undefined && userId) {
        const { error } = await care.from('users').update({ is_demo: c.isDemo }).eq('id', userId)
        if (error) throw error
      }
      if (visible !== undefined) {
        if (profileId) {
          const { error } = await care.from('practitioner_profiles').update({ is_public: visible }).eq('id', profileId)
          if (error) throw error
        }
        if (publicId) {
          const { error } = await care.from('public_practitioners').update({ is_published: visible }).eq('id', publicId)
          if (error) throw error
        }
      }
    }

    return NextResponse.json({ ok: true, count: changes.length })
  } catch (error) {
    console.error('practitioner-directory PATCH error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
