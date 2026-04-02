import { createClient as createServerClient, createAdminClient } from '@/lib/supabase/server-client'
import { NextRequest } from 'next/server'

export type AdminRole = 'super_admin' | 'admin' | 'support' | 'viewer'

export async function getAuthAdmin(request: NextRequest): Promise<{ userId: string; role: AdminRole } | null> {
  // Try cookie auth first
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  let userId = user?.id

  // Fallback: Bearer token
  if (!userId) {
    const authHeader = request.headers.get('authorization')
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.substring(7)
      const adminClient = createAdminClient()
      const { data: { user: tokenUser } } = await adminClient.auth.getUser(token)
      userId = tokenUser?.id
    }
  }

  if (!userId) return null

  // Check admin_users table
  const adminClient = createAdminClient()
  const { data } = await adminClient
    .from('admin_users')
    .select('role')
    .eq('user_id', userId)
    .eq('is_active', true)
    .single()

  if (!data) return null

  return { userId, role: data.role as AdminRole }
}

// Backward compat for copied API routes that import ADMIN_USER_IDS
export const ADMIN_USER_IDS = ['3548c40c-22d6-43e9-8835-0ef9db6abe76']
export function isAdmin(userId: string) {
  return ADMIN_USER_IDS.includes(userId)
}
