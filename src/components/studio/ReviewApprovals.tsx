'use client'

import { useEffect, useState } from 'react'
import { Loader2, Check, MessageSquare, Eye, EyeOff, Star } from 'lucide-react'
import { toast } from 'sonner'

interface Review {
  id: string
  practitioner_id: string
  rating: number | null
  content: string
  consent_publish: boolean
  status: string
  review_note: string | null
  submitted_at: string | null
}
type Author = { name: string; avatar_url: string | null }

export function ReviewApprovals() {
  const [pending, setPending] = useState<Review[]>([])
  const [live, setLive] = useState<Review[]>([])
  const [unpublished, setUnpublished] = useState<Review[]>([])
  const [authors, setAuthors] = useState<Record<string, Author>>({})
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)

  async function load() {
    const res = await fetch('/api/admin/reviews')
    if (!res.ok) { setReady(true); return }
    const d = await res.json()
    setPending(d.pending || []); setLive(d.live || []); setUnpublished(d.unpublished || []); setAuthors(d.authors || {})
    setReady(true)
  }
  useEffect(() => { load() }, [])

  async function act(id: string, action: string, note?: string) {
    setBusy(id)
    const res = await fetch('/api/admin/reviews', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, id, note }),
    })
    setBusy(null)
    if (!res.ok) {
      const e = await res.json().catch(() => ({}))
      toast.error(e?.error === 'no_consent' ? 'No consent to publish this review' : 'Action failed')
      return
    }
    toast.success(action === 'approve' ? 'Published' : action === 'unpublish' ? 'Taken down' : 'Sent back')
    await load()
  }

  return (
    <div>
      <p className="text-sm text-gray-500 mb-8">Practitioner reviews of Bloomsline. Only reviews they consented to publish can go live.</p>

      {!ready ? (
        <div className="py-24 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-gray-300" /></div>
      ) : (
        <>
          <section className="mb-12">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-400 mb-4">
              In review {pending.length > 0 && <span className="ml-1 text-teal-600">({pending.length})</span>}
            </h2>
            {pending.length === 0 ? (
              <p className="text-sm text-gray-400 py-6">Nothing waiting. 🌿</p>
            ) : (
              <div className="space-y-3">
                {pending.map((r) => (
                  <ReviewCard key={r.id} review={r} author={authors[r.practitioner_id]} busy={busy === r.id} onAct={act} />
                ))}
              </div>
            )}
          </section>

          <section>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-400 mb-4">Published</h2>
            {live.length === 0 ? (
              <p className="text-sm text-gray-400 py-6">No reviews are live yet.</p>
            ) : (
              <div className="space-y-3">
                {live.map((r) => (
                  <ReviewCard key={r.id} review={r} author={authors[r.practitioner_id]} busy={busy === r.id} onAct={act} isLive />
                ))}
              </div>
            )}
          </section>

          {unpublished.length > 0 && (
            <section className="mt-12">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-400 mb-4">Unpublished</h2>
              <div className="space-y-3">
                {unpublished.map((r) => (
                  <ReviewCard key={r.id} review={r} author={authors[r.practitioner_id]} busy={busy === r.id} onAct={act} isUnpublished />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}

function Stars({ value }: { value: number }) {
  return (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={`w-4 h-4 ${n <= value ? 'text-amber-400 fill-amber-400' : 'text-gray-200'}`} />
      ))}
    </div>
  )
}

function ReviewCard({ review, author, busy, onAct, isLive, isUnpublished }: {
  review: Review; author?: Author; busy: boolean
  onAct: (id: string, action: string, note?: string) => void
  isLive?: boolean; isUnpublished?: boolean
}) {
  const [noteMode, setNoteMode] = useState(false)
  const [note, setNote] = useState('')

  return (
    <div className="rounded-2xl border border-gray-100 bg-white overflow-hidden">
      <div className="px-5 py-4">
        <div className="flex items-center gap-2 mb-2 flex-wrap">
          <span className="text-xs text-gray-400">{author?.name || 'Practitioner'}</span>
          <span className="text-xs text-gray-300">·</span>
          <span className="text-xs text-gray-400">{review.submitted_at ? new Date(review.submitted_at).toLocaleDateString('en-US', { day: 'numeric', month: 'short' }) : ''}</span>
          {review.consent_publish ? (
            <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">consented to publish</span>
          ) : (
            <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-500 border border-gray-200">no publish consent</span>
          )}
          {isUnpublished && <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-500 border border-gray-200">taken down</span>}
        </div>
        <Stars value={review.rating ?? 0} />
        <p className="text-[15px] text-gray-700 mt-2 whitespace-pre-wrap leading-relaxed">{review.content || '(empty)'}</p>
      </div>

      <div className="px-5 py-3 bg-gray-50/60 border-t border-gray-100">
        {isLive ? (
          <div className="flex items-center justify-end">
            <button onClick={() => onAct(review.id, 'unpublish')} disabled={busy} className="inline-flex items-center gap-1.5 text-xs text-gray-500 hover:text-red-600 px-2 py-1 disabled:opacity-50">
              <EyeOff className="w-3.5 h-3.5" /> Unpublish
            </button>
          </div>
        ) : isUnpublished ? (
          <div className="flex items-center justify-end">
            <button onClick={() => onAct(review.id, 'approve')} disabled={busy || !review.consent_publish} title={!review.consent_publish ? 'Practitioner has not consented to publishing' : undefined} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-medium bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-50">
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />} Publish again
            </button>
          </div>
        ) : noteMode ? (
          <div className="space-y-2">
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} autoFocus placeholder="What should they change?" className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-amber-400 resize-none" />
            <div className="flex items-center justify-end gap-2">
              <button onClick={() => setNoteMode(false)} className="px-3 py-1.5 text-sm text-gray-500 hover:text-gray-800">Cancel</button>
              <button disabled={busy} onClick={() => onAct(review.id, 'request_changes', note)} className="px-4 py-1.5 rounded-full text-sm font-medium bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-50">Send back</button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-end gap-2">
            <button onClick={() => setNoteMode(true)} disabled={busy} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-sm font-medium text-gray-700 border border-gray-200 hover:bg-white disabled:opacity-50">
              <MessageSquare className="w-3.5 h-3.5" /> Request changes
            </button>
            <button onClick={() => onAct(review.id, 'approve')} disabled={busy || !review.consent_publish} title={!review.consent_publish ? 'Practitioner has not consented to publishing' : undefined} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-medium bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-50">
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />} Approve &amp; publish
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
