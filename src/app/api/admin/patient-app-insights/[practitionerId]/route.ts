import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server-client'

const DAY_MS = 24 * 60 * 60 * 1000
const RANGE_DAYS = 30

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ practitionerId: string }> },
) {
  try {
    const { practitionerId } = await context.params
    if (!practitionerId) {
      return NextResponse.json({ error: 'Missing practitionerId' }, { status: 400 })
    }

    const supabase = createAdminClient()

    // Practitioner profile. last_sign_in_at lives on auth.users so we
    // fetch it separately via the service-role admin API.
    const { data: prac, error: pracErr } = await supabase
      .from('users')
      .select('id, full_name, email, created_at')
      .eq('id', practitionerId)
      .eq('user_type', 'mentor')
      .single()
    if (pracErr || !prac) {
      return NextResponse.json({ error: 'Practitioner not found' }, { status: 404 })
    }
    let lastSignInAt: string | null = null
    try {
      const { data: authUser } = await supabase.auth.admin.getUserById(practitionerId)
      lastSignInAt = authUser?.user?.last_sign_in_at || null
    } catch {}

    // Members under this practitioner.
    const { data: memberRows } = await supabase
      .from('members')
      .select('id, user_id, first_name, last_name, email, created_at, last_session_at, status')
      .eq('practitioner_id', practitionerId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
    const members = (memberRows || []) as Array<{
      id: string
      user_id: string | null
      first_name: string | null
      last_name: string | null
      email: string | null
      created_at: string
      last_session_at: string | null
      status: string | null
    }>
    const memberUserIds = members.map(m => m.user_id).filter((x): x is string => !!x)

    const now = new Date()
    const rangeStart = new Date(now.getTime() - RANGE_DAYS * DAY_MS).toISOString()

    // Empty roster — return early with skeleton.
    if (memberUserIds.length === 0) {
      return NextResponse.json({
        practitioner: {
          id: prac.id,
          name: prac.full_name || 'Unnamed',
          email: prac.email || '',
          createdAt: prac.created_at,
          lastSignInAt: lastSignInAt,
        },
        patients: [],
        dailyActivity: Array.from({ length: RANGE_DAYS }, (_, i) => {
          const d = new Date(now.getTime() - (RANGE_DAYS - 1 - i) * DAY_MS)
          return { date: d.toISOString().split('T')[0], moments: 0, stories: 0 }
        }),
        recentActivity: [],
      })
    }

    // ALL moments + ALL stories (across all time) so we can compute
    // per-patient totals. Range data is filtered in JS afterwards.
    const [{ data: allMoments }, { data: allStories }] = await Promise.all([
      supabase.from('moments').select('id, user_id, type, created_at, shared_with_practitioner_at, moods').in('user_id', memberUserIds).order('created_at', { ascending: false }),
      supabase.from('stories').select('id, author_id, title, created_at').in('author_id', memberUserIds).order('created_at', { ascending: false }),
    ])
    const moments = allMoments || []
    const stories = allStories || []

    // Per-patient aggregation.
    type PatientRow = {
      id: string
      userId: string | null
      name: string
      email: string
      joinedAt: string
      lastSessionAt: string | null
      status: string | null
      moments: number
      stories: number
      sharedMoments: number
      lastActivity: string | null
    }
    const byUser = new Map<string, PatientRow>()
    for (const m of members) {
      if (!m.user_id) continue
      byUser.set(m.user_id, {
        id: m.id,
        userId: m.user_id,
        name: `${m.first_name || ''} ${m.last_name || ''}`.trim() || '—',
        email: m.email || '',
        joinedAt: m.created_at,
        lastSessionAt: m.last_session_at,
        status: m.status,
        moments: 0,
        stories: 0,
        sharedMoments: 0,
        lastActivity: null,
      })
    }
    const bump = (row: PatientRow | undefined, ts: string) => {
      if (!row) return
      if (!row.lastActivity || ts > row.lastActivity) row.lastActivity = ts
    }
    for (const m of moments) {
      const row = byUser.get(m.user_id)
      if (!row) continue
      row.moments++
      if (m.shared_with_practitioner_at) row.sharedMoments++
      bump(row, m.created_at)
    }
    for (const s of stories) {
      const row = byUser.get(s.author_id)
      if (!row) continue
      row.stories++
      bump(row, s.created_at)
    }

    // Include patients with no linked user (signed up but never logged
    // into the mobile app) too — they get zero counts. Drop the
    // duplicate when user_id IS set.
    const patientsWithUser = Array.from(byUser.values())
    const patientsNoUser: PatientRow[] = members
      .filter(m => !m.user_id)
      .map(m => ({
        id: m.id,
        userId: null,
        name: `${m.first_name || ''} ${m.last_name || ''}`.trim() || '—',
        email: m.email || '',
        joinedAt: m.created_at,
        lastSessionAt: m.last_session_at,
        status: m.status,
        moments: 0,
        stories: 0,
        sharedMoments: 0,
        lastActivity: null,
      }))
    const patients = [...patientsWithUser, ...patientsNoUser]
      .sort((a, b) => (b.moments + b.stories) - (a.moments + a.stories))

    // Daily activity for last 30 days, this practitioner only.
    const dayKey = (iso: string) => iso.split('T')[0]
    const dayBuckets = new Map<string, { date: string; moments: number; stories: number }>()
    for (let i = RANGE_DAYS - 1; i >= 0; i--) {
      const d = new Date(now.getTime() - i * DAY_MS)
      const k = d.toISOString().split('T')[0]
      dayBuckets.set(k, { date: k, moments: 0, stories: 0 })
    }
    for (const m of moments) {
      if (m.created_at < rangeStart) continue
      const b = dayBuckets.get(dayKey(m.created_at))
      if (b) b.moments++
    }
    for (const s of stories) {
      if (s.created_at < rangeStart) continue
      const b = dayBuckets.get(dayKey(s.created_at))
      if (b) b.stories++
    }
    const dailyActivity = Array.from(dayBuckets.values())

    // Recent activity stream — last 25 events.
    type ActivityItem = {
      id: string
      type: 'moment' | 'story'
      subtype: string
      memberName: string
      memberId: string | null
      createdAt: string
      title: string | null
    }
    const activity: ActivityItem[] = []
    for (const m of moments.slice(0, 50)) {
      const row = byUser.get(m.user_id)
      activity.push({
        id: `m:${m.id}`,
        type: 'moment',
        subtype: m.type || 'moment',
        memberName: row?.name || '—',
        memberId: row?.id || null,
        createdAt: m.created_at,
        title: null,
      })
    }
    for (const s of stories.slice(0, 50)) {
      const row = byUser.get(s.author_id)
      activity.push({
        id: `s:${s.id}`,
        type: 'story',
        subtype: 'story',
        memberName: row?.name || '—',
        memberId: row?.id || null,
        createdAt: s.created_at,
        title: s.title || null,
      })
    }
    activity.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    const recentActivity = activity.slice(0, 25)

    return NextResponse.json({
      practitioner: {
        id: prac.id,
        name: prac.full_name || 'Unnamed',
        email: prac.email || '',
        createdAt: prac.created_at,
        lastSignInAt: lastSignInAt,
      },
      patients,
      dailyActivity,
      recentActivity,
    })
  } catch (error) {
    console.error('Error fetching practitioner detail:', error)
    return NextResponse.json({ error: 'Failed to fetch detail' }, { status: 500 })
  }
}
