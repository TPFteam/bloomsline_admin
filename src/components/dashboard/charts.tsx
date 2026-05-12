'use client'

/**
 * Tiny SVG-with-HTML-overlay charts for the Business dashboard.
 *
 * Shapes (bars, line, fill) draw in SVG with `preserveAspectRatio="none"`
 * so they always fill the container width. Text labels (value above the
 * shape, x-axis label below) render as plain HTML in a flex row aligned
 * with the same grid, so they never get stretched by the SVG.
 */

import { useMemo } from 'react'

interface DataPoint { label: string; value: number }

// ── Bar chart ────────────────────────────────────────────────────────
export function BarChart({
  data,
  height = 120,
  colorClass = 'fill-blue-500',
}: {
  data: DataPoint[]
  height?: number
  colorClass?: string
}) {
  const max = useMemo(() => Math.max(1, ...data.map(d => d.value)), [data])
  return (
    <div className="flex flex-col">
      {/* Value labels — fixed HTML, evenly spaced over the bars */}
      <div className="flex w-full text-[10px] font-semibold text-gray-700 tabular-nums">
        {data.map((d, i) => (
          <div key={i} className="flex-1 text-center min-w-0 truncate">
            {d.value > 0 ? d.value : ''}
          </div>
        ))}
      </div>
      <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }}>
        {data.map((d, i) => {
          const barW = 100 / data.length
          const h = (d.value / max) * (height - 4)
          const x = i * barW + barW * 0.18
          const w = barW * 0.64
          const y = height - h
          return <rect key={i} x={x} y={y} width={w} height={h} className={colorClass} rx={0.5} />
        })}
      </svg>
      <div className="flex w-full text-[10px] text-gray-400 tabular-nums mt-1">
        {data.map((d, i) => (
          <div key={i} className="flex-1 text-center min-w-0 truncate">
            {d.label}
          </div>
        ))}
      </div>
    </div>
  )
}

// ── Line chart ───────────────────────────────────────────────────────
export function LineChart({
  data,
  height = 120,
  strokeClass = 'stroke-emerald-500',
  fillClass = 'fill-emerald-100',
}: {
  data: DataPoint[]
  height?: number
  strokeClass?: string
  fillClass?: string
}) {
  const max = useMemo(() => Math.max(1, ...data.map(d => d.value)), [data])
  const innerH = height - 4
  const stepX = data.length > 1 ? 100 / (data.length - 1) : 0
  const points = data.map((d, i) => {
    const x = i * stepX
    const y = 2 + (innerH - (d.value / max) * innerH)
    return [x, y] as const
  })
  const linePath = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`).join(' ')
  const areaPath = points.length > 0
    ? `${linePath} L ${points[points.length - 1][0].toFixed(2)} ${height} L ${points[0][0].toFixed(2)} ${height} Z`
    : ''
  // Dot fill class inferred from the stroke class so users only pass one.
  const dotFill = strokeClass.replace('stroke-', 'fill-')
  return (
    <div className="flex flex-col">
      <div className="flex w-full text-[10px] font-semibold text-gray-700 tabular-nums">
        {data.map((d, i) => (
          <div key={i} className="flex-1 text-center min-w-0 truncate">
            {d.value > 0 ? d.value : ''}
          </div>
        ))}
      </div>
      <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }}>
        {areaPath && <path d={areaPath} className={fillClass} opacity={0.5} />}
        <path d={linePath} fill="none" className={strokeClass} strokeWidth={1.4} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        {points.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={1.2} className={dotFill} />
        ))}
      </svg>
      <div className="flex w-full text-[10px] text-gray-400 tabular-nums mt-1">
        {data.map((d, i) => (
          <div key={i} className="flex-1 text-center min-w-0 truncate">
            {d.label}
          </div>
        ))}
      </div>
    </div>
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
