import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server-client'

export async function POST(request: NextRequest) {
  try {
    const { practitioner_id, members, send_invite } = await request.json()

    if (!practitioner_id || !Array.isArray(members) || members.length === 0) {
      return NextResponse.json({ error: 'practitioner_id and members[] required' }, { status: 400 })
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

    // Check for existing emails (case-insensitive, excluding soft-deleted)
    const emailsToCheck = members
      .map((m: { email?: string }) => m.email?.toLowerCase())
      .filter((e: string | undefined): e is string => !!e)

    const existingEmailMap = new Map<string, string>()
    if (emailsToCheck.length > 0) {
      const { data: existing } = await adminClient
        .from('members')
        .select('email')
        .eq('practitioner_id', practitioner_id)
        .is('deleted_at', null)
        .in('email', emailsToCheck)

      for (const e of existing || []) {
        if (e.email) existingEmailMap.set(e.email.toLowerCase(), e.email)
      }
    }

    // Members without email always get inserted (no dedup possible)
    const toInsert = members.filter((m: { email?: string }) =>
      !m.email || !existingEmailMap.has(m.email.toLowerCase())
    )
    const toUpdate = members.filter((m: { email?: string; internal_notes?: string }) =>
      m.email && existingEmailMap.has(m.email.toLowerCase()) && m.internal_notes
    )

    let importedCount = 0
    let updatedCount = 0
    let skippedCount = members.length - toInsert.length - toUpdate.length
    let errorCount = 0

    // Insert new members
    if (toInsert.length > 0) {
      const insertData = toInsert.map((row: { first_name: string; last_name: string; email?: string; phone?: string; date_of_birth?: string; is_minor?: boolean; internal_notes?: string; ec_name?: string; ec_relationship?: string; ec_phone?: string; ec_email?: string; referral_source?: string; referral_name?: string; referral_email?: string }) => {
        const hasEc = row.ec_name || row.ec_phone || row.ec_email
        return {
          practitioner_id,
          first_name: row.first_name,
          last_name: row.last_name || '',
          email: row.email ? row.email.toLowerCase() : null,
          phone: row.phone || null,
          date_of_birth: row.date_of_birth || null,
          is_minor: row.is_minor || false,
          internal_notes: row.internal_notes || null,
          ...(hasEc ? {
            emergency_contact: {
              name: row.ec_name || null,
              relationship: row.ec_relationship || null,
              phone: row.ec_phone || null,
              email: row.ec_email || null,
              notes: null,
            },
          } : {}),
          referral_source: row.referral_source || null,
          referral_name: row.referral_name || null,
          referral_email: row.referral_email || null,
          status: 'active' as const,
          engagement_level: 'medium' as const,
        }
      })

      const { data: inserted, error } = await adminClient
        .from('members')
        .insert(insertData)
        .select('id, email')

      if (error) {
        for (const row of insertData) {
          const { error: singleError } = await adminClient
            .from('members')
            .insert(row)
          if (singleError) {
            errorCount++
          } else {
            importedCount++
          }
        }
      } else {
        importedCount = inserted?.length || toInsert.length
      }
    }

    // Update existing members with new data (e.g. internal_notes)
    for (const row of toUpdate as { email: string; internal_notes?: string }[]) {
      const { error } = await adminClient
        .from('members')
        .update({ internal_notes: row.internal_notes })
        .eq('practitioner_id', practitioner_id)
        .eq('email', row.email.toLowerCase())
        .is('deleted_at', null)

      if (error) {
        errorCount++
      } else {
        updatedCount++
      }
    }

    return NextResponse.json({
      imported: importedCount,
      updated: updatedCount,
      skipped: skippedCount,
      errors: errorCount,
    })
  } catch (error) {
    console.error('Error importing members:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
