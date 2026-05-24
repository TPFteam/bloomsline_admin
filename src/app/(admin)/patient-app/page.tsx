'use client'

import { useEffect, useState } from 'react'
import {
  Sparkles, BookOpen, Users, Share2, Loader2, Camera, Video as VideoIcon, Mic, PenLine, FileText, X,
} from 'lucide-react'
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid,
} from 'recharts'

interface Kpis {
  totalMoments: number
  totalStories: number
  activePatients: number
  sharedMoments: number
}

interface DailyActivity {
  date: string
  moments: number
  stories: number
}

interface LeaderRow {
  id: string
  name: string
  email: string
  members: number
  moments: number
  stories: number
  sharedMoments: number
  lastActivity: string | null
}

interface ActivityItem {
  id: string
  type: 'moment' | 'story'
  subtype: string
  memberName: string
  memberId: string | null
  practitionerId: string | null
  practitionerName: string
  createdAt: string
  title: string | null
}

interface Response {
  kpis: Kpis
  dailyActivity: DailyActivity[]
  practitionerLeaderboard: LeaderRow[]
  recentActivity: ActivityItem[]
}

interface PatientRow {
  id: string
  userId: string | null
  name: string
  email: string
  joinedAt: string
  lastSessionAt: string | null
  status: string | null
  moments: number
  stories: number
  sharedMoments: number
  lastActivity: string | null
}

interface PractitionerDetail {
  practitioner: {
    id: string
    name: string
    email: string
    createdAt: string
    lastSignInAt: string | null
  }
  patients: PatientRow[]
  dailyActivity: DailyActivity[]
  recentActivity: Omit<ActivityItem, 'practitionerId' | 'practitionerName'>[]
}

function formatTimeAgo(iso: string | null) {
  if (!iso) return '—'
  const diffMs = Date.now() - new Date(iso).getTime()
  const minutes = Math.floor(diffMs / 60000)
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m ago`
  if (hours < 24) return `${hours}h ago`
  if (days < 7) return `${days}d ago`
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function momentSubtypeIcon(subtype: string) {
  switch (subtype) {
    case 'photo': return Camera
    case 'video': return VideoIcon
    case 'voice': return Mic
    case 'write': return PenLine
    default: return Sparkles
  }
}

export default function PatientAppPage() {
  const [data, setData] = useState<Response | null>(null)
  const [loading, setLoading] = useState(true)
  const [selectedPractId, setSelectedPractId] = useState<string | null>(null)
  const [detail, setDetail] = useState<PractitionerDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)

  useEffect(() => {
    fetch('/api/admin/patient-app-insights')
      .then(r => r.json())
      .then(setData)
      .catch(err => console.error(err))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (!selectedPractId) {
      setDetail(null)
      return
    }
    setDetail(null)
    setDetailLoading(true)
    fetch(`/api/admin/patient-app-insights/${selectedPractId}`)
      .then(r => r.json())
      .then((d) => {
        // Only accept well-formed responses — error payloads land here
        // too and would crash the render with undefined fields.
        if (d && d.practitioner) setDetail(d)
        else setDetail(null)
      })
      .catch(err => console.error(err))
      .finally(() => setDetailLoading(false))
  }, [selectedPractId])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSelectedPractId(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (loading) {
    return (
      <div className="flex items-center justify-center py-32">
        <Loader2 className="w-6 h-6 text-gray-400 animate-spin" />
      </div>
    )
  }

  if (!data) {
    return (
      <div className="text-center py-32 text-gray-500">Couldn’t load insights.</div>
    )
  }

  const kpis = [
    { label: 'Total moments', value: data.kpis.totalMoments, icon: Sparkles, accent: 'text-teal-600 bg-teal-50' },
    { label: 'Total stories', value: data.kpis.totalStories, icon: BookOpen, accent: 'text-violet-600 bg-violet-50' },
    { label: 'Active patients · 7d', value: data.kpis.activePatients, icon: Users, accent: 'text-blue-600 bg-blue-50' },
    { label: 'Moments shared', value: data.kpis.sharedMoments, icon: Share2, accent: 'text-amber-600 bg-amber-50' },
  ]

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-semibold text-gray-900">Patient App</h1>
        <p className="text-sm text-gray-500 mt-1">
          B2C app activity — moments, stories, and patient engagement across all real practitioners. Last 30 days unless noted.
        </p>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {kpis.map((k) => {
          const Icon = k.icon
          return (
            <div key={k.label} className="bg-white border border-gray-200 rounded-xl p-4">
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${k.accent}`}>
                <Icon className="w-4 h-4" />
              </div>
              <p className="text-2xl font-semibold text-gray-900 mt-3 tabular-nums">{k.value.toLocaleString()}</p>
              <p className="text-xs text-gray-500 mt-1">{k.label}</p>
            </div>
          )
        })}
      </div>

      {/* Activity over time */}
      <section className="bg-white border border-gray-200 rounded-xl p-5">
        <header className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-semibold text-gray-900">Activity over time</h2>
            <p className="text-xs text-gray-500 mt-0.5">Moments + stories created per day, last 30 days.</p>
          </div>
        </header>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data.dailyActivity} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
              <CartesianGrid stroke="#f3f4f6" vertical={false} />
              <XAxis
                dataKey="date"
                tickFormatter={(d) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                tick={{ fontSize: 11, fill: '#9ca3af' }}
                tickLine={false}
                axisLine={false}
                minTickGap={24}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 11, fill: '#9ca3af' }}
                tickLine={false}
                axisLine={false}
                width={30}
              />
              <Tooltip
                contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e5e7eb' }}
                labelFormatter={(d) => new Date(d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
              />
              <Line type="monotone" dataKey="moments" stroke="#14b8a6" strokeWidth={2} dot={false} name="Moments" />
              <Line type="monotone" dataKey="stories" stroke="#8b5cf6" strokeWidth={2} dot={false} name="Stories" />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="flex items-center gap-5 mt-3 text-xs text-gray-500">
          <span className="inline-flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-teal-500" /> Moments
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-violet-500" /> Stories
          </span>
        </div>
      </section>

      {/* Two-column: leaderboard + recent activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Practitioner leaderboard */}
        <section className="lg:col-span-2 bg-white border border-gray-200 rounded-xl overflow-hidden">
          <header className="px-5 py-4 border-b border-gray-100">
            <h2 className="text-base font-semibold text-gray-900">Practitioner leaderboard</h2>
            <p className="text-xs text-gray-500 mt-0.5">Engagement across each practitioner’s patients · last 30 days.</p>
          </header>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-[11px] uppercase tracking-wider text-gray-500">
                <tr>
                  <th className="text-left font-medium px-5 py-2.5">Practitioner</th>
                  <th className="text-right font-medium px-3 py-2.5">Patients</th>
                  <th className="text-right font-medium px-3 py-2.5">Moments</th>
                  <th className="text-right font-medium px-3 py-2.5">Stories</th>
                  <th className="text-right font-medium px-3 py-2.5">Shared</th>
                  <th className="text-right font-medium px-5 py-2.5">Last activity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {data.practitionerLeaderboard.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-10 text-gray-400 text-xs">No practitioners yet.</td>
                  </tr>
                ) : (
                  data.practitionerLeaderboard.map((row) => (
                    <tr
                      key={row.id}
                      onClick={() => setSelectedPractId(row.id)}
                      className="hover:bg-gray-50/60 cursor-pointer"
                    >
                      <td className="px-5 py-3">
                        <p className="font-medium text-gray-900">{row.name}</p>
                        <p className="text-[11px] text-gray-400">{row.email}</p>
                      </td>
                      <td className="text-right tabular-nums px-3 text-gray-700">{row.members}</td>
                      <td className="text-right tabular-nums px-3 text-gray-700">{row.moments}</td>
                      <td className="text-right tabular-nums px-3 text-gray-700">{row.stories}</td>
                      <td className="text-right tabular-nums px-3 text-gray-700">{row.sharedMoments}</td>
                      <td className="text-right tabular-nums px-5 text-gray-500">{formatTimeAgo(row.lastActivity)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Recent activity stream */}
        <section className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <header className="px-5 py-4 border-b border-gray-100">
            <h2 className="text-base font-semibold text-gray-900">Recent activity</h2>
            <p className="text-xs text-gray-500 mt-0.5">Latest moments + stories across all patients.</p>
          </header>
          <ul className="divide-y divide-gray-100 max-h-[480px] overflow-y-auto">
            {data.recentActivity.length === 0 ? (
              <li className="py-10 text-center text-gray-400 text-xs">No activity in the last 30 days.</li>
            ) : (
              data.recentActivity.map((item) => {
                const Icon = item.type === 'moment' ? momentSubtypeIcon(item.subtype) : FileText
                const accent = item.type === 'moment' ? 'text-teal-600 bg-teal-50' : 'text-violet-600 bg-violet-50'
                return (
                  <li key={item.id} className="px-5 py-3 flex items-start gap-3">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${accent}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-gray-900 truncate">
                        <span className="font-medium">{item.memberName}</span>
                        <span className="text-gray-500"> · {item.type === 'moment' ? item.subtype : 'story'}</span>
                      </p>
                      {item.title && (
                        <p className="text-xs text-gray-500 truncate mt-0.5">“{item.title}”</p>
                      )}
                      <p className="text-[11px] text-gray-400 mt-0.5 truncate">
                        {item.practitionerName || 'No practitioner'} · {formatTimeAgo(item.createdAt)}
                      </p>
                    </div>
                  </li>
                )
              })
            )}
          </ul>
        </section>
      </div>

      {/* Practitioner detail side panel */}
      {selectedPractId && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setSelectedPractId(null)}
          />
          <aside className="relative h-full w-full max-w-2xl bg-white shadow-2xl border-l border-gray-200 flex flex-col">
            <header className="px-6 py-4 border-b border-gray-100 flex items-start justify-between gap-4">
              {detail ? (
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold text-gray-900 truncate">{detail.practitioner.name}</h2>
                  <p className="text-xs text-gray-500 truncate">{detail.practitioner.email}</p>
                  <p className="text-[11px] text-gray-400 mt-1">
                    Joined {new Date(detail.practitioner.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                    {detail.practitioner.lastSignInAt && ` · Last sign-in ${formatTimeAgo(detail.practitioner.lastSignInAt)}`}
                  </p>
                </div>
              ) : (
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold text-gray-900">Loading…</h2>
                </div>
              )}
              <button
                onClick={() => setSelectedPractId(null)}
                className="p-1.5 -mr-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 shrink-0"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </header>

            <div className="flex-1 overflow-y-auto">
              {detailLoading || !detail ? (
                <div className="flex items-center justify-center py-20">
                  <Loader2 className="w-5 h-5 text-gray-400 animate-spin" />
                </div>
              ) : (
                <div className="p-6 space-y-6">
                  {/* Activity chart for this practitioner */}
                  <section>
                    <h3 className="text-sm font-semibold text-gray-900 mb-2">Activity · last 30 days</h3>
                    <div className="h-44">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={detail.dailyActivity} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
                          <CartesianGrid stroke="#f3f4f6" vertical={false} />
                          <XAxis
                            dataKey="date"
                            tickFormatter={(d) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                            tick={{ fontSize: 10, fill: '#9ca3af' }}
                            tickLine={false}
                            axisLine={false}
                            minTickGap={24}
                          />
                          <YAxis
                            allowDecimals={false}
                            tick={{ fontSize: 10, fill: '#9ca3af' }}
                            tickLine={false}
                            axisLine={false}
                            width={28}
                          />
                          <Tooltip
                            contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e5e7eb' }}
                            labelFormatter={(d) => new Date(d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                          />
                          <Line type="monotone" dataKey="moments" stroke="#14b8a6" strokeWidth={2} dot={false} name="Moments" />
                          <Line type="monotone" dataKey="stories" stroke="#8b5cf6" strokeWidth={2} dot={false} name="Stories" />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </section>

                  {/* Patients table */}
                  <section>
                    <h3 className="text-sm font-semibold text-gray-900 mb-2">
                      Patients <span className="text-gray-400 font-normal">({detail.patients.length})</span>
                    </h3>
                    {detail.patients.length === 0 ? (
                      <p className="text-xs text-gray-400 italic">No patients yet.</p>
                    ) : (
                      <div className="border border-gray-200 rounded-lg overflow-hidden">
                        <table className="w-full text-sm">
                          <thead className="bg-gray-50 text-[10px] uppercase tracking-wider text-gray-500">
                            <tr>
                              <th className="text-left font-medium px-3 py-2">Patient</th>
                              <th className="text-right font-medium px-2 py-2">Moments</th>
                              <th className="text-right font-medium px-2 py-2">Stories</th>
                              <th className="text-right font-medium px-2 py-2">Shared</th>
                              <th className="text-right font-medium px-3 py-2">Last activity</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100">
                            {detail.patients.map(p => (
                              <tr key={p.id} className="hover:bg-gray-50/70">
                                <td className="px-3 py-2">
                                  <p className="text-gray-900 truncate">{p.name}</p>
                                  {p.email && <p className="text-[10px] text-gray-400 truncate">{p.email}</p>}
                                </td>
                                <td className="text-right tabular-nums px-2 text-gray-700">{p.moments}</td>
                                <td className="text-right tabular-nums px-2 text-gray-700">{p.stories}</td>
                                <td className="text-right tabular-nums px-2 text-gray-700">{p.sharedMoments}</td>
                                <td className="text-right tabular-nums px-3 text-gray-500 text-xs whitespace-nowrap">{formatTimeAgo(p.lastActivity)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>

                  {/* Recent activity for this practitioner */}
                  <section>
                    <h3 className="text-sm font-semibold text-gray-900 mb-2">Recent activity</h3>
                    {detail.recentActivity.length === 0 ? (
                      <p className="text-xs text-gray-400 italic">No activity in the last 30 days.</p>
                    ) : (
                      <ul className="border border-gray-200 rounded-lg divide-y divide-gray-100 overflow-hidden">
                        {detail.recentActivity.map(item => {
                          const Icon = item.type === 'moment' ? momentSubtypeIcon(item.subtype) : FileText
                          const accent = item.type === 'moment' ? 'text-teal-600 bg-teal-50' : 'text-violet-600 bg-violet-50'
                          return (
                            <li key={item.id} className="px-3 py-2 flex items-start gap-3">
                              <div className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 ${accent}`}>
                                <Icon className="w-3.5 h-3.5" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-sm text-gray-900 truncate">
                                  <span className="font-medium">{item.memberName}</span>
                                  <span className="text-gray-500"> · {item.type === 'moment' ? item.subtype : 'story'}</span>
                                </p>
                                {item.title && (
                                  <p className="text-xs text-gray-500 truncate mt-0.5">“{item.title}”</p>
                                )}
                                <p className="text-[11px] text-gray-400 mt-0.5">{formatTimeAgo(item.createdAt)}</p>
                              </div>
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </section>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  )
}
