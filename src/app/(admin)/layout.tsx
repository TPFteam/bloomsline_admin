'use client'

import { useEffect, useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/browser-client'
import { AdminSidebar } from '@/components/layout/admin-sidebar'
import type { AdminUser } from '@/lib/auth'

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null)
  const [loading, setLoading] = useState(true)
  const router = useRouter()
  const checkedRef = useRef(false)

  useEffect(() => {
    if (checkedRef.current) return
    checkedRef.current = true

    async function checkAccess() {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()

      if (!session?.user) {
        router.replace('/login')
        return
      }

      // Resolve admin access server-side: matches by user_id, or links a
      // pending email invite (user_id null) on first sign-in.
      const res = await fetch('/api/admin/access')
      const { admin } = await res.json().catch(() => ({ admin: null }))

      if (!admin) {
        router.replace('/login?error=access_denied')
        return
      }

      setAdminUser(admin as AdminUser)
      setLoading(false)
    }

    checkAccess()
  }, [])

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-3 border-gray-900 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="min-h-screen">
      <AdminSidebar />
      <main className="ml-56 min-h-screen">
        <div className="p-8">
          {children}
        </div>
      </main>
    </div>
  )
}
