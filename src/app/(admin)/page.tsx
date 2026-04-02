'use client'

import { useEffect, useState } from 'react'
import { Users, BookOpen, Mail, FolderOpen, Calendar, Share2, FileText, Loader2 } from 'lucide-react'
import Link from 'next/link'

interface Stats {
  practitioners: number
  resources: number
  members: number
  bookings: number
  sessions: number
  sharedResources: number
  responses: number
}

interface RecentBooking {
  id: string
  client_name: string
  status: string
  start_time: string
  session_type: string
}

interface RecentMember {
  id: string
  first_name: string
  last_name: string
  created_at: string
  email: string | null
}

export default function AdminDashboard() {
  const [stats, setStats] = useState<Stats | null>(null)
  const [recentBookings, setRecentBookings] = useState<RecentBooking[]>([])
  const [recentMembers, setRecentMembers] = useState<RecentMember[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function fetchStats() {
      try {
        const res = await fetch('/api/admin/stats')
        if (res.ok) {
          const data = await res.json()
          setStats(data.stats)
          setRecentBookings(data.recentBookings || [])
          setRecentMembers(data.recentMembers || [])
        }
      } catch (err) {
        console.error('Failed to fetch stats:', err)
      }
      setLoading(false)
    }
    fetchStats()
  }, [])

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 text-gray-400 animate-spin" />
      </div>
    )
  }

  const cards = [
    { label: 'Practitioners', value: stats?.practitioners || 0, icon: Users, href: '/practitioners', color: 'bg-blue-50 text-blue-600' },
    { label: 'Members', value: stats?.members || 0, icon: Users, href: '/practitioners', color: 'bg-purple-50 text-purple-600' },
    { label: 'Resources', value: stats?.resources || 0, icon: BookOpen, href: '/resources', color: 'bg-emerald-50 text-emerald-600' },
    { label: 'Bookings', value: stats?.bookings || 0, icon: Calendar, href: '/practitioners', color: 'bg-orange-50 text-orange-600' },
    { label: 'Shared Resources', value: stats?.sharedResources || 0, icon: Share2, href: '/resources', color: 'bg-teal-50 text-teal-600' },
    { label: 'Responses', value: stats?.responses || 0, icon: FileText, href: '/resources', color: 'bg-indigo-50 text-indigo-600' },
  ]

  const statusColor = (status: string) => {
    switch (status) {
      case 'confirmed': return 'bg-emerald-50 text-emerald-700'
      case 'pending': return 'bg-amber-50 text-amber-700'
      case 'cancelled': return 'bg-red-50 text-red-700'
      default: return 'bg-gray-50 text-gray-700'
    }
  }

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
        <p className="text-sm text-gray-500 mt-1">Bloomsline Admin Portal</p>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-3 lg:grid-cols-6 gap-4 mb-8">
        {cards.map((card) => (
          <Link key={card.label} href={card.href}>
            <div className="bg-white rounded-xl border border-gray-200 p-5 hover:shadow-md transition-shadow">
              <div className={`w-10 h-10 rounded-lg flex items-center justify-center mb-3 ${card.color}`}>
                <card.icon className="w-5 h-5" />
              </div>
              <p className="text-2xl font-bold text-gray-900">{card.value}</p>
              <p className="text-xs text-gray-500">{card.label}</p>
            </div>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-6 mb-8">
        {/* Recent Bookings */}
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <h2 className="font-semibold text-gray-900 mb-4">Recent Bookings</h2>
          {recentBookings.length === 0 ? (
            <p className="text-sm text-gray-400">No bookings yet</p>
          ) : (
            <div className="space-y-3">
              {recentBookings.map((b) => (
                <div key={b.id} className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-900">{b.client_name}</p>
                    <p className="text-xs text-gray-500">
                      {b.session_type} — {new Date(b.start_time).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    </p>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColor(b.status)}`}>
                    {b.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Members */}
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <h2 className="font-semibold text-gray-900 mb-4">Recent Members</h2>
          {recentMembers.length === 0 ? (
            <p className="text-sm text-gray-400">No members yet</p>
          ) : (
            <div className="space-y-3">
              {recentMembers.map((m) => (
                <div key={m.id} className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-900">{m.first_name} {m.last_name}</p>
                    <p className="text-xs text-gray-500">{m.email || 'No email'}</p>
                  </div>
                  <p className="text-xs text-gray-400">
                    {new Date(m.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Quick Actions */}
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
        <Link href="/dataroom">
          <div className="bg-white rounded-xl border border-gray-200 p-5 hover:shadow-md transition-shadow flex items-center gap-4">
            <div className="w-10 h-10 rounded-lg bg-amber-50 flex items-center justify-center">
              <FolderOpen className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <p className="font-medium text-gray-900">Investor Dataroom</p>
              <p className="text-sm text-gray-500">Pitch, financials, GTM strategy</p>
            </div>
          </div>
        </Link>
      </div>
    </div>
  )
}
