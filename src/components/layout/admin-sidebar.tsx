'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Home, Activity, Users, UserPlus, Smartphone, BookOpen, Mail, FolderOpen, Settings, LogOut, Sparkles, PenLine, Eye } from 'lucide-react'
import { createClient } from '@/lib/supabase/browser-client'
import { useRouter } from 'next/navigation'

const navItems = [
  { href: '/', icon: Home, label: 'Business' },
  { href: '/users', icon: Activity, label: 'User Insights' },
  { href: '/patient-app', icon: Sparkles, label: 'Patient App' },
  { href: '/practitioners', icon: Users, label: 'Practitioners' },
  { href: '/practitioner-directory', icon: Eye, label: 'Directory' },
  { href: '/studio', icon: PenLine, label: 'Studio' },
  { href: '/members', icon: UserPlus, label: 'Members' },
  { href: '/mobile-config', icon: Smartphone, label: 'Mobile Config' },
  { href: '/dataroom', icon: FolderOpen, label: 'Dataroom' },
  { href: '/internal', icon: BookOpen, label: 'Internal' },
  { href: '/settings', icon: Settings, label: 'Settings' },
]

export function AdminSidebar() {
  const pathname = usePathname()
  const router = useRouter()

  const handleSignOut = async () => {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/login')
  }

  return (
    <aside className="fixed left-0 top-0 bottom-0 w-56 bg-gray-900 text-white flex flex-col z-50">
      {/* Logo */}
      <div className="px-5 py-5 border-b border-gray-800">
        <h1 className="text-lg font-bold tracking-tight">Bloomsline</h1>
        <p className="text-xs text-gray-400 mt-0.5">Admin Portal</p>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-3 py-4 space-y-1">
        {navItems.map((item) => {
          // Top-level routes match exactly; section roots match prefixes.
          const exactMatch = item.href === '/' || item.href === '/users'
          const isActive = exactMatch
            ? pathname === item.href
            : pathname.startsWith(item.href)
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${
                isActive
                  ? 'bg-white/10 text-white font-medium'
                  : 'text-gray-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <item.icon className="w-4 h-4" />
              {item.label}
            </Link>
          )
        })}
      </nav>

      {/* Sign Out */}
      <div className="px-3 py-4 border-t border-gray-800">
        <button
          onClick={handleSignOut}
          className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-gray-400 hover:text-white hover:bg-white/5 transition-colors w-full"
        >
          <LogOut className="w-4 h-4" />
          Sign Out
        </button>
      </div>
    </aside>
  )
}
