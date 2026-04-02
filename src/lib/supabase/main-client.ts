import { createClient } from '@supabase/supabase-js'

/**
 * Admin client for the MAIN Bloomsline Supabase project.
 * Used to read/write practitioners, resources, members, etc.
 * Always uses service role — server-side only.
 */
export function createMainClient() {
  return createClient(
    process.env.MAIN_SUPABASE_URL!,
    process.env.MAIN_SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  )
}
