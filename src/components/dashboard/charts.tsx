'use client'

/**
 * Tiny inline-SVG charts for the Business dashboard. Pure presentational
 * components — they accept raw arrays and draw bars / lines / matrices.
 * No chart library, no client-state, no event handlers.
 */

import { useMemo } from 'react'

// ── Bar chart ────────────────────────────────────────────────────────
export function BarChart({
  data,
  height = 140,
  colorClass = 'fill-blue-500',
  formatLabel = (d) => d.label,
  formatValue = (d) => String(d.value),
}: {
  data: Array<{ label: string; value: number }>
  height?: number
  colorClass?: string
  formatLabel?: (d: { label: string; value: number }) => string
  formatValue?: (d: { label: string; value: number }) => string
}) {
  const max = useMemo(() => Math.max(1, ...data.map(d => d.value)), [data])
  const barW = 100 / data.length
  return (
    <div>
      <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }}>
        {data.map((d, i) => {
          const h = max === 0 ? 0 : (d.value / max) * (height - 24)
          const x = i * barW + barW * 0.15
          const w = barW * 0.7
          const y = height - 16 - h
          return (
            <g key={i}>
              <rect x={x} y={y} width={w} height={h} className={`${colorClass}`} rx={0.4} />
              {d.value > 0 && (
                <text x={x + w / 2} y={Math.max(8, y - 2)} textAnchor="middle" className="fill-gray-700" style={{ fontSize: 4, fontWeight: 600 }}>
                  {formatValue(d)}
                </text>
              )}
              <text x={x + w / 2} y={height - 4} textAnchor="middle" className="fill-gray-400" style={{ fontSize: 4 }}>
                {formatLabel(d)}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

// ── Line chart ───────────────────────────────────────────────────────
export function LineChart({
  data,
  height = 140,
  strokeClass = 'stroke-emerald-500',
  fillClass = 'fill-emerald-100',
  formatLabel = (d) => d.label,
  formatValue = (d) => String(d.value),
}: {
  data: Array<{ label: string; value: number }>
  height?: number
  strokeClass?: string
  fillClass?: string
  formatLabel?: (d: { label: string; value: number }) => string
  formatValue?: (d: { label: string; value: number }) => string
}) {
  const max = useMemo(() => Math.max(1, ...data.map(d => d.value)), [data])
  const stepX = data.length > 1 ? 100 / (data.length - 1) : 0
  const innerH = height - 24
  const points = data.map((d, i) => {
    const x = i * stepX
    const y = 8 + (max === 0 ? innerH : innerH - (d.value / max) * innerH)
    return [x, y] as const
  })
  const linePath = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`).join(' ')
  const areaPath = points.length
    ? `${linePath} L ${points[points.length - 1][0].toFixed(2)} ${height - 16} L ${points[0][0].toFixed(2)} ${height - 16} Z`
    : ''
  return (
    <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }}>
      {areaPath && <path d={areaPath} className={fillClass} opacity={0.4} />}
      <path d={linePath} fill="none" className={strokeClass} strokeWidth={1} strokeLinejoin="round" />
      {points.map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={0.9} className={strokeClass.replace('stroke-', 'fill-')} />
          {data[i].value > 0 && (
            <text x={x} y={Math.max(6, y - 3)} textAnchor="middle" className="fill-gray-700" style={{ fontSize: 4, fontWeight: 600 }}>
              {formatValue(data[i])}
            </text>
          )}
          <text x={x} y={height - 4} textAnchor="middle" className="fill-gray-400" style={{ fontSize: 4 }}>
            {formatLabel(data[i])}
          </text>
        </g>
      ))}
    </svg>
  )
}

// ── Cohort retention matrix ──────────────────────────────────────────
export function CohortMatrix({
  cohorts,
}: {
  cohorts: Array<{ label: string; size: number; retention: Array<number | null> }>
}) {
  const cellColor = (pct: number | null): string => {
    if (pct == null) return 'bg-gray-50 text-gray-300'
    if (pct >= 80) return 'bg-emerald-500 text-white'
    if (pct >= 60) return 'bg-emerald-300 text-emerald-900'
    if (pct >= 40) return 'bg-amber-200 text-amber-900'
    if (pct >= 20) return 'bg-orange-200 text-orange-900'
    return 'bg-red-200 text-red-900'
  }
  const maxLen = Math.max(0, ...cohorts.map(c => c.retention.length))
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-gray-500 uppercase tracking-wider">
            <th className="text-left pr-3 pb-2 font-medium">Cohort</th>
            <th className="text-left px-2 pb-2 font-medium">Size</th>
            {Array.from({ length: maxLen }).map((_, i) => (
              <th key={i} className="text-center px-1 pb-2 font-medium">M{i}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cohorts.map((row) => (
            <tr key={row.label} className="border-t border-gray-100">
              <td className="py-1.5 pr-3 text-gray-800 font-medium tabular-nums">{row.label}</td>
              <td className="py-1.5 px-2 text-gray-500 tabular-nums">{row.size}</td>
              {row.retention.map((pct, i) => (
                <td key={i} className="py-1 px-0.5">
                  <div className={`text-[10px] font-medium text-center rounded ${cellColor(pct)} py-1 tabular-nums`}>
                    {pct == null ? '—' : `${pct}%`}
                  </div>
                </td>
              ))}
              {/* Pad empty columns so rows align */}
              {Array.from({ length: Math.max(0, maxLen - row.retention.length) }).map((_, i) => (
                <td key={`pad-${i}`} className="py-1 px-0.5" />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
