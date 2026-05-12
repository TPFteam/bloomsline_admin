import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server-client'

/**
 * GET /api/admin/practitioner-kpis[?practitionerId=<uuid>]
 *
 * - Without practitionerId: aggregate KPIs across every real (non-demo)
 *   practitioner. Used by the default "All practitioners" dashboard view.
 *   Returns mode='all'.
 *
 * - With practitionerId: KPIs scoped to that single practitioner. Used
 *   when the picker is set to a specific person. Returns mode='single'
 *   with personal metrics + binary funnel completion.
 *
 * In both modes the response includes `practitioners` (the list of all
 * real practitioners) so the dropdown can render without a second
 * round-trip.
 */
export async function GET(request: NextRequest) {
  try {
    const supabase = createAdminClient()
    const now = Date.now()
    const day = 24 * 60 * 60 * 1000

    const practitionerId = request.nextUrl.searchParams.get('practitionerId') || null

    // Pull every fact table we need in parallel.
    const [practRes, sessionsRes, bookingsRes, membersRes, schedulesRes, connectionsRes, resourcesRes, authUsersRes] = await Promise.all([
      supabase.from('users').select('id, full_name, email, created_at').eq('user_type', 'mentor').eq('is_demo', false),
      supabase.from('sessions').select('id, practitioner_id, status, created_at'),
      supabase.from('bookings').select('id, practitioner_id, created_at, status'),
      supabase.from('members').select('id, practitioner_id'),
      supabase.from('availability_schedules').select('user_id'),
      supabase.from('calendar_connections').select('user_id, sync_status'),
      supabase.from('resources').select('id, practitioner_id'),
      supabase.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    ])

    const allRealPractitioners = practRes.data || []
    const realIds = new Set(allRealPractitioners.map(p => p.id))

    // Filter every fact table to real practitioners only.
    const sessionsAll = (sessionsRes.data || []).filter(s => realIds.has(s.practitioner_id))
    const bookingsAll = (bookingsRes.data || []).filter(b => realIds.has(b.practitioner_id))
    const membersAll = (membersRes.data || []).filter(m => realIds.has(m.practitioner_id))
    const schedulesAll = (schedulesRes.data || []).filter(s => realIds.has(s.user_id))
    const connectionsAll = (connectionsRes.data || []).filter(c => realIds.has(c.user_id))
    const resourcesAll = (resourcesRes.data || []).filter(r => realIds.has(r.practitioner_id))
    const authUsersAll = (authUsersRes.data?.users || []).filter(u => realIds.has(u.id))

    // Index auth users by id for last_sign_in_at lookup
    const authById = new Map<string, { last_sign_in_at: string | null }>()
    for (const u of authUsersAll) authById.set(u.id, { last_sign_in_at: u.last_sign_in_at || null })

    // Shared: dropdown options (id + name + email)
    const practitionersList = allRealPractitioners
      .map(p => ({ id: p.id, name: p.full_name || '—', email: p.email || '' }))
      .sort((a, b) => a.name.localeCompare(b.name))

    // ── Single-practitioner mode ────────────────────────────────────
    if (practitionerId && realIds.has(practitionerId)) {
      const p = allRealPractitioners.find(x => x.id === practitionerId)!
      const sessions = sessionsAll.filter(s => s.practitioner_id === practitionerId)
      const bookings = bookingsAll.filter(b => b.practitioner_id === practitionerId)
      const members = membersAll.filter(m => m.practitioner_id === practitionerId)
      const resources = resourcesAll.filter(r => r.practitioner_id === practitionerId)
      const hasSchedule = schedulesAll.some(s => s.user_id === practitionerId)
      const hasConnection = connectionsAll.some(c => c.user_id === practitionerId)
      const completedSessions = sessions.filter(s => s.status === 'completed').length
      const lastSignInAt = authById.get(practitionerId)?.last_sign_in_at || null
      const lastSignInMs = lastSignInAt ? new Date(lastSignInAt).getTime() : 0
      const daysSinceSignIn = lastSignInAt ? Math.floor((now - lastSignInMs) / day) : null
      const status: 'active' | 'quiet' | 'dormant' =
        daysSinceSignIn == null ? 'dormant' :
        daysSinceSignIn <= 7 ? 'active' :
        daysSinceSignIn <= 14 ? 'quiet' : 'dormant'

      return NextResponse.json({
        mode: 'single',
        practitioners: practitionersList,
        practitioner: {
          id: p.id,
          name: p.full_name || '—',
          email: p.email || '',
          createdAt: p.created_at,
          lastSignInAt,
          status,
        },
        kpis: {
          sessions: sessions.length,
          members: members.length,
          bookings: bookings.length,
          resources: resources.length,
          hasCalendar: hasConnection,
          lastSignInAt,
        },
        funnel: [
          { label: 'Signed up', completed: true },
          { label: 'Set availability', completed: hasSchedule },
          { label: 'Created first member', completed: members.length > 0 },
          { label: 'First booking', completed: bookings.length > 0 },
          { label: 'Completed session', completed: completedSessions > 0 },
        ],
      })
    }

    // ── Aggregate ("All") mode ──────────────────────────────────────
    const sessions = sessionsAll
    const bookings = bookingsAll
    const members = membersAll
    const schedules = schedulesAll
    const connections = connectionsAll
    const authUsers = authUsersAll
    const practitioners = allRealPractitioners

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

    // KPI strip
    const totalPractitioners = practitioners.length
    const newThisWeek = practitioners.filter(p => new Date(p.created_at).getTime() >= now - 7 * day).length
    const withGoogleCalendar = connections.filter(c => c.sync_status === 'active' || c.sync_status == null).length
    const recentSignIn = new Set(
      authUsers.filter(u => u.last_sign_in_at && new Date(u.last_sign_in_at).getTime() >= now - 30 * day).map(u => u.id)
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
    const avgSessionsPerPractitioner = totalPractitioners > 0
      ? Math.round((sessions.length / totalPractitioners) * 10) / 10
      : 0

    const kpis = {
      totalPractitioners,
      newThisWeek,
      activeLast30Days,
      withAtLeastOneBooking: withBooking.size,
      withGoogleCalendar,
      avgSessionsPerPractitioner,
    }

    const pct = (n: number) => totalPractitioners > 0 ? Math.round((n / totalPractitioners) * 100) : 0
    const funnel = [
      { label: 'Signed up', count: totalPractitioners, pct: 100 },
      { label: 'Set availability', count: withSchedule.size, pct: pct(withSchedule.size) },
      { label: 'Created first member', count: withMember.size, pct: pct(withMember.size) },
      { label: 'First booking', count: withBooking.size, pct: pct(withBooking.size) },
      { label: 'Completed session', count: withCompletedSession.size, pct: pct(withCompletedSession.size) },
    ]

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

    return NextResponse.json({
      mode: 'all',
      practitioners: practitionersList,
      kpis,
      funnel,
      leaderboard,
      atRisk: { stuck, dormant },
    })
  } catch (error) {
    console.error('Error computing practitioner KPIs:', error)
    return NextResponse.json({ error: 'Failed to compute practitioner KPIs' }, { status: 500 })
  }
}
