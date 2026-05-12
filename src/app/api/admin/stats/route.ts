import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server-client'

export async function GET(request: NextRequest) {
  try {
    const supabase = createAdminClient()

    // Real (non-demo) practitioners — every other metric is scoped to these.
    const { data: realPractRows } = await supabase
      .from('users')
      .select('id')
      .eq('user_type', 'mentor')
      .eq('is_demo', false)
    const allRealIds = (realPractRows || []).map(r => r.id)

    // If the picker is set to a specific practitioner, scope every count
    // to just them. Falls back to the full set when the param is missing
    // or the id isn't one of the real practitioners.
    const selected = request.nextUrl.searchParams.get('practitionerId')
    const realIds = selected && allRealIds.includes(selected) ? [selected] : allRealIds

    // No real practitioners — return all zeros without firing the remaining queries.
    if (realIds.length === 0) {
      return NextResponse.json({
        stats: { practitioners: 0, resources: 0, members: 0, bookings: 0, sessions: 0, sharedResources: 0, responses: 0 },
        recentBookings: [],
        recentMembers: [],
      })
    }

    const [resources, members, bookings, sessions, sharedResources, responses] = await Promise.all([
      supabase.from('resources').select('id', { count: 'exact', head: true }).in('practitioner_id', realIds),
      supabase.from('members').select('id', { count: 'exact', head: true }).in('practitioner_id', realIds),
      supabase.from('bookings').select('id', { count: 'exact', head: true }).in('practitioner_id', realIds),
      supabase.from('sessions').select('id', { count: 'exact', head: true }).in('practitioner_id', realIds),
      supabase.from('member_shared_resources').select('id', { count: 'exact', head: true }).in('practitioner_id', realIds),
      supabase.from('resource_responses').select('id', { count: 'exact', head: true }).eq('status', 'submitted').in('practitioner_id', realIds),
    ])

    // Recent activity — scoped to real practitioners only.
    const { data: recentBookings } = await supabase
      .from('bookings')
      .select('id, client_name, status, start_time, session_type')
      .in('practitioner_id', realIds)
      .order('created_at', { ascending: false })
      .limit(5)

    const { data: recentMembers } = await supabase
      .from('members')
      .select('id, first_name, last_name, created_at, email')
      .in('practitioner_id', realIds)
      .order('created_at', { ascending: false })
      .limit(5)

    return NextResponse.json({
      stats: {
        practitioners: realIds.length,
        resources: resources.count || 0,
        members: members.count || 0,
        bookings: bookings.count || 0,
        sessions: sessions.count || 0,
        sharedResources: sharedResources.count || 0,
        responses: responses.count || 0,
      },
      recentBookings: recentBookings || [],
      recentMembers: recentMembers || [],
    })
  } catch (error) {
    console.error('Error fetching stats:', error)
    return NextResponse.json({ error: 'Failed to fetch stats' }, { status: 500 })
  }
}
