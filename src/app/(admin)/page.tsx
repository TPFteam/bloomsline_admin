'use client'

import { useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  Users, BookOpen, Mail, FolderOpen, Calendar, Share2, FileText, Loader2,
  TrendingUp, UserCheck, CalendarCheck, Activity, ChevronRight, AlertCircle, Clock,
  CheckCircle2, Circle, ChevronDown, Zap, Repeat, MessageSquare, Heart, Target,
  XCircle, Gauge, Layers,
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

interface PractitionerOption { id: string; name: string; email: string }

// "All" mode response shape
interface AllKpis { totalPractitioners: number; newThisWeek: number; activeLast30Days: number; withAtLeastOneBooking: number; withGoogleCalendar: number; avgSessionsPerPractitioner: number }
interface FunnelStepAll { label: string; count: number; pct: number }
interface LeaderboardRow {
  id: string; name: string; email: string
  sessions: number; members: number; bookings: number
  lastSignInAt: string | null
  status: 'active' | 'quiet' | 'dormant'
}
interface StuckRow { id: string; name: string; email: string; daysSinceSignup: number; lastSignInAt: string | null }
interface DormantRow { id: string; name: string; email: string; sessions: number; lastSignInAt: string | null; daysSinceSignIn: number | null }

// "Single" mode response shape
interface SinglePractitioner { id: string; name: string; email: string; createdAt: string; lastSignInAt: string | null; status: 'active' | 'quiet' | 'dormant' }
interface SingleKpis { sessions: number; members: number; bookings: number; resources: number; hasCalendar: boolean; lastSignInAt: string | null }
interface FunnelStepSingle { label: string; completed: boolean }

// Business Health (Tier-1) shapes
interface ConversionStat { completed: number; total: number; pct: number | null }
interface ResponseStat   { responses: number; shares: number; pct: number | null }
interface CancellationStat { cancelled: number; noShow: number; total: number; cancelledPct: number | null; noShowPct: number | null }
interface FunnelTimingAll { label: string; medianDays: number | null; sampleSize: number }
interface FunnelTimingSingle { label: string; days: number | null }
interface BusinessHealthAll {
  timeToFirstBookingMedian: { days: number | null; sampleSize: number }
  weeklyActivePractitioners: { count: number; total: number; pct: number }
  bookingToSessionConversion: ConversionStat
  patientsPerActivePractitioner: { mean: number; median: number; activeCount: number }
  resourceResponseRate: ResponseStat
  retention30d: { cohortSize: number; stillActive: number; pct: number | null }
  // Tier 2
  funnelTimings: FunnelTimingAll[]
  cancellationStats: CancellationStat
  sessionsPerActiveWeekly: { perPractitioner: number; totalLast7d: number; activePractitioners: number }
  resourcesPerPatient: { median: number; mean: number; patients: number }
}
interface BusinessHealthSingle {
  timeToFirstBookingDays: number | null
  bookingToSessionConversion: ConversionStat
  resourceResponseRate: ResponseStat
  // Tier 2
  cancellationStats: CancellationStat
  funnelTimings: FunnelTimingSingle[]
  sessionsLast7d: number
  resourcesPerPatientMedian: number
}

type KpiResponse =
  | { mode: 'all'; practitioners: PractitionerOption[]; businessHealth: BusinessHealthAll; kpis: AllKpis; funnel: FunnelStepAll[]; leaderboard: LeaderboardRow[]; atRisk: { stuck: StuckRow[]; dormant: DormantRow[] } }
  | { mode: 'single'; practitioners: PractitionerOption[]; practitioner: SinglePractitioner; businessHealth: BusinessHealthSingle; kpis: SingleKpis; funnel: FunnelStepSingle[] }

export default function AdminDashboard() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const selectedId = searchParams.get('practitionerId') || ''

  const [stats, setStats] = useState<Stats | null>(null)
  const [recentBookings, setRecentBookings] = useState<RecentBooking[]>([])
  const [recentMembers, setRecentMembers] = useState<RecentMember[]>([])
  const [kpiData, setKpiData] = useState<KpiResponse | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function fetchAll() {
      setLoading(true)
      try {
        const qs = selectedId ? `?practitionerId=${encodeURIComponent(selectedId)}` : ''
        const [statsRes, kpiRes] = await Promise.all([
          fetch(`/api/admin/stats${qs}`),
          fetch(`/api/admin/practitioner-kpis${qs}`),
        ])
        if (statsRes.ok) {
          const d = await statsRes.json()
          setStats(d.stats); setRecentBookings(d.recentBookings || []); setRecentMembers(d.recentMembers || [])
        }
        if (kpiRes.ok) {
          const d = await kpiRes.json() as KpiResponse
          setKpiData(d)
        }
      } catch (err) {
        console.error('Failed to fetch admin data:', err)
      }
      setLoading(false)
    }
    fetchAll()
  }, [selectedId])

  const onPickPractitioner = (id: string) => {
    const params = new URLSearchParams(searchParams.toString())
    if (id) params.set('practitionerId', id); else params.delete('practitionerId')
    const qs = params.toString()
    router.replace(qs ? `/?${qs}` : '/')
  }

  if (loading && !kpiData) {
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

  const practitionerStatusDot = (status: 'active' | 'quiet' | 'dormant') => {
    switch (status) {
      case 'active': return 'bg-emerald-500'
      case 'quiet': return 'bg-amber-500'
      case 'dormant': return 'bg-gray-400'
    }
  }

  const practitioners = kpiData?.practitioners || []
  const mode = kpiData?.mode || 'all'

  const funnelDescriptions: Record<string, string> = {
    'Signed up': 'Created an account',
    'Set availability': 'Configured their weekly working hours',
    'Created first member': 'Added at least one patient to their list',
    'First booking': 'Got at least one appointment booked',
    'Completed session': 'Marked at least one session as done',
  }

  return (
    <div>
      {/* Header with picker */}
      <div className="flex items-start justify-between mb-8 gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
          <p className="text-sm text-gray-500 mt-1">Bloomsline Admin Portal</p>
        </div>
        <div className="relative">
          <select
            value={selectedId}
            onChange={(e) => onPickPractitioner(e.target.value)}
            className="appearance-none bg-white border border-gray-200 rounded-lg pl-3 pr-9 py-2 text-sm text-gray-900 hover:border-gray-300 focus:outline-none focus:border-gray-400 focus:ring-2 focus:ring-gray-100 min-w-[260px]"
          >
            <option value="">All practitioners ({practitioners.length})</option>
            {practitioners.map(p => (
              <option key={p.id} value={p.id}>
                {p.name} — {p.email}
              </option>
            ))}
          </select>
          <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
        </div>
      </div>

      {/* ── Business Health (Tier 1) ────────────────────────────────────────── */}
      {mode === 'all' && kpiData?.mode === 'all' && (
        <section className="mb-10">
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-1">Business Health</h2>
          <p className="text-xs text-gray-400 mb-4">The story metrics — activation speed, engagement depth, retention</p>

          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            <BhCard
              icon={Zap}
              color="bg-amber-50 text-amber-600"
              label="Time to first booking"
              sublabel={`median · n=${kpiData.businessHealth.timeToFirstBookingMedian.sampleSize}`}
              value={kpiData.businessHealth.timeToFirstBookingMedian.days != null
                ? `${kpiData.businessHealth.timeToFirstBookingMedian.days}d`
                : '—'}
              hint="How fast practitioners reach their first appointment"
            />
            <BhCard
              icon={Activity}
              color="bg-violet-50 text-violet-600"
              label="Weekly active practitioners"
              sublabel="last 7 days"
              value={`${kpiData.businessHealth.weeklyActivePractitioners.count} / ${kpiData.businessHealth.weeklyActivePractitioners.total}`}
              accent={`${kpiData.businessHealth.weeklyActivePractitioners.pct}%`}
              hint="Signed in, booked, or ran a session"
            />
            <BhCard
              icon={CheckCircle2}
              color="bg-emerald-50 text-emerald-600"
              label="Booking → session conversion"
              sublabel="last 90 days"
              value={kpiData.businessHealth.bookingToSessionConversion.pct != null
                ? `${kpiData.businessHealth.bookingToSessionConversion.pct}%`
                : '—'}
              accent={`${kpiData.businessHealth.bookingToSessionConversion.completed} / ${kpiData.businessHealth.bookingToSessionConversion.total}`}
              hint="Past bookings that weren't cancelled or no-show"
            />
            <BhCard
              icon={Heart}
              color="bg-pink-50 text-pink-600"
              label="Patients / active practitioner"
              sublabel={`active: ${kpiData.businessHealth.patientsPerActivePractitioner.activeCount}`}
              value={`${kpiData.businessHealth.patientsPerActivePractitioner.mean}`}
              accent={`med ${kpiData.businessHealth.patientsPerActivePractitioner.median}`}
              hint="Average patient load — proxy for network effect"
            />
            <BhCard
              icon={MessageSquare}
              color="bg-teal-50 text-teal-600"
              label="Resource response rate"
              sublabel="last 90 days"
              value={kpiData.businessHealth.resourceResponseRate.pct != null
                ? `${kpiData.businessHealth.resourceResponseRate.pct}%`
                : '—'}
              accent={`${kpiData.businessHealth.resourceResponseRate.responses} / ${kpiData.businessHealth.resourceResponseRate.shares}`}
              hint="Patients responding to what's shared with them"
            />
            <BhCard
              icon={Repeat}
              color="bg-indigo-50 text-indigo-600"
              label="30-day retention"
              sublabel={`cohort: ${kpiData.businessHealth.retention30d.cohortSize}`}
              value={kpiData.businessHealth.retention30d.pct != null
                ? `${kpiData.businessHealth.retention30d.pct}%`
                : '—'}
              accent={`${kpiData.businessHealth.retention30d.stillActive} still active`}
              hint="Practitioners from 30d+ ago who used Bloomsline this week"
            />
            <BhCard
              icon={XCircle}
              color="bg-red-50 text-red-600"
              label="Cancellation rate"
              sublabel={`last 30d · n=${kpiData.businessHealth.cancellationStats.total}`}
              value={kpiData.businessHealth.cancellationStats.cancelledPct != null
                ? `${kpiData.businessHealth.cancellationStats.cancelledPct}%`
                : '—'}
              accent={`${kpiData.businessHealth.cancellationStats.noShowPct ?? 0}% no-show`}
              hint="Past bookings cancelled by either side"
            />
            <BhCard
              icon={Gauge}
              color="bg-orange-50 text-orange-600"
              label="Sessions / active / week"
              sublabel={`${kpiData.businessHealth.sessionsPerActiveWeekly.totalLast7d} total · ${kpiData.businessHealth.sessionsPerActiveWeekly.activePractitioners} active`}
              value={`${kpiData.businessHealth.sessionsPerActiveWeekly.perPractitioner}`}
              hint="Volume an active practitioner runs per week"
            />
            <BhCard
              icon={Layers}
              color="bg-cyan-50 text-cyan-600"
              label="Resources / patient"
              sublabel={`median · patients: ${kpiData.businessHealth.resourcesPerPatient.patients}`}
              value={`${kpiData.businessHealth.resourcesPerPatient.median}`}
              accent={`mean ${kpiData.businessHealth.resourcesPerPatient.mean}`}
              hint="Between-session content depth per patient"
            />
          </div>
        </section>
      )}

      {mode === 'single' && kpiData?.mode === 'single' && (
        <section className="mb-10">
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-1">Business Health</h2>
          <p className="text-xs text-gray-400 mb-4">Activation speed, delivery reliability, and patient engagement for this practitioner</p>

          <div className="grid grid-cols-3 lg:grid-cols-4 gap-4">
            <BhCard
              icon={Zap}
              color="bg-amber-50 text-amber-600"
              label="Time to first booking"
              sublabel="from signup"
              value={kpiData.businessHealth.timeToFirstBookingDays != null
                ? `${kpiData.businessHealth.timeToFirstBookingDays}d`
                : 'not yet'}
              hint="How fast they reached their first appointment"
            />
            <BhCard
              icon={CheckCircle2}
              color="bg-emerald-50 text-emerald-600"
              label="Booking → session conversion"
              sublabel="last 90 days"
              value={kpiData.businessHealth.bookingToSessionConversion.pct != null
                ? `${kpiData.businessHealth.bookingToSessionConversion.pct}%`
                : '—'}
              accent={`${kpiData.businessHealth.bookingToSessionConversion.completed} / ${kpiData.businessHealth.bookingToSessionConversion.total}`}
              hint="Their past bookings that delivered"
            />
            <BhCard
              icon={MessageSquare}
              color="bg-teal-50 text-teal-600"
              label="Resource response rate"
              sublabel="last 90 days"
              value={kpiData.businessHealth.resourceResponseRate.pct != null
                ? `${kpiData.businessHealth.resourceResponseRate.pct}%`
                : '—'}
              accent={`${kpiData.businessHealth.resourceResponseRate.responses} / ${kpiData.businessHealth.resourceResponseRate.shares}`}
              hint="How often their patients respond"
            />
            <BhCard
              icon={XCircle}
              color="bg-red-50 text-red-600"
              label="Cancellation rate"
              sublabel={`last 30d · n=${kpiData.businessHealth.cancellationStats.total}`}
              value={kpiData.businessHealth.cancellationStats.cancelledPct != null
                ? `${kpiData.businessHealth.cancellationStats.cancelledPct}%`
                : '—'}
              accent={`${kpiData.businessHealth.cancellationStats.noShowPct ?? 0}% no-show`}
              hint="Their past bookings cancelled by either side"
            />
            <BhCard
              icon={Gauge}
              color="bg-orange-50 text-orange-600"
              label="Sessions this week"
              sublabel="last 7 days · completed"
              value={`${kpiData.businessHealth.sessionsLast7d}`}
              hint="Volume they ran recently"
            />
            <BhCard
              icon={Layers}
              color="bg-cyan-50 text-cyan-600"
              label="Resources / patient"
              sublabel="median across their patients"
              value={`${kpiData.businessHealth.resourcesPerPatientMedian}`}
              hint="Async content depth per patient"
            />
          </div>
        </section>
      )}

      {/* ── Single-practitioner mode ────────────────────────────────────────── */}
      {mode === 'single' && kpiData?.mode === 'single' && (
        <>
          <section className="mb-10">
            <div className="mb-4 flex items-center gap-3">
              <span className={`w-2 h-2 rounded-full ${practitionerStatusDot(kpiData.practitioner.status)}`} />
              <h2 className="text-sm font-semibold text-gray-700">{kpiData.practitioner.name}</h2>
              <span className="text-sm text-gray-500">{kpiData.practitioner.email}</span>
              <span className="text-xs text-gray-400 ml-auto">
                Last sign-in {relativeTime(kpiData.practitioner.lastSignInAt)} · joined {new Date(kpiData.practitioner.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
              </span>
            </div>

            <div className="grid grid-cols-3 lg:grid-cols-6 gap-4 mb-6">
              <div className="bg-white rounded-xl border border-gray-200 p-5">
                <div className="w-10 h-10 rounded-lg flex items-center justify-center mb-3 bg-blue-50 text-blue-600"><UserCheck className="w-5 h-5" /></div>
                <p className="text-2xl font-bold text-gray-900">{kpiData.kpis.sessions}</p>
                <p className="text-xs text-gray-500">Sessions</p>
              </div>
              <div className="bg-white rounded-xl border border-gray-200 p-5">
                <div className="w-10 h-10 rounded-lg flex items-center justify-center mb-3 bg-purple-50 text-purple-600"><Users className="w-5 h-5" /></div>
                <p className="text-2xl font-bold text-gray-900">{kpiData.kpis.members}</p>
                <p className="text-xs text-gray-500">Members</p>
              </div>
              <div className="bg-white rounded-xl border border-gray-200 p-5">
                <div className="w-10 h-10 rounded-lg flex items-center justify-center mb-3 bg-orange-50 text-orange-600"><CalendarCheck className="w-5 h-5" /></div>
                <p className="text-2xl font-bold text-gray-900">{kpiData.kpis.bookings}</p>
                <p className="text-xs text-gray-500">Bookings</p>
              </div>
              <div className="bg-white rounded-xl border border-gray-200 p-5">
                <div className="w-10 h-10 rounded-lg flex items-center justify-center mb-3 bg-emerald-50 text-emerald-600"><BookOpen className="w-5 h-5" /></div>
                <p className="text-2xl font-bold text-gray-900">{kpiData.kpis.resources}</p>
                <p className="text-xs text-gray-500">Resources</p>
              </div>
              <div className="bg-white rounded-xl border border-gray-200 p-5">
                <div className="w-10 h-10 rounded-lg flex items-center justify-center mb-3 bg-teal-50 text-teal-600"><Calendar className="w-5 h-5" /></div>
                <p className="text-2xl font-bold text-gray-900">{kpiData.kpis.hasCalendar ? 'Yes' : 'No'}</p>
                <p className="text-xs text-gray-500">Google Calendar</p>
              </div>
              <div className="bg-white rounded-xl border border-gray-200 p-5">
                <div className="w-10 h-10 rounded-lg flex items-center justify-center mb-3 bg-violet-50 text-violet-600"><Activity className="w-5 h-5" /></div>
                <p className="text-2xl font-bold text-gray-900">{relativeTime(kpiData.kpis.lastSignInAt)}</p>
                <p className="text-xs text-gray-500">Last sign-in</p>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <h3 className="font-semibold text-gray-900 mb-1">Onboarding Checklist</h3>
              <p className="text-xs text-gray-500 mb-4">Which activation steps this practitioner completed, and how long it took</p>
              <div className="space-y-2.5">
                {kpiData.funnel.map((step, i) => {
                  // funnelTimings has the non-signup 4 steps; first row never has a timing.
                  const timing = i === 0 ? null : kpiData.businessHealth.funnelTimings[i - 1]
                  return (
                    <div key={step.label} className="flex items-center gap-3">
                      {step.completed ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                      ) : (
                        <Circle className="w-5 h-5 text-gray-300 shrink-0" />
                      )}
                      <div className="flex-1">
                        <p className={`text-sm font-medium ${step.completed ? 'text-gray-900' : 'text-gray-500'}`}>{step.label}</p>
                        <p className="text-xs text-gray-500 leading-tight">{funnelDescriptions[step.label] || ''}</p>
                      </div>
                      {timing && step.completed && timing.days != null && (
                        <span className="text-xs text-gray-500 tabular-nums shrink-0">{timing.days}d after signup</span>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          </section>
        </>
      )}

      {/* ── All-practitioners mode ──────────────────────────────────────────── */}
      {mode === 'all' && kpiData?.mode === 'all' && (
        <section className="mb-10">
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4">Practitioner KPIs</h2>

          <div className="grid grid-cols-3 lg:grid-cols-6 gap-4 mb-6">
            {[
              { label: 'Total Practitioners', value: kpiData.kpis.totalPractitioners, icon: Users, color: 'bg-blue-50 text-blue-600' },
              { label: 'New This Week', value: kpiData.kpis.newThisWeek, icon: TrendingUp, color: 'bg-emerald-50 text-emerald-600' },
              { label: 'Active (30d)', value: kpiData.kpis.activeLast30Days, icon: Activity, color: 'bg-violet-50 text-violet-600' },
              { label: 'With Bookings', value: kpiData.kpis.withAtLeastOneBooking, icon: CalendarCheck, color: 'bg-orange-50 text-orange-600' },
              { label: 'Google Calendar', value: kpiData.kpis.withGoogleCalendar, icon: Calendar, color: 'bg-teal-50 text-teal-600' },
              { label: 'Avg Sessions / Pract.', value: kpiData.kpis.avgSessionsPerPractitioner, icon: UserCheck, color: 'bg-indigo-50 text-indigo-600' },
            ].map(card => (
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
            <p className="text-xs text-gray-500 mb-4">% of practitioners who have crossed each step (with median time from signup)</p>
            <div className="space-y-3">
              {kpiData.funnel.map((step, i) => {
                const barColor =
                  i === 0 ? 'bg-blue-500' :
                  i === 1 ? 'bg-violet-500' :
                  i === 2 ? 'bg-teal-500' :
                  i === 3 ? 'bg-orange-500' :
                  'bg-emerald-500'
                // funnelTimings has only the non-signup steps (4 of 5), so
                // shift the index by one when looking up timing for steps
                // 1..4. The "Signed up" row never has a timing.
                const timing = i === 0 ? null : kpiData.businessHealth.funnelTimings[i - 1]
                return (
                  <div key={step.label} className="flex items-center gap-3">
                    <div className="w-56 shrink-0">
                      <p className="text-sm font-medium text-gray-800">{step.label}</p>
                      <p className="text-xs text-gray-500 leading-tight">{funnelDescriptions[step.label] || ''}</p>
                    </div>
                    <div className="flex-1 h-6 bg-gray-100 rounded-md overflow-hidden">
                      <div className={`h-full ${barColor} transition-all`} style={{ width: `${step.pct}%` }} />
                    </div>
                    <div className="w-24 shrink-0 text-right text-sm tabular-nums">
                      <span className="font-semibold text-gray-900">{step.count}</span>
                      <span className="text-gray-500"> · {step.pct}%</span>
                    </div>
                    <div className="w-20 shrink-0 text-right text-xs text-gray-500 tabular-nums">
                      {timing?.medianDays != null ? `${timing.medianDays}d` : <span className="text-gray-300">—</span>}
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
              {kpiData.leaderboard.length === 0 ? (
                <p className="text-sm text-gray-400">No data yet</p>
              ) : (
                <div className="divide-y divide-gray-100">
                  {kpiData.leaderboard.map((row, idx) => (
                    <button
                      key={row.id}
                      onClick={() => onPickPractitioner(row.id)}
                      className="w-full flex items-center gap-3 py-2.5 hover:bg-gray-50 -mx-2 px-2 rounded transition-colors text-left"
                    >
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
                    </button>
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
                  <span className="text-xs text-gray-400">({kpiData.atRisk.stuck.length})</span>
                </div>
                {kpiData.atRisk.stuck.length === 0 ? (
                  <p className="text-xs text-gray-400 pl-5">None — everyone signed up &gt;7d ago has booked at least once</p>
                ) : (
                  <div className="space-y-1.5">
                    {kpiData.atRisk.stuck.slice(0, 5).map(row => (
                      <button key={row.id} onClick={() => onPickPractitioner(row.id)} className="w-full flex items-center justify-between py-1 hover:bg-gray-50 -mx-2 px-2 rounded transition-colors text-left">
                        <div className="min-w-0">
                          <p className="text-sm text-gray-900 truncate">{row.name}</p>
                          <p className="text-xs text-gray-500 truncate">{row.email}</p>
                        </div>
                        <p className="text-xs text-orange-600 shrink-0 ml-2">{row.daysSinceSignup}d, no bookings</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center gap-1.5 mb-2">
                  <Clock className="w-3.5 h-3.5 text-red-500" />
                  <p className="text-xs font-semibold text-gray-700 uppercase tracking-wider">Going dormant</p>
                  <span className="text-xs text-gray-400">({kpiData.atRisk.dormant.length})</span>
                </div>
                {kpiData.atRisk.dormant.length === 0 ? (
                  <p className="text-xs text-gray-400 pl-5">None — everyone with ≥3 sessions has signed in within 14 days</p>
                ) : (
                  <div className="space-y-1.5">
                    {kpiData.atRisk.dormant.slice(0, 5).map(row => (
                      <button key={row.id} onClick={() => onPickPractitioner(row.id)} className="w-full flex items-center justify-between py-1 hover:bg-gray-50 -mx-2 px-2 rounded transition-colors text-left">
                        <div className="min-w-0">
                          <p className="text-sm text-gray-900 truncate">{row.name}</p>
                          <p className="text-xs text-gray-500 truncate">{row.sessions} sessions</p>
                        </div>
                        <p className="text-xs text-red-600 shrink-0 ml-2">
                          {row.daysSinceSignIn != null ? `${row.daysSinceSignIn}d quiet` : 'never signed in'}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ── Platform stats ─────────────────────────────────────────────────── */}
      <section className="mb-10">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4">
          {mode === 'single' ? 'This practitioner — totals' : 'Platform Totals'}
        </h2>
        <div className="grid grid-cols-3 lg:grid-cols-5 gap-4">
          {[
            { label: 'Members', value: stats?.members || 0, icon: Users, href: '/practitioners', color: 'bg-purple-50 text-purple-600' },
            { label: 'Resources', value: stats?.resources || 0, icon: BookOpen, href: '/resources', color: 'bg-emerald-50 text-emerald-600' },
            { label: 'Bookings', value: stats?.bookings || 0, icon: Calendar, href: '/practitioners', color: 'bg-orange-50 text-orange-600' },
            { label: 'Shared Resources', value: stats?.sharedResources || 0, icon: Share2, href: '/resources', color: 'bg-teal-50 text-teal-600' },
            { label: 'Responses', value: stats?.responses || 0, icon: FileText, href: '/resources', color: 'bg-indigo-50 text-indigo-600' },
          ].map(card => (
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

      {/* ── Recent activity ────────────────────────────────────────────────── */}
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

      {/* ── Quick actions ──────────────────────────────────────────────────── */}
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

// ─── Reusable Business Health card ────────────────────────────────────
function BhCard({
  icon: Icon,
  color,
  label,
  sublabel,
  value,
  accent,
  hint,
}: {
  icon: React.ComponentType<{ className?: string }>
  color: string
  label: string
  sublabel?: string
  value: string
  accent?: string
  hint?: string
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5">
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${color}`}>
          <Icon className="w-5 h-5" />
        </div>
        {accent && (
          <span className="text-xs text-gray-500 tabular-nums">{accent}</span>
        )}
      </div>
      <p className="text-2xl font-bold text-gray-900 leading-tight tabular-nums">{value}</p>
      <p className="text-xs text-gray-700 font-medium mt-1">{label}</p>
      {sublabel && <p className="text-[10px] text-gray-400 uppercase tracking-wider">{sublabel}</p>}
      {hint && <p className="text-[11px] text-gray-500 mt-2 leading-snug">{hint}</p>}
    </div>
  )
}
