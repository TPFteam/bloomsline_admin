import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server-client'

type SessionRow = {
  email?: string
  scheduled_at: string
  duration_minutes: number
  session_type: 'initial_consultation' | 'follow_up'
  session_format: 'in_person' | 'virtual' | 'phone'
  status: 'completed' | 'cancelled' | 'no_show' | 'scheduled'
  notes?: string
  cancellation_reason?: string
}

export async function POST(request: NextRequest) {
  try {
    const { practitioner_id, sessions, member_id: forcedMemberId } = await request.json()

    if (!practitioner_id || !Array.isArray(sessions) || sessions.length === 0) {
      return NextResponse.json({ error: 'practitioner_id and sessions[] required' }, { status: 400 })
    }

    const adminClient = createAdminClient()

    // Verify practitioner exists
    const { data: practitioner } = await adminClient
      .from('users')
      .select('id, full_name')
      .eq('id', practitioner_id)
      .eq('user_type', 'mentor')
      .single()

    if (!practitioner) {
      return NextResponse.json({ error: 'Practitioner not found' }, { status: 404 })
    }

    // If a member_id is forced, verify it belongs to this practitioner
    if (forcedMemberId) {
      const { data: member } = await adminClient
        .from('members')
        .select('id')
        .eq('id', forcedMemberId)
        .eq('practitioner_id', practitioner_id)
        .is('deleted_at', null)
        .single()

      if (!member) {
        return NextResponse.json({ error: 'Member not found for this practitioner' }, { status: 404 })
      }
    }

    // Build email → member_id map only if needed (email mode)
    const emailToMemberId = new Map<string, string>()
    if (!forcedMemberId) {
      const { data: members } = await adminClient
        .from('members')
        .select('id, email')
        .eq('practitioner_id', practitioner_id)
        .is('deleted_at', null)

      for (const m of members || []) {
        if (m.email) emailToMemberId.set(m.email.toLowerCase(), m.id)
      }
    }

    let importedCount = 0
    let skippedCount = 0
    const errors: string[] = []

    for (const row of sessions as SessionRow[]) {
      const email = row.email?.toLowerCase() || ''

      // Resolve member ID — forced (selected member) or by email lookup
      const memberId = forcedMemberId || emailToMemberId.get(email)
      if (!memberId) {
        skippedCount++
        continue
      }

      // Insert session
      const { data: inserted, error } = await adminClient
        .from('sessions')
        .insert({
          practitioner_id,
          member_id: memberId,
          session_type: row.session_type || 'follow_up',
          session_format: row.session_format || 'virtual',
          scheduled_at: row.scheduled_at,
          duration_minutes: row.duration_minutes || 60,
          status: row.status || 'completed',
          notes: row.notes || null,
          cancellation_reason: row.cancellation_reason || null,
        })
        .select('id')
        .single()

      if (error) {
        errors.push(`${email} (${row.scheduled_at}): ${error.message}`)
      } else {
        importedCount++

        // Create a progress_note linked to this session so notes show in the UI
        const noteContent = (row.notes || '').trim()
        if (noteContent && inserted?.id) {
          const { error: noteError } = await adminClient
            .from('progress_notes')
            .insert({
              member_id: memberId,
              practitioner_id,
              session_id: inserted.id,
              content: noteContent,
              note_type: 'session_summary',
              is_private: true,
            })
          if (noteError) {
            console.error(`Failed to create note for session ${inserted.id}:`, noteError)
            errors.push(`${email}: session created but note failed — ${noteError.message}`)
          }
        }
      }
    }

    return NextResponse.json({
      imported: importedCount,
      skipped: skippedCount,
      errors,
    })
  } catch (error) {
    console.error('Error importing sessions:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
