import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server-client'

export async function GET(request: NextRequest) {
  try {
    const practitionerId = request.nextUrl.searchParams.get('practitioner_id')
    if (!practitionerId) {
      return NextResponse.json({ error: 'practitioner_id required' }, { status: 400 })
    }

    const adminClient = createAdminClient()

    const { data, error } = await adminClient
      .from('members')
      .select('id, first_name, last_name, email')
      .eq('practitioner_id', practitionerId)
      .is('deleted_at', null)
      .order('first_name', { ascending: true })

    if (error) throw error

    return NextResponse.json({ members: data || [] })
  } catch (error) {
    console.error('Error fetching members:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
