'use client'

import { useEffect, useState } from 'react'
import {
  Users, BookOpen, Mail, FolderOpen, Calendar, Share2, FileText, Loader2,
  UserCheck, CalendarCheck, Activity, TrendingUp,
  Zap, Repeat, MessageSquare, Heart, CheckCircle2,
  XCircle, Gauge, Layers, BarChart3, LineChart as LineIcon, Grid3x3,
} from 'lucide-react'
import Link from 'next/link'
import { BarChart, LineChart, CohortMatrix } from '@/components/dashboard/charts'

interface Stats { practitioners: number; resources: number; members: number; bookings: number; sessions: number; sharedResources: number; responses: number }

interface ConversionStat { completed: number; total: number; pct: number | null }
interface ResponseStat   { responses: number; shares: number; pct: number | null }
interface CancellationStat { cancelled: number; noShow: number; total: number; cancelledPct: number | null; noShowPct: number | null }
interface FunnelTimingAll { label: string; medianDays: number | null; sampleSize: number }
interface BusinessHealth {
  timeToFirstBookingMedian: { days: number | null; sampleSize: number }
  weeklyActivePractitioners: { count: number; total: number; pct: number }
  bookingToSessionConversion: ConversionStat
  patientsPerActivePractitioner: { mean: number; median: number; activeCount: number }
  resourceResponseRate: ResponseStat
  retention30d: { cohortSize: number; stillActive: number; pct: number | null }
  funnelTimings: FunnelTimingAll[]
  cancellationStats: CancellationStat
  sessionsPerActiveWeekly: { perPractitioner: number; totalLast7d: number; activePractitioners: number }
  resourcesPerPatient: { median: number; mean: number; patients: number }
}
interface Growth {
  weeklySignups: Array<{ weekStart: string; count: number }>
  weeklySessions: Array<{ weekStart: string; count: number }>
  cohortRetention: Array<{ cohortStart: string; label: string; size: number; retention: Array<number | null> }>
}
interface AllKpis { totalPractitioners: number; newThisWeek: number; activeLast30Days: number; withAtLeastOneBooking: number; withGoogleCalendar: number; avgSessionsPerPractitioner: number }

interface KpiResponse {
  mode: 'all'
  kpis: AllKpis
  businessHealth: BusinessHealth
  growth: Growth
}

export default function BusinessDashboard() {
  const [stats, setStats] = useState<Stats | null>(null)
  const [data, setData] = useState<KpiResponse | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function fetchAll() {
      setLoading(true)
      try {
        const [statsRes, kpiRes] = await Promise.all([
          fetch('/api/admin/stats'),
          fetch('/api/admin/practitioner-kpis'),
        ])
        if (statsRes.ok) {
          const d = await statsRes.json()
          setStats(d.stats)
        }
        if (kpiRes.ok) {
          const d = await kpiRes.json()
          if (d.mode === 'all') setData(d)
        }
      } catch (err) {
        console.error('Failed to fetch business data:', err)
      }
      setLoading(false)
    }
    fetchAll()
  }, [])

  if (loading || !data) {
    return <div className="flex items-center justify-center py-20"><Loader2 className="w-8 h-8 text-gray-400 animate-spin" /></div>
  }

  const bh = data.businessHealth
  const growth = data.growth

  const weekLabel = (iso: string) => {
    const d = new Date(iso)
    return d.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' })
  }

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Business</h1>
        <p className="text-sm text-gray-500 mt-1">Growth, activation, retention — investor-facing health of the platform</p>
      </div>

      {/* ── Growth (Tier 3) ─────────────────────────────────────────────── */}
      <section className="mb-10">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4">Growth</h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
          <div className="bg-white rounded-xl border border-gray-200 p-5">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-semibold text-gray-900 flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-blue-500" /> Weekly practitioner signups
                </h3>
                <p className="text-xs text-gray-500">Last 12 weeks</p>
              </div>
              <div className="text-right">
                <p className="text-2xl font-bold text-gray-900 tabular-nums">
                  {growth.weeklySignups.reduce((s, d) => s + d.count, 0)}
                </p>
                <p className="text-[10px] text-gray-400 uppercase tracking-wider">12-week total</p>
              </div>
            </div>
            <BarChart
              data={growth.weeklySignups.map(d => ({ label: weekLabel(d.weekStart), value: d.count }))}
              colorClass="fill-blue-500"
            />
          </div>

          <div className="bg-white rounded-xl border border-gray-200 p-5">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-semibold text-gray-900 flex items-center gap-2">
                  <LineIcon className="w-4 h-4 text-emerald-500" /> Weekly completed sessions
                </h3>
                <p className="text-xs text-gray-500">Last 12 weeks</p>
              </div>
              <div className="text-right">
                <p className="text-2xl font-bold text-gray-900 tabular-nums">
                  {growth.weeklySessions.reduce((s, d) => s + d.count, 0)}
                </p>
                <p className="text-[10px] text-gray-400 uppercase tracking-wider">12-week total</p>
              </div>
            </div>
            <LineChart
              data={growth.weeklySessions.map(d => ({ label: weekLabel(d.weekStart), value: d.count }))}
              strokeClass="stroke-emerald-500"
              fillClass="fill-emerald-100"
            />
          </div>
        </div>

        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <h3 className="font-semibold text-gray-900 flex items-center gap-2 mb-1">
            <Grid3x3 className="w-4 h-4 text-violet-500" /> Cohort retention
          </h3>
          <p className="text-xs text-gray-500 mb-4">
            % of each signup-month cohort active in subsequent months (≥1 sign-in / booking / session). Greener = stickier.
          </p>
          <CohortMatrix cohorts={growth.cohortRetention} />
        </div>
      </section>

      {/* ── Activation & reliability ────────────────────────────────────── */}
      <section className="mb-10">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-1">Activation & reliability</h2>
        <p className="text-xs text-gray-400 mb-4">How fast practitioners reach value, and how reliably the platform delivers it</p>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <BhCard
            icon={Zap}
            color="bg-amber-50 text-amber-600"
            label="Time to first booking"
            sublabel={`median · n=${bh.timeToFirstBookingMedian.sampleSize}`}
            value={bh.timeToFirstBookingMedian.days != null ? `${bh.timeToFirstBookingMedian.days}d` : '—'}
            hint="How fast practitioners reach their first appointment"
          />
          <BhCard
            icon={Activity}
            color="bg-violet-50 text-violet-600"
            label="Weekly active"
            sublabel="last 7 days"
            value={`${bh.weeklyActivePractitioners.count} / ${bh.weeklyActivePractitioners.total}`}
            accent={`${bh.weeklyActivePractitioners.pct}%`}
            hint="Signed in, booked, or ran a session"
          />
          <BhCard
            icon={CheckCircle2}
            color="bg-emerald-50 text-emerald-600"
            label="Booking → session"
            sublabel="last 90 days"
            value={bh.bookingToSessionConversion.pct != null ? `${bh.bookingToSessionConversion.pct}%` : '—'}
            accent={`${bh.bookingToSessionConversion.completed} / ${bh.bookingToSessionConversion.total}`}
            hint="Past bookings that weren't cancelled or no-show"
          />
          <BhCard
            icon={XCircle}
            color="bg-red-50 text-red-600"
            label="Cancellation rate"
            sublabel={`last 30d · n=${bh.cancellationStats.total}`}
            value={bh.cancellationStats.cancelledPct != null ? `${bh.cancellationStats.cancelledPct}%` : '—'}
            accent={`${bh.cancellationStats.noShowPct ?? 0}% no-show`}
            hint="Past bookings cancelled by either side"
          />
          <BhCard
            icon={Repeat}
            color="bg-indigo-50 text-indigo-600"
            label="30-day retention"
            sublabel={`cohort: ${bh.retention30d.cohortSize}`}
            value={bh.retention30d.pct != null ? `${bh.retention30d.pct}%` : '—'}
            accent={`${bh.retention30d.stillActive} still active`}
            hint="Practitioners signed up ≥30d ago, active this week"
          />
        </div>
      </section>

      {/* ── Engagement value ────────────────────────────────────────────── */}
      <section className="mb-10">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-1">Engagement value</h2>
        <p className="text-xs text-gray-400 mb-4">Volume per practitioner and patient-side engagement depth</p>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <BhCard
            icon={Heart}
            color="bg-pink-50 text-pink-600"
            label="Patients / active practitioner"
            sublabel={`active: ${bh.patientsPerActivePractitioner.activeCount}`}
            value={`${bh.patientsPerActivePractitioner.mean}`}
            accent={`med ${bh.patientsPerActivePractitioner.median}`}
            hint="Average patient load — proxy for network effect"
          />
          <BhCard
            icon={Gauge}
            color="bg-orange-50 text-orange-600"
            label="Sessions / active / week"
            sublabel={`${bh.sessionsPerActiveWeekly.totalLast7d} total · ${bh.sessionsPerActiveWeekly.activePractitioners} active`}
            value={`${bh.sessionsPerActiveWeekly.perPractitioner}`}
            hint="Volume an active practitioner runs per week"
          />
          <BhCard
            icon={MessageSquare}
            color="bg-teal-50 text-teal-600"
            label="Resource response rate"
            sublabel="last 90 days"
            value={bh.resourceResponseRate.pct != null ? `${bh.resourceResponseRate.pct}%` : '—'}
            accent={`${bh.resourceResponseRate.responses} / ${bh.resourceResponseRate.shares}`}
            hint="Patients responding to what's shared with them"
          />
          <BhCard
            icon={Layers}
            color="bg-cyan-50 text-cyan-600"
            label="Resources / patient"
            sublabel={`median · patients: ${bh.resourcesPerPatient.patients}`}
            value={`${bh.resourcesPerPatient.median}`}
            accent={`mean ${bh.resourcesPerPatient.mean}`}
            hint="Between-session content depth per patient"
          />
        </div>
      </section>

      {/* ── Platform totals ─────────────────────────────────────────────── */}
      <section className="mb-10">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4">Platform totals</h2>
        <div className="grid grid-cols-3 lg:grid-cols-6 gap-4">
          <KpiCard icon={Users} color="bg-blue-50 text-blue-600" label="Practitioners" value={data.kpis.totalPractitioners} />
          <KpiCard icon={TrendingUp} color="bg-emerald-50 text-emerald-600" label="New This Week" value={data.kpis.newThisWeek} />
          <KpiCard icon={UserCheck} color="bg-purple-50 text-purple-600" label="Members" value={stats?.members || 0} />
          <KpiCard icon={CalendarCheck} color="bg-orange-50 text-orange-600" label="Bookings" value={stats?.bookings || 0} />
          <KpiCard icon={Share2} color="bg-teal-50 text-teal-600" label="Shared Resources" value={stats?.sharedResources || 0} />
          <KpiCard icon={FileText} color="bg-indigo-50 text-indigo-600" label="Responses" value={stats?.responses || 0} />
        </div>
      </section>

      {/* ── Quick actions ───────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-4">
        <Link href="/invites">
          <div className="bg-white rounded-xl border border-gray-200 p-5 hover:shadow-md transition-shadow flex items-center gap-4">
            <div className="w-10 h-10 rounded-lg bg-orange-50 flex items-center justify-center"><Mail className="w-5 h-5 text-orange-600" /></div>
            <div>
              <p className="font-medium text-gray-900">Invite Practitioners</p>
              <p className="text-sm text-gray-500">Send invitations to join the platform</p>
            </div>
          </div>
        </Link>
        <Link href="/dataroom">
          <div className="bg-white rounded-xl border border-gray-200 p-5 hover:shadow-md transition-shadow flex items-center gap-4">
            <div className="w-10 h-10 rounded-lg bg-amber-50 flex items-center justify-center"><FolderOpen className="w-5 h-5 text-amber-600" /></div>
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

function KpiCard({ icon: Icon, color, label, value }: {
  icon: React.ComponentType<{ className?: string }>
  color: string
  label: string
  value: string | number
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5">
      <div className={`w-10 h-10 rounded-lg flex items-center justify-center mb-3 ${color}`}>
        <Icon className="w-5 h-5" />
      </div>
      <p className="text-2xl font-bold text-gray-900">{value}</p>
      <p className="text-xs text-gray-500">{label}</p>
    </div>
  )
}

function BhCard({ icon: Icon, color, label, sublabel, value, accent, hint }: {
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
        {accent && <span className="text-xs text-gray-500 tabular-nums">{accent}</span>}
      </div>
      <p className="text-2xl font-bold text-gray-900 leading-tight tabular-nums">{value}</p>
      <p className="text-xs text-gray-700 font-medium mt-1">{label}</p>
      {sublabel && <p className="text-[10px] text-gray-400 uppercase tracking-wider">{sublabel}</p>}
      {hint && <p className="text-[11px] text-gray-500 mt-2 leading-snug">{hint}</p>}
    </div>
  )
}
