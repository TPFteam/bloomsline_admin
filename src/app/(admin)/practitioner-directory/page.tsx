'use client'

import { useEffect, useMemo, useState } from 'react'
import { Loader2, ExternalLink, FlaskConical, Eye, Check } from 'lucide-react'
import { toast } from 'sonner'

const CARE_URL = 'https://www.bloomsline.com'

interface Row {
  key: string
  name: string
  avatar: string | null
  slug: string
  userId: string | null
  profileId: string | null
  publicId: string | null
  hasAccount: boolean
  isDemo: boolean
  visible: boolean
}

function Switch({ on, disabled, onClick }: { on: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-pressed={on}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${on ? 'bg-teal-600' : 'bg-gray-200'} ${disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}
    >
      <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${on ? 'translate-x-6' : 'translate-x-1'}`} />
    </button>
  )
}

export default function PractitionerDirectoryPage() {
  const [rows, setRows] = useState<Row[]>([])
  const [baseline, setBaseline] = useState<Row[]>([]) // last-saved state, for diffing
  const [ready, setReady] = useState(false)
  const [saving, setSaving] = useState(false)

  const load = async () => {
    const res = await fetch('/api/admin/practitioner-directory')
    const d = await res.json().catch(() => ({ practitioners: [] }))
    const list = (d.practitioners || []) as Row[]
    setRows(list)
    setBaseline(list)
    setReady(true)
  }
  useEffect(() => { load() }, [])

  // Local edits only — nothing hits the server until Save.
  const setRow = (key: string, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  const toggleDemo = (r: Row) => {
    const next = !r.isDemo
    setRow(r.key, next ? { isDemo: true, visible: false } : { isDemo: false }) // demo hides them
  }
  const toggleVisible = (r: Row) => setRow(r.key, { visible: !r.visible })

  const baseMap = useMemo(() => new Map(baseline.map((r) => [r.key, r])), [baseline])
  const changed = rows.filter((r) => {
    const b = baseMap.get(r.key)
    return b && (b.isDemo !== r.isDemo || b.visible !== r.visible)
  })

  const discard = () => setRows(baseline)

  const save = async () => {
    if (!changed.length) return
    setSaving(true)
    const res = await fetch('/api/admin/practitioner-directory', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        changes: changed.map((r) => ({ profileId: r.profileId, publicId: r.publicId, userId: r.userId, isDemo: r.isDemo, visible: r.visible })),
      }),
    })
    setSaving(false)
    if (!res.ok) { toast.error('Save failed'); return }
    setBaseline(rows) // commit the current state as the new baseline
    toast.success(`Saved ${changed.length} change${changed.length > 1 ? 's' : ''}`)
  }

  return (
    <div className="max-w-3xl pb-24">
      <h1 className="text-2xl font-bold text-gray-900 mb-1">Practitioner directory</h1>
      <p className="text-sm text-gray-500 mb-8">
        Control who appears on <span className="font-medium">bloomsline.com/our-practitioners</span>, and flag test accounts as demo.
      </p>

      {!ready ? (
        <div className="py-24 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-gray-300" /></div>
      ) : rows.length === 0 ? (
        <p className="text-sm text-gray-400 py-6">No practitioners found.</p>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center gap-4 px-4 pb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
            <div className="flex-1">Practitioner</div>
            <div className="w-20 text-center flex items-center justify-center gap-1"><FlaskConical className="w-3.5 h-3.5" /> Demo</div>
            <div className="w-20 text-center flex items-center justify-center gap-1"><Eye className="w-3.5 h-3.5" /> Visible</div>
          </div>

          {rows.map((r) => {
            const dirty = (() => { const b = baseMap.get(r.key); return b && (b.isDemo !== r.isDemo || b.visible !== r.visible) })()
            return (
              <div key={r.key} className={`flex items-center gap-4 rounded-2xl border bg-white px-4 py-3 ${dirty ? 'border-teal-300 ring-1 ring-teal-100' : 'border-gray-100'}`}>
                {r.avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.avatar} alt="" className="w-10 h-10 rounded-full object-cover shrink-0" />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-teal-100 flex items-center justify-center text-teal-700 text-sm font-medium shrink-0">{r.name.charAt(0)}</div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-gray-900 truncate">{r.name}</p>
                    {!r.hasAccount && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-500 border border-gray-200">no account</span>}
                    {r.isDemo && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">demo</span>}
                  </div>
                  <a href={`${CARE_URL}/p/${r.slug}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-gray-400 hover:text-teal-700">
                    /p/{r.slug} <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <div className="w-20 flex justify-center">
                  <Switch on={r.isDemo} disabled={!r.hasAccount} onClick={() => toggleDemo(r)} />
                </div>
                <div className="w-20 flex justify-center">
                  {/* A demo is never shown publicly; flip demo off first. */}
                  <Switch on={r.visible && !r.isDemo} disabled={r.isDemo} onClick={() => toggleVisible(r)} />
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Sticky save bar — one write for all edits. */}
      {changed.length > 0 && (
        <div className="fixed bottom-0 left-56 right-0 z-40 border-t border-gray-200 bg-white/95 backdrop-blur px-8 py-3 flex items-center justify-end gap-3">
          <span className="text-sm text-gray-500 mr-auto">{changed.length} unsaved change{changed.length > 1 ? 's' : ''}</span>
          <button onClick={discard} disabled={saving} className="px-3.5 py-1.5 text-sm text-gray-500 hover:text-gray-800 disabled:opacity-50">Discard</button>
          <button onClick={save} disabled={saving} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-medium bg-gray-900 text-white hover:bg-gray-800 disabled:opacity-50">
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />} Save changes
          </button>
        </div>
      )}
    </div>
  )
}
