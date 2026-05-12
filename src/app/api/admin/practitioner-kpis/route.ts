import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server-client'

/**
 * GET /api/admin/practitioner-kpis
 *
 * Practitioner-centric metrics for the admin dashboard. Returns four
 * sections in a single round-trip:
 *
 *   1. kpis     — six headline numbers (total / new / active / activated / etc.)
 *   2. funnel   — activation funnel (signed up → set availability → first member → first booking → first session)
 *   3. leaderboard — top 10 practitioners by completed-session count
 *   4. atRisk   — practitioners stuck in onboarding + practitioners going dormant
 *
 * Computed entirely client-side (in this route) by pulling small fact
 * tables once and aggregating in memory. For 14 practitioners + ~500
 * bookings + a few hundred sessions this is trivially fast.
 */
export async function GET() {
  try {
    const supabase = createAdminClient()
    const now = Date.now()
    const day = 24 * 60 * 60 * 1000

    // Pull every fact table we need in parallel. Practitioners are
    // scoped to real (non-demo) accounts so KPIs reflect the actual
    // customer base, not internal test users.
    const [practRes, sessionsRes, bookingsRes, membersRes, schedulesRes, connectionsRes, authUsersRes] = await Promise.all([
      supabase.from('users').select('id, full_name, email, created_at').eq('user_type', 'mentor').eq('is_demo', false),
      supabase.from('sessions').select('id, practitioner_id, status, created_at'),
      supabase.from('bookings').select('id, practitioner_id, created_at, status'),
      supabase.from('members').select('id, practitioner_id'),
      supabase.from('availability_schedules').select('user_id'),
      supabase.from('calendar_connections').select('user_id, sync_status'),
      supabase.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    ])

    const practitioners = practRes.data || []
    // Build a Set of real practitioner ids and filter every fact table
    // through it. Without this, sessions/bookings/etc. owned by demo
    // accounts would still inflate the leaderboard and at-risk lists.
    const realIds = new Set(practitioners.map(p => p.id))
    const sessions = (sessionsRes.data || []).filter(s => realIds.has(s.practitioner_id))
    const bookings = (bookingsRes.data || []).filter(b => realIds.has(b.practitioner_id))
    const members = (membersRes.data || []).filter(m => realIds.has(m.practitioner_id))
    const schedules = (schedulesRes.data || []).filter(s => realIds.has(s.user_id))
    const connections = (connectionsRes.data || []).filter(c => realIds.has(c.user_id))
    const authUsers = (authUsersRes.data?.users || []).filter(u => realIds.has(u.id))

    // Index auth users by id for last_sign_in_at lookup
    const authById = new Map<string, { last_sign_in_at: string | null }>()
    for (const u of authUsers) authById.set(u.id, { last_sign_in_at: u.last_sign_in_at || null })

    // Sets of practitioner_ids that have crossed each funnel step.
    const withSchedule = new Set(schedules.map(s => s.user_id).filter(Boolean))
    const withMember = new Set(members.map(m => m.practitioner_id).filter(Boolean))
    const withBooking = new Set(bookings.map(b => b.practitioner_id).filter(Boolean))
    const withCompletedSession = new Set(
      sessions.filter(s => s.status === 'completed').map(s => s.practitioner_id).filter(Boolean)
    )

    // Per-practitioner aggregates for leaderboard.
    const sessionCount = new Map<string, number>()
    const bookingCount = new Map<string, number>()
    const memberCount = new Map<string, number>()
    for (const s of sessions) sessionCount.set(s.practitioner_id, (sessionCount.get(s.practitioner_id) || 0) + 1)
    for (const b of bookings) bookingCount.set(b.practitioner_id, (bookingCount.get(b.practitioner_id) || 0) + 1)
    for (const m of members) memberCount.set(m.practitioner_id, (memberCount.get(m.practitioner_id) || 0) + 1)

    // ── KPI strip ────────────────────────────────────────────────────
    const totalPractitioners = practitioners.length
    const newThisWeek = practitioners.filter(p => new Date(p.created_at).getTime() >= now - 7 * day).length
    const withGoogleCalendar = connections.filter(c => c.sync_status === 'active' || c.sync_status == null).length

    // Active in last 30d = signed in OR created a booking OR created a session
    const recentSignIn = new Set(
      authUsers
        .filter(u => u.last_sign_in_at && new Date(u.last_sign_in_at).getTime() >= now - 30 * day)
        .map(u => u.id)
    )
    const recentBookingPractitioners = new Set(
      bookings.filter(b => new Date(b.created_at).getTime() >= now - 30 * day).map(b => b.practitioner_id)
    )
    const recentSessionPractitioners = new Set(
      sessions.filter(s => new Date(s.created_at).getTime() >= now - 30 * day).map(s => s.practitioner_id)
    )
    const activeLast30Days = practitioners.filter(p =>
      recentSignIn.has(p.id) || recentBookingPractitioners.has(p.id) || recentSessionPractitioners.has(p.id)
    ).length

    const totalSessions = sessions.length
    const avgSessionsPerPractitioner = totalPractitioners > 0
      ? Math.round((totalSessions / totalPractitioners) * 10) / 10
      : 0

    const kpis = {
      totalPractitioners,
      newThisWeek,
      activeLast30Days,
      withAtLeastOneBooking: withBooking.size,
      withGoogleCalendar,
      avgSessionsPerPractitioner,
    }

    // ── Activation funnel ───────────────────────────────────────────
    const pct = (n: number) => totalPractitioners > 0 ? Math.round((n / totalPractitioners) * 100) : 0
    const funnel = [
      { label: 'Signed up', count: totalPractitioners, pct: 100 },
      { label: 'Set availability', count: withSchedule.size, pct: pct(withSchedule.size) },
      { label: 'Created first member', count: withMember.size, pct: pct(withMember.size) },
      { label: 'First booking', count: withBooking.size, pct: pct(withBooking.size) },
      { label: 'Completed session', count: withCompletedSession.size, pct: pct(withCompletedSession.size) },
    ]

    // ── Leaderboard (top 10 by completed sessions, ties broken by total sessions) ─
    const leaderboard = practitioners
      .map(p => {
        const lastSignIn = authById.get(p.id)?.last_sign_in_at || null
        const lastSignInMs = lastSignIn ? new Date(lastSignIn).getTime() : 0
        const daysSinceSignIn = lastSignIn ? Math.floor((now - lastSignInMs) / day) : null
        const status: 'active' | 'quiet' | 'dormant' =
          daysSinceSignIn == null ? 'dormant' :
          daysSinceSignIn <= 7 ? 'active' :
          daysSinceSignIn <= 14 ? 'quiet' : 'dormant'
        return {
          id: p.id,
          name: p.full_name || '—',
          email: p.email || '',
          sessions: sessionCount.get(p.id) || 0,
          members: memberCount.get(p.id) || 0,
          bookings: bookingCount.get(p.id) || 0,
          lastSignInAt: lastSignIn,
          status,
        }
      })
      .sort((a, b) => b.sessions - a.sessions || b.bookings - a.bookings)
      .slice(0, 10)

    // ── At-risk ─────────────────────────────────────────────────────
    // Stuck: signed up >7 days ago AND zero bookings to date
    const stuck = practitioners
      .filter(p => new Date(p.created_at).getTime() < now - 7 * day && !withBooking.has(p.id))
      .map(p => ({
        id: p.id,
        name: p.full_name || '—',
        email: p.email || '',
        daysSinceSignup: Math.floor((now - new Date(p.created_at).getTime()) / day),
        lastSignInAt: authById.get(p.id)?.last_sign_in_at || null,
      }))
      .sort((a, b) => b.daysSinceSignup - a.daysSinceSignup)
      .slice(0, 10)

    // Dormant: had ≥3 sessions ever AND no sign-in in 14+ days
    const dormant = practitioners
      .filter(p => {
        const count = sessionCount.get(p.id) || 0
        if (count < 3) return false
        const last = authById.get(p.id)?.last_sign_in_at
        if (!last) return true
        return (now - new Date(last).getTime()) / day >= 14
      })
      .map(p => {
        const last = authById.get(p.id)?.last_sign_in_at
        return {
          id: p.id,
          name: p.full_name || '—',
          email: p.email || '',
          sessions: sessionCount.get(p.id) || 0,
          lastSignInAt: last || null,
          daysSinceSignIn: last ? Math.floor((now - new Date(last).getTime()) / day) : null,
        }
      })
      .sort((a, b) => (b.daysSinceSignIn || 999) - (a.daysSinceSignIn || 999))
      .slice(0, 10)

    return NextResponse.json({ kpis, funnel, leaderboard, atRisk: { stuck, dormant } })
  } catch (error) {
    console.error('Error computing practitioner KPIs:', error)
    return NextResponse.json({ error: 'Failed to compute practitioner KPIs' }, { status: 500 })
  }
}
