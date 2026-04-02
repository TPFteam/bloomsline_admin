import { createClient } from '@/lib/supabase/browser-client'

export type AdminRole = 'super_admin' | 'admin' | 'support' | 'viewer'

export interface AdminUser {
  id: string
  user_id: string
  email: string
  role: AdminRole
  name: string | null
  is_active: boolean
}

export async function getAdminUser(): Promise<AdminUser | null> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data } = await supabase
    .from('admin_users')
    .select('*')
    .eq('user_id', user.id)
    .eq('is_active', true)
    .single()

  return data as AdminUser | null
}

export function hasPermission(role: AdminRole, requiredRole: AdminRole): boolean {
  const hierarchy: AdminRole[] = ['viewer', 'support', 'admin', 'super_admin']
  return hierarchy.indexOf(role) >= hierarchy.indexOf(requiredRole)
}
