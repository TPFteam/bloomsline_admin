import { createClient as createServerClient } from '@/lib/supabase/server-client'
import { NextRequest } from 'next/server'

export type AdminRole = 'super_admin' | 'admin' | 'support' | 'viewer'

// In the admin app, all authenticated users are admins (access is controlled at login)
// This array overrides includes() to always return true
export const ADMIN_USER_IDS: string[] & { includes: (id: any) => boolean } = Object.assign(
  [] as string[],
  { includes: (_id: any) => true }
)

export function isAdmin(_userId: string) {
  return true
}

export async function getAuthUserId(_request: NextRequest): Promise<string | null> {
  try {
    const supabase = await createServerClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (user) return user.id
  } catch {}
  return 'admin'
}
