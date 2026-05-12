'use client'

import { useEffect, useState } from 'react'
import {
  Users, BookOpen, Mail, FolderOpen, Calendar, Share2, FileText, Loader2,
  TrendingUp, UserCheck, CalendarCheck, Activity, ChevronRight, AlertCircle, Clock,
} from 'lucide-react'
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

interface RecentBooking { id: string; client_name: string; status: string; start_time: string; session_type: string }
interface RecentMember { id: string; first_name: string; last_name: string; created_at: string; email: string | null }

interface PractitionerKpis {
  totalPractitioners: number
  newThisWeek: number
  activeLast30Days: number
  withAtLeastOneBooking: number
  withGoogleCalendar: number
  avgSessionsPerPractitioner: number
}
interface FunnelStep { label: string; count: number; pct: number }
interface LeaderboardRow {
  id: string; name: string; email: string
  sessions: number; members: number; bookings: number
  lastSignInAt: string | null
  status: 'active' | 'quiet' | 'dormant'
}
interface StuckRow { id: string; name: string; email: string; daysSinceSignup: number; lastSignInAt: string | null }
interface DormantRow { id: string; name: string; email: string; sessions: number; lastSignInAt: string | null; daysSinceSignIn: number | null }

export default function AdminDashboard() {
  const [stats, setStats] = useState<Stats | null>(null)
  const [recentBookings, setRecentBookings] = useState<RecentBooking[]>([])
  const [recentMembers, setRecentMembers] = useState<RecentMember[]>([])
  const [kpis, setKpis] = useState<PractitionerKpis | null>(null)
  const [funnel, setFunnel] = useState<FunnelStep[]>([])
  const [leaderboard, setLeaderboard] = useState<LeaderboardRow[]>([])
  const [stuck, setStuck] = useState<StuckRow[]>([])
  const [dormant, setDormant] = useState<DormantRow[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function fetchAll() {
      try {
        const [statsRes, kpiRes] = await Promise.all([
          fetch('/api/admin/stats'),
          fetch('/api/admin/practitioner-kpis'),
        ])
        if (statsRes.ok) {
          const d = await statsRes.json()
          setStats(d.stats); setRecentBookings(d.recentBookings || []); setRecentMembers(d.recentMembers || [])
        }
        if (kpiRes.ok) {
          const d = await kpiRes.json()
          setKpis(d.kpis); setFunnel(d.funnel || []); setLeaderboard(d.leaderboard || [])
          setStuck(d.atRisk?.stuck || []); setDormant(d.atRisk?.dormant || [])
        }
      } catch (err) {
        console.error('Failed to fetch admin data:', err)
      }
      setLoading(false)
    }
    fetchAll()
  }, [])

  if (loading) {
    return <div className="flex items-center justify-center py-20"><Loader2 className="w-8 h-8 text-gray-400 animate-spin" /></div>
  }

  const relativeTime = (iso: string | null) => {
    if (!iso) return 'never'
    const diffMs = Date.now() - new Date(iso).getTime()
    const m = Math.floor(diffMs / 60000)
    if (m < 1) return 'just now'
    if (m < 60) return `${m}m ago`
    const h = Math.floor(m / 60)
    if (h < 24) return `${h}h ago`
    const d = Math.floor(h / 24)
    if (d < 30) return `${d}d ago`
    const mo = Math.floor(d / 30)
    return `${mo}mo ago`
  }

  const statusColor = (status: string) => {
    switch (status) {
      case 'confirmed': return 'bg-emerald-50 text-emerald-700'
      case 'pending': return 'bg-amber-50 text-amber-700'
      case 'cancelled': return 'bg-red-50 text-red-700'
      default: return 'bg-gray-50 text-gray-700'
    }
  }

  const practitionerStatusDot = (status: LeaderboardRow['status']) => {
    switch (status) {
      case 'active': return 'bg-emerald-500'
      case 'quiet': return 'bg-amber-500'
      case 'dormant': return 'bg-gray-400'
    }
  }

  const kpiCards = kpis ? [
    { label: 'Total Practitioners', value: kpis.totalPractitioners, icon: Users, color: 'bg-blue-50 text-blue-600' },
    { label: 'New This Week', value: kpis.newThisWeek, icon: TrendingUp, color: 'bg-emerald-50 text-emerald-600' },
    { label: 'Active (30d)', value: kpis.activeLast30Days, icon: Activity, color: 'bg-violet-50 text-violet-600' },
    { label: 'With Bookings', value: kpis.withAtLeastOneBooking, icon: CalendarCheck, color: 'bg-orange-50 text-orange-600' },
    { label: 'Google Calendar', value: kpis.withGoogleCalendar, icon: Calendar, color: 'bg-teal-50 text-teal-600' },
    { label: 'Avg Sessions / Pract.', value: kpis.avgSessionsPerPractitioner, icon: UserCheck, color: 'bg-indigo-50 text-indigo-600' },
  ] : []

  const platformCards = [
    { label: 'Members', value: stats?.members || 0, icon: Users, href: '/practitioners', color: 'bg-purple-50 text-purple-600' },
    { label: 'Resources', value: stats?.resources || 0, icon: BookOpen, href: '/resources', color: 'bg-emerald-50 text-emerald-600' },
    { label: 'Bookings', value: stats?.bookings || 0, icon: Calendar, href: '/practitioners', color: 'bg-orange-50 text-orange-600' },
    { label: 'Shared Resources', value: stats?.sharedResources || 0, icon: Share2, href: '/resources', color: 'bg-teal-50 text-teal-600' },
    { label: 'Responses', value: stats?.responses || 0, icon: FileText, href: '/resources', color: 'bg-indigo-50 text-indigo-600' },
  ]

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
        <p className="text-sm text-gray-500 mt-1">Bloomsline Admin Portal</p>
      </div>

      {/* ── Practitioner KPIs ──────────────────────────────────────────── */}
      <section className="mb-10">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4">Practitioner KPIs</h2>

        <div className="grid grid-cols-3 lg:grid-cols-6 gap-4 mb-6">
          {kpiCards.map(card => (
            <div key={card.label} className="bg-white rounded-xl border border-gray-200 p-5">
              <div className={`w-10 h-10 rounded-lg flex items-center justify-center mb-3 ${card.color}`}>
                <card.icon className="w-5 h-5" />
              </div>
              <p className="text-2xl font-bold text-gray-900">{card.value}</p>
              <p className="text-xs text-gray-500">{card.label}</p>
            </div>
          ))}
        </div>

        {/* Activation funnel */}
        <div className="bg-white rounded-xl border border-gray-200 p-5 mb-6">
          <h3 className="font-semibold text-gray-900 mb-1">Activation Funnel</h3>
          <p className="text-xs text-gray-500 mb-4">% of practitioners who have crossed each step</p>
          <div className="space-y-3">
            {funnel.map((step, i) => {
              const description: Record<string, string> = {
                'Signed up': 'Created an account',
                'Set availability': 'Configured their weekly working hours',
                'Created first member': 'Added at least one patient to their list',
                'First booking': 'Got at least one appointment booked',
                'Completed session': 'Marked at least one session as done',
              }
              const barColor =
                i === 0 ? 'bg-blue-500' :
                i === 1 ? 'bg-violet-500' :
                i === 2 ? 'bg-teal-500' :
                i === 3 ? 'bg-orange-500' :
                'bg-emerald-500'
              return (
                <div key={step.label} className="flex items-center gap-3">
                  <div className="w-56 shrink-0">
                    <p className="text-sm font-medium text-gray-800">{step.label}</p>
                    <p className="text-xs text-gray-500 leading-tight">{description[step.label] || ''}</p>
                  </div>
                  <div className="flex-1 h-6 bg-gray-100 rounded-md overflow-hidden">
                    <div
                      className={`h-full ${barColor} transition-all`}
                      style={{ width: `${step.pct}%` }}
                    />
                  </div>
                  <div className="w-24 shrink-0 text-right text-sm tabular-nums">
                    <span className="font-semibold text-gray-900">{step.count}</span>
                    <span className="text-gray-500"> · {step.pct}%</span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Leaderboard + At-risk */}
        <div className="grid grid-cols-2 gap-6">
          <div className="bg-white rounded-xl border border-gray-200 p-5">
            <h3 className="font-semibold text-gray-900 mb-1">Top Practitioners</h3>
            <p className="text-xs text-gray-500 mb-4">Ranked by total sessions</p>
            {leaderboard.length === 0 ? (
              <p className="text-sm text-gray-400">No data yet</p>
            ) : (
              <div className="divide-y divide-gray-100">
                {leaderboard.map((row, idx) => (
                  <Link key={row.id} href={`/practitioners/${row.id}`} className="flex items-center gap-3 py-2.5 hover:bg-gray-50 -mx-2 px-2 rounded transition-colors">
                    <span className="text-xs text-gray-400 w-5">{idx + 1}</span>
                    <span className={`w-1.5 h-1.5 rounded-full ${practitionerStatusDot(row.status)}`} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900 truncate">{row.name}</p>
                      <p className="text-xs text-gray-500 truncate">{row.email}</p>
                    </div>
                    <div className="text-xs text-gray-600 text-right shrink-0">
                      <div><span className="font-semibold text-gray-900">{row.sessions}</span> sessions</div>
                      <div className="text-gray-400">{row.members}m · {row.bookings}b · {relativeTime(row.lastSignInAt)}</div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-gray-300 shrink-0" />
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl border border-gray-200 p-5">
            <h3 className="font-semibold text-gray-900 mb-1">At-Risk</h3>
            <p className="text-xs text-gray-500 mb-4">Stuck or going dormant — worth reaching out</p>

            <div className="mb-5">
              <div className="flex items-center gap-1.5 mb-2">
                <AlertCircle className="w-3.5 h-3.5 text-orange-500" />
                <p className="text-xs font-semibold text-gray-700 uppercase tracking-wider">Stuck on onboarding</p>
                <span className="text-xs text-gray-400">({stuck.length})</span>
              </div>
              {stuck.length === 0 ? (
                <p className="text-xs text-gray-400 pl-5">None — everyone signed up &gt;7d ago has booked at least once</p>
              ) : (
                <div className="space-y-1.5">
                  {stuck.slice(0, 5).map(row => (
                    <Link key={row.id} href={`/practitioners/${row.id}`} className="flex items-center justify-between py-1 hover:bg-gray-50 -mx-2 px-2 rounded transition-colors">
                      <div className="min-w-0">
                        <p className="text-sm text-gray-900 truncate">{row.name}</p>
                        <p className="text-xs text-gray-500 truncate">{row.email}</p>
                      </div>
                      <p className="text-xs text-orange-600 shrink-0 ml-2">{row.daysSinceSignup}d, no bookings</p>
                    </Link>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center gap-1.5 mb-2">
                <Clock className="w-3.5 h-3.5 text-red-500" />
                <p className="text-xs font-semibold text-gray-700 uppercase tracking-wider">Going dormant</p>
                <span className="text-xs text-gray-400">({dormant.length})</span>
              </div>
              {dormant.length === 0 ? (
                <p className="text-xs text-gray-400 pl-5">None — everyone with ≥3 sessions has signed in within 14 days</p>
              ) : (
                <div className="space-y-1.5">
                  {dormant.slice(0, 5).map(row => (
                    <Link key={row.id} href={`/practitioners/${row.id}`} className="flex items-center justify-between py-1 hover:bg-gray-50 -mx-2 px-2 rounded transition-colors">
                      <div className="min-w-0">
                        <p className="text-sm text-gray-900 truncate">{row.name}</p>
                        <p className="text-xs text-gray-500 truncate">{row.sessions} sessions</p>
                      </div>
                      <p className="text-xs text-red-600 shrink-0 ml-2">
                        {row.daysSinceSignIn != null ? `${row.daysSinceSignIn}d quiet` : 'never signed in'}
                      </p>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ── Platform stats (legacy summary cards) ──────────────────────── */}
      <section className="mb-10">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4">Platform Totals</h2>
        <div className="grid grid-cols-3 lg:grid-cols-5 gap-4">
          {platformCards.map(card => (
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
      </section>

      {/* ── Recent activity ────────────────────────────────────────────── */}
      <section className="mb-10">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4">Recent Activity</h2>
        <div className="grid grid-cols-2 gap-6">
          <div className="bg-white rounded-xl border border-gray-200 p-5">
            <h3 className="font-semibold text-gray-900 mb-4">Recent Bookings</h3>
            {recentBookings.length === 0 ? (
              <p className="text-sm text-gray-400">No bookings yet</p>
            ) : (
              <div className="space-y-3">
                {recentBookings.map(b => (
                  <div key={b.id} className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-gray-900">{b.client_name}</p>
                      <p className="text-xs text-gray-500">
                        {b.session_type} — {new Date(b.start_time).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                      </p>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColor(b.status)}`}>{b.status}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl border border-gray-200 p-5">
            <h3 className="font-semibold text-gray-900 mb-4">Recent Members</h3>
            {recentMembers.length === 0 ? (
              <p className="text-sm text-gray-400">No members yet</p>
            ) : (
              <div className="space-y-3">
                {recentMembers.map(m => (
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
      </section>

      {/* ── Quick actions ──────────────────────────────────────────────── */}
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
