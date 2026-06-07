import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server-client'

const DEFAULT_FEATURES = { moments: true, stories: true, my_care: true, affirmations: true }

// GET: fetch mobile_features for a practitioner
export async function GET(request: NextRequest) {
  try {
    const practitionerId = request.nextUrl.searchParams.get('practitioner_id')
    if (!practitionerId) {
      return NextResponse.json({ error: 'practitioner_id required' }, { status: 400 })
    }

    const adminClient = createAdminClient()
    const { data, error } = await adminClient
      .from('users')
      .select('id, full_name, mobile_features')
      .eq('id', practitionerId)
      .eq('user_type', 'mentor')
      .single()

    if (error) throw error
    if (!data) {
      return NextResponse.json({ error: 'Practitioner not found' }, { status: 404 })
    }

    return NextResponse.json({
      practitioner_id: data.id,
      full_name: data.full_name,
      mobile_features: data.mobile_features || DEFAULT_FEATURES,
    })
  } catch (error) {
    console.error('Error fetching mobile config:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// PUT: update mobile_features for a practitioner
export async function PUT(request: NextRequest) {
  try {
    const { practitioner_id, mobile_features } = await request.json()

    if (!practitioner_id || !mobile_features) {
      return NextResponse.json({ error: 'practitioner_id and mobile_features required' }, { status: 400 })
    }

    const adminClient = createAdminClient()
    const { error } = await adminClient
      .from('users')
      .update({ mobile_features })
      .eq('id', practitioner_id)
      .eq('user_type', 'mentor')

    if (error) throw error

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error updating mobile config:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
