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
    const [practRes, sessionsRes, bookingsRes, membersRes, schedulesRes, connectionsRes, resourcesRes, sharesRes, responsesRes, authUsersRes] = await Promise.all([
      supabase.from('users').select('id, full_name, email, created_at').eq('user_type', 'mentor').eq('is_demo', false),
      supabase.from('sessions').select('id, practitioner_id, status, created_at, scheduled_at'),
      supabase.from('bookings').select('id, practitioner_id, member_id, created_at, status, start_time'),
      supabase.from('members').select('id, practitioner_id, created_at'),
      supabase.from('availability_schedules').select('user_id, created_at'),
      supabase.from('calendar_connections').select('user_id, sync_status'),
      supabase.from('resources').select('id, practitioner_id'),
      supabase.from('member_shared_resources').select('id, practitioner_id, member_id, created_at'),
      supabase.from('resource_responses').select('id, practitioner_id, member_id, status, created_at'),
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
    const sharesAll = (sharesRes.data || []).filter(s => realIds.has(s.practitioner_id))
    const responsesAll = (responsesRes.data || []).filter(r => realIds.has(r.practitioner_id))
    const authUsersAll = (authUsersRes.data?.users || []).filter(u => realIds.has(u.id))

    // ── Business Health helpers ─────────────────────────────────────
    const median = (xs: number[]) => {
      if (xs.length === 0) return null
      const s = [...xs].sort((a, b) => a - b)
      const mid = Math.floor(s.length / 2)
      return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
    }

    // Days from a practitioner's signup to their first booking. null if never booked.
    const ttfbDays = (pid: string, signupIso: string): number | null => {
      const first = bookingsAll
        .filter(b => b.practitioner_id === pid)
        .map(b => new Date(b.created_at).getTime())
        .sort((a, b) => a - b)[0]
      if (first == null) return null
      const signed = new Date(signupIso).getTime()
      return Math.max(0, Math.round((first - signed) / day))
    }

    // Booking → completed-session conversion over the last 90 days.
    // Denominator: bookings whose scheduled start_time has already passed
    //   within the window (intent to deliver).
    // Numerator: same set whose status is not cancelled / no_show.
    const conversionFor = (filterPid?: string) => {
      const windowStart = now - 90 * day
      const relevant = bookingsAll.filter(b => {
        if (filterPid && b.practitioner_id !== filterPid) return false
        const t = new Date(b.start_time).getTime()
        return t >= windowStart && t < now
      })
      if (relevant.length === 0) return { completed: 0, total: 0, pct: null as number | null }
      const completed = relevant.filter(b => b.status !== 'cancelled' && b.status !== 'no_show').length
      return { completed, total: relevant.length, pct: Math.round((completed / relevant.length) * 100) }
    }

    // Resource response rate over the last 90 days.
    const responseRateFor = (filterPid?: string) => {
      const windowStart = now - 90 * day
      const shares = sharesAll.filter(s => (!filterPid || s.practitioner_id === filterPid) && new Date(s.created_at).getTime() >= windowStart)
      const responses = responsesAll.filter(r => (!filterPid || r.practitioner_id === filterPid) && r.status === 'submitted' && new Date(r.created_at).getTime() >= windowStart)
      if (shares.length === 0) return { responses: responses.length, shares: 0, pct: null as number | null }
      return { responses: responses.length, shares: shares.length, pct: Math.round((responses.length / shares.length) * 100) }
    }

    // ── Tier-2 helpers ──────────────────────────────────────────────

    // Cancellation + no-show breakdown over last 30 days, denominator =
    // bookings whose scheduled start has passed in the window.
    const cancellationFor = (filterPid?: string) => {
      const windowStart = now - 30 * day
      const relevant = bookingsAll.filter(b => {
        if (filterPid && b.practitioner_id !== filterPid) return false
        const t = new Date(b.start_time).getTime()
        return t >= windowStart && t < now
      })
      const cancelled = relevant.filter(b => b.status === 'cancelled').length
      const noShow = relevant.filter(b => b.status === 'no_show').length
      return {
        cancelled,
        noShow,
        total: relevant.length,
        cancelledPct: relevant.length > 0 ? Math.round((cancelled / relevant.length) * 100) : null as number | null,
        noShowPct: relevant.length > 0 ? Math.round((noShow / relevant.length) * 100) : null as number | null,
      }
    }

    // Days from signup to the first time each funnel step was crossed,
    // anchored on signup so the steps don't have to be sequential. Returns
    // an array of medians (one per step) computed across practitioners.
    const firstTimestampFor = (pid: string, signupIso: string, kind: 'availability' | 'member' | 'booking' | 'completed_session'): number | null => {
      const signupMs = new Date(signupIso).getTime()
      let candidates: number[] = []
      if (kind === 'availability') {
        candidates = schedulesAll.filter(s => s.user_id === pid).map(s => new Date((s as { created_at: string }).created_at).getTime())
      } else if (kind === 'member') {
        candidates = membersAll.filter(m => m.practitioner_id === pid).map(m => new Date((m as { created_at: string }).created_at).getTime())
      } else if (kind === 'booking') {
        candidates = bookingsAll.filter(b => b.practitioner_id === pid).map(b => new Date(b.created_at).getTime())
      } else if (kind === 'completed_session') {
        candidates = sessionsAll.filter(s => s.practitioner_id === pid && s.status === 'completed').map(s => new Date(s.created_at).getTime())
      }
      candidates = candidates.filter(t => t > 0 && t >= signupMs)
      if (candidates.length === 0) return null
      const first = Math.min(...candidates)
      return Math.max(0, Math.round((first - signupMs) / day))
    }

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
        businessHealth: {
          timeToFirstBookingDays: ttfbDays(p.id, p.created_at),
          bookingToSessionConversion: conversionFor(p.id),
          resourceResponseRate: responseRateFor(p.id),
          // Tier-2 additions
          cancellationStats: cancellationFor(p.id),
          funnelTimings: [
            { label: 'Set availability', days: firstTimestampFor(p.id, p.created_at, 'availability') },
            { label: 'Created first member', days: firstTimestampFor(p.id, p.created_at, 'member') },
            { label: 'First booking', days: firstTimestampFor(p.id, p.created_at, 'booking') },
            { label: 'Completed session', days: firstTimestampFor(p.id, p.created_at, 'completed_session') },
          ],
          sessionsLast7d: sessions.filter(s => new Date(s.created_at).getTime() >= now - 7 * day && s.status === 'completed').length,
          resourcesPerPatientMedian: (() => {
            const byMember = new Map<string, number>()
            for (const s of sharesAll.filter(s => s.practitioner_id === practitionerId)) {
              byMember.set(s.member_id, (byMember.get(s.member_id) || 0) + 1)
            }
            const counts = [...byMember.values()]
            return median(counts) ?? 0
          })(),
        },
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

    // ── Tier-1 Business Health KPIs (aggregate) ─────────────────────
    // 1. Time-to-first-booking median
    const ttfbValues = practitioners
      .map(p => ttfbDays(p.id, p.created_at))
      .filter((d): d is number => d !== null)
    const ttfbMedian = median(ttfbValues)

    // 2. Weekly Active Practitioners (sign-in OR booking OR session in last 7d)
    const wapWindow = now - 7 * day
    const wapSignIn = new Set(authUsers.filter(u => u.last_sign_in_at && new Date(u.last_sign_in_at).getTime() >= wapWindow).map(u => u.id))
    const wapBooking = new Set(bookings.filter(b => new Date(b.created_at).getTime() >= wapWindow).map(b => b.practitioner_id))
    const wapSession = new Set(sessions.filter(s => new Date(s.created_at).getTime() >= wapWindow).map(s => s.practitioner_id))
    const wapCount = practitioners.filter(p => wapSignIn.has(p.id) || wapBooking.has(p.id) || wapSession.has(p.id)).length
    const wapTotal = practitioners.length

    // 3. Booking → completed-session conversion (last 90d)
    const conversion = conversionFor()

    // 4. Average / median patients per ACTIVE (last 30d) practitioner
    const activeIds = new Set<string>()
    for (const p of practitioners) {
      if (recentSignIn.has(p.id) || recentBookingPractitioners.has(p.id) || recentSessionPractitioners.has(p.id)) {
        activeIds.add(p.id)
      }
    }
    const patientsPerActive = [...activeIds].map(pid => memberCount.get(pid) || 0)
    const patientsMean = patientsPerActive.length
      ? Math.round((patientsPerActive.reduce((a, b) => a + b, 0) / patientsPerActive.length) * 10) / 10
      : 0
    const patientsMedian = median(patientsPerActive) ?? 0

    // 5. Resource response rate (last 90d)
    const responseRate = responseRateFor()

    // 6. 30-day retention: practitioners who signed up ≥30 days ago who
    //    were active in last 7 days.
    const cohort = practitioners.filter(p => new Date(p.created_at).getTime() < now - 30 * day)
    const cohortActive = cohort.filter(p => wapSignIn.has(p.id) || wapBooking.has(p.id) || wapSession.has(p.id))
    const retention30d = {
      cohortSize: cohort.length,
      stillActive: cohortActive.length,
      pct: cohort.length > 0 ? Math.round((cohortActive.length / cohort.length) * 100) : null as number | null,
    }

    // ── Tier-2 aggregates ───────────────────────────────────────────

    // Funnel time-per-step: median days from signup to first occurrence
    // of each step, across practitioners who completed that step.
    const stepKinds: Array<['availability' | 'member' | 'booking' | 'completed_session', string]> = [
      ['availability', 'Set availability'],
      ['member', 'Created first member'],
      ['booking', 'First booking'],
      ['completed_session', 'Completed session'],
    ]
    const funnelTimings = stepKinds.map(([kind, label]) => {
      const days = practitioners
        .map(p => firstTimestampFor(p.id, p.created_at, kind))
        .filter((d): d is number => d !== null)
      return { label, medianDays: median(days), sampleSize: days.length }
    })

    // Cancellation + no-show breakdown, last 30d
    const cancellationStats = cancellationFor()

    // Sessions per active practitioner per week (last 7d completed)
    const sessionsLast7d = sessions.filter(s => new Date(s.created_at).getTime() >= now - 7 * day && s.status === 'completed').length
    const sessionsPerActiveWeekly = wapCount > 0
      ? Math.round((sessionsLast7d / wapCount) * 10) / 10
      : 0

    // Resources per patient — median count of shares per member (real practitioners only)
    const sharesPerMember = new Map<string, number>()
    for (const s of sharesAll) sharesPerMember.set(s.member_id, (sharesPerMember.get(s.member_id) || 0) + 1)
    const sharesValues = [...sharesPerMember.values()]
    const resourcesPerPatientMedian = median(sharesValues) ?? 0
    const resourcesPerPatientMean = sharesValues.length
      ? Math.round((sharesValues.reduce((a, b) => a + b, 0) / sharesValues.length) * 10) / 10
      : 0

    const businessHealth = {
      timeToFirstBookingMedian: { days: ttfbMedian, sampleSize: ttfbValues.length },
      weeklyActivePractitioners: { count: wapCount, total: wapTotal, pct: wapTotal > 0 ? Math.round((wapCount / wapTotal) * 100) : 0 },
      bookingToSessionConversion: conversion,
      patientsPerActivePractitioner: { mean: patientsMean, median: patientsMedian, activeCount: activeIds.size },
      resourceResponseRate: responseRate,
      retention30d,
      // Tier-2
      funnelTimings,
      cancellationStats,
      sessionsPerActiveWeekly: { perPractitioner: sessionsPerActiveWeekly, totalLast7d: sessionsLast7d, activePractitioners: wapCount },
      resourcesPerPatient: { median: resourcesPerPatientMedian, mean: resourcesPerPatientMean, patients: sharesValues.length },
    }

    // ── Tier-3: time-series & cohort retention ──────────────────────

    // Helpers
    const startOfWeekMs = (ms: number): number => {
      const d = new Date(ms)
      // Roll back to most-recent Monday at 00:00 UTC for stable buckets.
      const dow = d.getUTCDay() // 0=Sun..6=Sat
      const offset = dow === 0 ? 6 : dow - 1
      d.setUTCDate(d.getUTCDate() - offset)
      d.setUTCHours(0, 0, 0, 0)
      return d.getTime()
    }
    const startOfMonthMs = (ms: number): number => {
      const d = new Date(ms)
      d.setUTCDate(1)
      d.setUTCHours(0, 0, 0, 0)
      return d.getTime()
    }

    // Last 12 weekly buckets, oldest → newest.
    const weekBuckets: number[] = []
    const thisWeekStart = startOfWeekMs(now)
    for (let i = 11; i >= 0; i--) {
      weekBuckets.push(thisWeekStart - i * 7 * day)
    }
    const weekKey = (ms: number) => startOfWeekMs(ms)

    const weeklySignups = weekBuckets.map(weekStart => ({
      weekStart: new Date(weekStart).toISOString(),
      count: practitioners.filter(p => weekKey(new Date(p.created_at).getTime()) === weekStart).length,
    }))

    const weeklySessions = weekBuckets.map(weekStart => ({
      weekStart: new Date(weekStart).toISOString(),
      count: sessions.filter(s => s.status === 'completed' && weekKey(new Date(s.created_at).getTime()) === weekStart).length,
    }))

    // Cohort retention matrix: rows = signup month, cols = months-since-signup (0..5)
    // Cell value = % of cohort active in that month (had at least one session, booking, or sign-in).
    const monthsBack = 6
    const thisMonthStart = startOfMonthMs(now)
    const cohortBuckets: number[] = []
    for (let i = monthsBack - 1; i >= 0; i--) {
      // Roll back i months
      const d = new Date(thisMonthStart)
      d.setUTCMonth(d.getUTCMonth() - i)
      cohortBuckets.push(d.getTime())
    }

    // Pre-compute per-practitioner activity months (set of monthStart ms)
    const activityMonths = new Map<string, Set<number>>()
    const recordActivity = (pid: string, isoOrMs: string | number | null) => {
      if (!isoOrMs) return
      const ms = typeof isoOrMs === 'number' ? isoOrMs : new Date(isoOrMs).getTime()
      const m = startOfMonthMs(ms)
      if (!activityMonths.has(pid)) activityMonths.set(pid, new Set())
      activityMonths.get(pid)!.add(m)
    }
    for (const s of sessions) recordActivity(s.practitioner_id, s.created_at)
    for (const b of bookings) recordActivity(b.practitioner_id, b.created_at)
    for (const u of authUsers) recordActivity(u.id, u.last_sign_in_at || null)

    const cohortRetention = cohortBuckets.map((cohortStart, idx) => {
      const cohortEnd = (() => {
        const d = new Date(cohortStart)
        d.setUTCMonth(d.getUTCMonth() + 1)
        return d.getTime()
      })()
      const members = practitioners.filter(p => {
        const t = new Date(p.created_at).getTime()
        return t >= cohortStart && t < cohortEnd
      })
      const monthsAvailable = monthsBack - 1 - idx + 1 // how many subsequent months we can measure
      const retention: Array<number | null> = []
      for (let m = 0; m < monthsBack; m++) {
        if (m >= monthsAvailable) {
          retention.push(null)
          continue
        }
        if (members.length === 0) {
          retention.push(null)
          continue
        }
        const targetMonthStart = (() => {
          const d = new Date(cohortStart)
          d.setUTCMonth(d.getUTCMonth() + m)
          return d.getTime()
        })()
        const activeInMonth = members.filter(p => activityMonths.get(p.id)?.has(targetMonthStart)).length
        retention.push(Math.round((activeInMonth / members.length) * 100))
      }
      const monthLabel = new Date(cohortStart).toLocaleDateString('en-US', { month: 'short', year: '2-digit' })
      return { cohortStart: new Date(cohortStart).toISOString(), label: monthLabel, size: members.length, retention }
    })

    const growth = {
      weeklySignups,
      weeklySessions,
      cohortRetention,
    }

    return NextResponse.json({
      mode: 'all',
      practitioners: practitionersList,
      businessHealth,
      growth,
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
