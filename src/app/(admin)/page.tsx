'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/browser-client'
import { Users, BookOpen, Mail, FolderOpen } from 'lucide-react'
import Link from 'next/link'

export default function AdminDashboard() {
  const [stats, setStats] = useState({ practitioners: 0, resources: 0, members: 0 })

  useEffect(() => {
    async function fetchStats() {
      const supabase = createClient()
      const [practitioners, resources, members] = await Promise.all([
        supabase.from('users').select('id', { count: 'exact', head: true }).eq('user_type', 'mentor'),
        supabase.from('resources').select('id', { count: 'exact', head: true }),
        supabase.from('members').select('id', { count: 'exact', head: true }),
      ])
      setStats({
        practitioners: practitioners.count || 0,
        resources: resources.count || 0,
        members: members.count || 0,
      })
    }
    fetchStats()
  }, [])

  const cards = [
    { label: 'Practitioners', value: stats.practitioners, icon: Users, href: '/practitioners', color: 'bg-blue-50 text-blue-600' },
    { label: 'Resources', value: stats.resources, icon: BookOpen, href: '/resources', color: 'bg-emerald-50 text-emerald-600' },
    { label: 'Members', value: stats.members, icon: Users, href: '/practitioners', color: 'bg-purple-50 text-purple-600' },
    { label: 'Dataroom', value: '25 pages', icon: FolderOpen, href: '/dataroom', color: 'bg-amber-50 text-amber-600' },
  ]

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
        <p className="text-sm text-gray-500 mt-1">Bloomsline Admin Portal</p>
      </div>

      <div className="grid grid-cols-4 gap-4 mb-8">
        {cards.map((card) => (
          <Link key={card.label} href={card.href}>
            <div className="bg-white rounded-xl border border-gray-200 p-5 hover:shadow-md transition-shadow">
              <div className={`w-10 h-10 rounded-lg flex items-center justify-center mb-3 ${card.color}`}>
                <card.icon className="w-5 h-5" />
              </div>
              <p className="text-2xl font-bold text-gray-900">{card.value}</p>
              <p className="text-sm text-gray-500">{card.label}</p>
            </div>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Link href="/invites">
          <div className="bg-white rounded-xl border border-gray-200 p-5 hover:shadow-md transition-shadow flex items-center gap-4">
            <div className="w-10 h-10 rounded-lg bg-orange-50 flex items-center justify-center">
              <Mail className="w-5 h-5 text-orange-600" />
            </div>
            <div>
              <p className="font-medium text-gray-900">Invite Practitioners</p>
              <p className="text-sm text-gray-500">Send invitations to join the platform</p>
            </div>
          </div>
        </Link>
        <Link href="/settings">
          <div className="bg-white rounded-xl border border-gray-200 p-5 hover:shadow-md transition-shadow flex items-center gap-4">
            <div className="w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center">
              <Users className="w-5 h-5 text-gray-600" />
            </div>
            <div>
              <p className="font-medium text-gray-900">Manage Admin Users</p>
              <p className="text-sm text-gray-500">Add team members and manage roles</p>
            </div>
          </div>
        </Link>
      </div>
    </div>
  )
}
