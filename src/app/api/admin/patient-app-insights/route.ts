import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server-client'

const DAY_MS = 24 * 60 * 60 * 1000
const RANGE_DAYS = 30

export async function GET() {
  try {
    const supabase = createAdminClient()

    // Real practitioners — every metric is scoped to their members so
    // demo accounts don't pollute the numbers.
    const { data: practRows } = await supabase
      .from('users')
      .select('id, full_name, email')
      .eq('user_type', 'mentor')
      .eq('is_demo', false)
    const practs = practRows || []
    const practIds = practs.map(p => p.id)
    const practById = new Map(practs.map(p => [p.id, p]))

    // Members of those practitioners. moments.user_id and
    // stories.author_id are auth user ids — same id space as
    // members.user_id, so we use that as the bridge.
    const { data: memberRows } = await supabase
      .from('members')
      .select('id, user_id, first_name, last_name, practitioner_id')
      .in('practitioner_id', practIds)
      .not('user_id', 'is', null)
    const members = (memberRows || []) as Array<{
      id: string
      user_id: string
      first_name: string | null
      last_name: string | null
      practitioner_id: string
    }>
    const memberUserIds = members.map(m => m.user_id)
    const userToMember = new Map(members.map(m => [m.user_id, m]))

    if (memberUserIds.length === 0) {
      return NextResponse.json({
        kpis: { totalMoments: 0, totalStories: 0, activePatients: 0, sharedMoments: 0 },
        dailyActivity: [],
        practitionerLeaderboard: [],
        recentActivity: [],
      })
    }

    const now = new Date()
    const sevenDaysAgo = new Date(now.getTime() - 7 * DAY_MS).toISOString()
    const rangeStart = new Date(now.getTime() - RANGE_DAYS * DAY_MS).toISOString()

    // KPI totals (all-time) + range data in parallel.
    const [
      { count: totalMoments },
      { count: totalStories },
      { count: sharedMomentsTotal },
      { data: recentMoments7d },
      { data: recentStories7d },
      { data: rangeMoments },
      { data: rangeStories },
      { data: rangeShared },
    ] = await Promise.all([
      supabase.from('moments').select('id', { count: 'exact', head: true }).in('user_id', memberUserIds),
      supabase.from('stories').select('id', { count: 'exact', head: true }).in('author_id', memberUserIds),
      supabase.from('moments').select('id', { count: 'exact', head: true }).in('user_id', memberUserIds).not('shared_with_practitioner_at', 'is', null),
      supabase.from('moments').select('user_id').in('user_id', memberUserIds).gte('created_at', sevenDaysAgo),
      supabase.from('stories').select('author_id').in('author_id', memberUserIds).gte('created_at', sevenDaysAgo),
      supabase.from('moments').select('id, user_id, type, created_at').in('user_id', memberUserIds).gte('created_at', rangeStart).order('created_at', { ascending: false }),
      supabase.from('stories').select('id, author_id, title, created_at').in('author_id', memberUserIds).gte('created_at', rangeStart).order('created_at', { ascending: false }),
      supabase.from('moments').select('user_id, shared_with_practitioner_at').in('user_id', memberUserIds).not('shared_with_practitioner_at', 'is', null).gte('shared_with_practitioner_at', rangeStart),
    ])

    const activeUserIds = new Set<string>()
    for (const r of (recentMoments7d || [])) activeUserIds.add(r.user_id)
    for (const r of (recentStories7d || [])) activeUserIds.add(r.author_id)
    const activePatients = activeUserIds.size

    // Daily activity buckets for last 30 days (oldest first).
    const dayKey = (iso: string) => iso.split('T')[0]
    const dayBuckets = new Map<string, { date: string; moments: number; stories: number }>()
    for (let i = RANGE_DAYS - 1; i >= 0; i--) {
      const d = new Date(now.getTime() - i * DAY_MS)
      const k = d.toISOString().split('T')[0]
      dayBuckets.set(k, { date: k, moments: 0, stories: 0 })
    }
    for (const m of (rangeMoments || [])) {
      const b = dayBuckets.get(dayKey(m.created_at))
      if (b) b.moments++
    }
    for (const s of (rangeStories || [])) {
      const b = dayBuckets.get(dayKey(s.created_at))
      if (b) b.stories++
    }
    const dailyActivity = Array.from(dayBuckets.values())

    // Practitioner leaderboard — aggregate the 30d activity per practitioner.
    type LeaderRow = {
      id: string
      name: string
      email: string
      members: number
      moments: number
      stories: number
      sharedMoments: number
      lastActivity: string | null
    }
    const leaders = new Map<string, LeaderRow>()
    for (const p of practs) {
      leaders.set(p.id, {
        id: p.id,
        name: p.full_name || 'Unnamed',
        email: p.email || '',
        members: 0,
        moments: 0,
        stories: 0,
        sharedMoments: 0,
        lastActivity: null,
      })
    }
    for (const mem of members) {
      const row = leaders.get(mem.practitioner_id)
      if (row) row.members++
    }
    const bumpActivity = (row: LeaderRow | undefined, ts: string) => {
      if (!row) return
      if (!row.lastActivity || ts > row.lastActivity) row.lastActivity = ts
    }
    for (const m of (rangeMoments || [])) {
      const mem = userToMember.get(m.user_id)
      if (!mem) continue
      const row = leaders.get(mem.practitioner_id)
      if (!row) continue
      row.moments++
      bumpActivity(row, m.created_at)
    }
    for (const s of (rangeStories || [])) {
      const mem = userToMember.get(s.author_id)
      if (!mem) continue
      const row = leaders.get(mem.practitioner_id)
      if (!row) continue
      row.stories++
      bumpActivity(row, s.created_at)
    }
    for (const sm of (rangeShared || [])) {
      const mem = userToMember.get(sm.user_id)
      if (!mem) continue
      const row = leaders.get(mem.practitioner_id)
      if (!row) continue
      row.sharedMoments++
    }
    const practitionerLeaderboard = Array.from(leaders.values())
      .sort((a, b) => (b.moments + b.stories) - (a.moments + a.stories))

    // Recent activity stream — last 25 events across moments + stories.
    type ActivityItem = {
      id: string
      type: 'moment' | 'story'
      subtype: string
      memberName: string
      memberId: string | null
      practitionerId: string | null
      practitionerName: string
      createdAt: string
      title: string | null
    }
    const activity: ActivityItem[] = []
    for (const m of (rangeMoments || [])) {
      const mem = userToMember.get(m.user_id)
      const prac = mem ? practById.get(mem.practitioner_id) : null
      activity.push({
        id: `m:${m.id}`,
        type: 'moment',
        subtype: m.type || 'moment',
        memberName: mem ? `${mem.first_name || ''} ${mem.last_name || ''}`.trim() || '—' : '—',
        memberId: mem?.id || null,
        practitionerId: mem?.practitioner_id || null,
        practitionerName: prac?.full_name || '',
        createdAt: m.created_at,
        title: null,
      })
    }
    for (const s of (rangeStories || [])) {
      const mem = userToMember.get(s.author_id)
      const prac = mem ? practById.get(mem.practitioner_id) : null
      activity.push({
        id: `s:${s.id}`,
        type: 'story',
        subtype: 'story',
        memberName: mem ? `${mem.first_name || ''} ${mem.last_name || ''}`.trim() || '—' : '—',
        memberId: mem?.id || null,
        practitionerId: mem?.practitioner_id || null,
        practitionerName: prac?.full_name || '',
        createdAt: s.created_at,
        title: s.title || null,
      })
    }
    activity.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    const recentActivity = activity.slice(0, 25)

    return NextResponse.json({
      kpis: {
        totalMoments: totalMoments || 0,
        totalStories: totalStories || 0,
        activePatients,
        sharedMoments: sharedMomentsTotal || 0,
      },
      dailyActivity,
      practitionerLeaderboard,
      recentActivity,
    })
  } catch (error) {
    console.error('Error fetching patient-app insights:', error)
    return NextResponse.json({ error: 'Failed to fetch insights' }, { status: 500 })
  }
}
