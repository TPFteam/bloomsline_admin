import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

// Admin project client (admin_users table lives here)
function getAdminDb() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  )
}

// GET: List all admin users
export async function GET() {
  try {
    const db = getAdminDb()
    const { data, error } = await db
      .from('admin_users')
      .select('*')
      .order('created_at', { ascending: true })

    if (error) throw error
    return NextResponse.json({ users: data })
  } catch (error) {
    console.error('Error fetching admin users:', error)
    return NextResponse.json({ error: 'Failed to fetch' }, { status: 500 })
  }
}

// POST: Add a new admin user
export async function POST(request: NextRequest) {
  try {
    const { email, name, role } = await request.json()
    if (!email) {
      return NextResponse.json({ error: 'Email is required' }, { status: 400 })
    }

    const db = getAdminDb()

    // Check if already exists
    const { data: existing } = await db
      .from('admin_users')
      .select('id')
      .eq('email', email)
      .single()

    if (existing) {
      return NextResponse.json({ error: 'User already exists' }, { status: 409 })
    }

    // Check if user has an auth account in admin project
    const { data: { users } } = await db.auth.admin.listUsers()
    const authUser = users?.find(u => u.email === email)

    const { data, error } = await db
      .from('admin_users')
      .insert({
        user_id: authUser?.id || null, // null until they first sign in (linked then by email)
        email,
        name: name || null,
        role: role || 'viewer',
        is_active: true,
      })
      .select()
      .single()

    if (error) throw error
    return NextResponse.json({ user: data })
  } catch (error) {
    console.error('Error adding admin user:', error)
    return NextResponse.json({ error: 'Failed to add user', details: (error as { message?: string })?.message || String(error) }, { status: 500 })
  }
}

// PATCH: Update admin user role or status
export async function PATCH(request: NextRequest) {
  try {
    const { id, role, is_active } = await request.json()
    if (!id) {
      return NextResponse.json({ error: 'ID is required' }, { status: 400 })
    }

    const db = getAdminDb()
    const updates: Record<string, unknown> = {}
    if (role !== undefined) updates.role = role
    if (is_active !== undefined) updates.is_active = is_active

    const { error } = await db
      .from('admin_users')
      .update(updates)
      .eq('id', id)

    if (error) throw error
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error updating admin user:', error)
    return NextResponse.json({ error: 'Failed to update' }, { status: 500 })
  }
}

// DELETE: Remove admin user
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')
    if (!id) {
      return NextResponse.json({ error: 'ID is required' }, { status: 400 })
    }

    const db = getAdminDb()
    const { error } = await db
      .from('admin_users')
      .delete()
      .eq('id', id)

    if (error) throw error
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting admin user:', error)
    return NextResponse.json({ error: 'Failed to delete' }, { status: 500 })
  }
}
