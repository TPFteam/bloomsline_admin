import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server-client'

export async function GET() {
  try {
    const supabase = createAdminClient()

    const [practitioners, resources, members, bookings, sessions, sharedResources, responses] = await Promise.all([
      supabase.from('users').select('id', { count: 'exact', head: true }).eq('user_type', 'mentor'),
      supabase.from('resources').select('id', { count: 'exact', head: true }),
      supabase.from('members').select('id', { count: 'exact', head: true }),
      supabase.from('bookings').select('id', { count: 'exact', head: true }),
      supabase.from('sessions').select('id', { count: 'exact', head: true }),
      supabase.from('member_shared_resources').select('id', { count: 'exact', head: true }),
      supabase.from('resource_responses').select('id', { count: 'exact', head: true }).eq('status', 'submitted'),
    ])

    // Recent activity
    const { data: recentBookings } = await supabase
      .from('bookings')
      .select('id, client_name, status, start_time, session_type')
      .order('created_at', { ascending: false })
      .limit(5)

    const { data: recentMembers } = await supabase
      .from('members')
      .select('id, first_name, last_name, created_at, email')
      .order('created_at', { ascending: false })
      .limit(5)

    return NextResponse.json({
      stats: {
        practitioners: practitioners.count || 0,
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
