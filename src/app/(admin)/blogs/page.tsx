'use client'

import { useEffect, useState, useRef } from 'react'
import DOMPurify from 'isomorphic-dompurify'
import { Loader2, Check, MessageSquare, Eye, EyeOff, ChevronDown, ChevronUp, ExternalLink, Pencil, ImagePlus, X, Languages } from 'lucide-react'
import { toast } from 'sonner'
import { RichBlogEditor } from '@/components/blog/RichBlogEditor'

type Snapshot = { title: string } | null
interface BlogPost {
  id: string
  practitioner_id: string
  title: string
  slug: string | null
  excerpt: string
  content: string
  cover_image_url: string | null
  language: string | null
  translations: Record<string, Draft> | null
  status: string
  published_snapshot: Snapshot
  submitted_at: string | null
}
type Author = { name: string; avatar_url: string | null }
type Practitioner = { id: string; name: string }
type Draft = { title: string; excerpt: string; content: string }

const LANG_LABELS: Record<string, string> = { en: 'English', fr: 'Français', es: 'Español' }
const langLabel = (code?: string | null) => (code && LANG_LABELS[code]) || (code ? code.toUpperCase() : 'Unknown')
const emptyDraft = (): Draft => ({ title: '', excerpt: '', content: '' })

const SAFE = {
  ALLOWED_TAGS: ['h1', 'h2', 'h3', 'h4', 'p', 'br', 'hr', 'strong', 'b', 'em', 'i', 'u', 'del', 'blockquote', 'ul', 'ol', 'li', 'a', 'img', 'code', 'pre', 'div', 'span'],
  ALLOWED_ATTR: ['href', 'src', 'alt', 'title', 'target', 'rel'],
}

const CARE_URL = 'https://bloomsline.com'

export default function AdminBlogsPage() {
  const [pending, setPending] = useState<BlogPost[]>([])
  const [live, setLive] = useState<BlogPost[]>([])
  const [unpublished, setUnpublished] = useState<BlogPost[]>([])
  const [authors, setAuthors] = useState<Record<string, Author>>({})
  const [practitioners, setPractitioners] = useState<Practitioner[]>([])
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)

  async function load() {
    const res = await fetch('/api/admin/blogs')
    if (!res.ok) { setReady(true); return }
    const d = await res.json()
    setPending(d.pending || []); setLive(d.live || []); setUnpublished(d.unpublished || []); setAuthors(d.authors || {}); setPractitioners(d.practitioners || [])
    setReady(true)
  }
  useEffect(() => { load() }, [])

  async function act(postId: string, action: string, note?: string) {
    setBusy(postId)
    const res = await fetch('/api/admin/blogs', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, postId, note }),
    })
    setBusy(null)
    if (!res.ok) { toast.error('Action failed'); return }
    toast.success(action === 'approve' ? 'Published' : action === 'unpublish' ? 'Taken down' : 'Sent back')
    await load()
  }

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-bold text-gray-900 mb-1">Blog approvals</h1>
      <p className="text-sm text-gray-500 mb-8">Review practitioner posts before they go live on bloomsline.com.</p>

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
                {pending.map((p) => (
                  <ReviewCard key={p.id} post={p} author={authors[p.practitioner_id]} practitioners={practitioners} busy={busy === p.id} onAct={act} reload={load} />
                ))}
              </div>
            )}
          </section>

          <section>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-400 mb-4">Live on bloomsline.com</h2>
            {live.length === 0 ? (
              <p className="text-sm text-gray-400 py-6">No posts are live yet.</p>
            ) : (
              <div className="space-y-2">
                {live.map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-4 rounded-2xl border border-gray-100 bg-white px-5 py-3.5">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-gray-900 truncate">{p.published_snapshot?.title || p.title}</p>
                      <p className="text-xs text-gray-400">{authors[p.practitioner_id]?.name}{p.status === 'pending' && <span className="ml-2 text-amber-600">· edit in review</span>}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {p.slug && <a href={`${CARE_URL}/blog/${p.slug}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-teal-700 px-2 py-1"><ExternalLink className="w-3.5 h-3.5" /> View</a>}
                      <button onClick={() => act(p.id, 'unpublish')} disabled={busy === p.id} className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-red-600 px-2 py-1 disabled:opacity-50"><EyeOff className="w-3.5 h-3.5" /> Unpublish</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {unpublished.length > 0 && (
            <section className="mt-12">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-400 mb-4">Unpublished</h2>
              <div className="space-y-3">
                {unpublished.map((p) => (
                  <ReviewCard key={p.id} post={p} author={authors[p.practitioner_id]} practitioners={practitioners} busy={busy === p.id} onAct={act} reload={load} />
                ))}
              </div>
            </section>
          )}
        </>
      )}

      <style>{`
        .blog-content { color:#3f3f46; font-size:1rem; line-height:1.7; }
        .blog-content h1,.blog-content h2,.blog-content h3 { font-weight:600; color:#18181b; margin:1.3em 0 .4em; line-height:1.3; }
        .blog-content h2 { font-size:1.3rem; } .blog-content h3 { font-size:1.1rem; }
        .blog-content p { margin:0 0 1em; }
        .blog-content a { color:#0d9488; text-decoration:underline; }
        .blog-content ul,.blog-content ol { margin:0 0 1em 1.3em; } .blog-content ul{list-style:disc;} .blog-content ol{list-style:decimal;}
        .blog-content li { margin:.3em 0; } .blog-content li > p { margin:0; }
        .blog-content blockquote { border-left:3px solid #5eead4; padding-left:1em; color:#52525b; font-style:italic; margin:1.1em 0; }
        .blog-content img { border-radius:12px; margin:1.2em 0; max-width:100%; height:auto; }
      `}</style>
    </div>
  )
}

async function uploadAdminImage(file: File): Promise<string | null> {
  const fd = new FormData()
  fd.append('file', file)
  const res = await fetch('/api/admin/blogs/upload', { method: 'POST', body: fd })
  if (!res.ok) { toast.error('Image upload failed'); return null }
  return (await res.json()).url as string
}

function ReviewCard({ post, author, practitioners, busy, onAct, reload }: {
  post: BlogPost; author?: Author; practitioners: Practitioner[]; busy: boolean
  onAct: (id: string, action: string, note?: string) => void
  reload: () => Promise<void>
}) {
  const [open, setOpen] = useState(false)
  const [noteMode, setNoteMode] = useState(false)
  const [note, setNote] = useState('')

  // Edit-on-their-behalf state
  const [editing, setEditing] = useState(false)
  const [eCover, setECover] = useState<string | null>(post.cover_image_url)
  const [ePractitioner, setEPractitioner] = useState(post.practitioner_id)
  const [savingEdit, setSavingEdit] = useState(false)
  const [coverBusy, setCoverBusy] = useState(false)
  const coverRef = useRef<HTMLInputElement>(null)

  // Per-language drafts. Original language lives in the post's own columns;
  // the other supported language is a translation the admin fills in.
  const originalLang = post.language || 'en'
  const tabLangs = Array.from(new Set([originalLang, 'en', 'fr']))
  const [activeLang, setActiveLang] = useState(originalLang)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [translating, setTranslating] = useState(false)
  const [confirmLang, setConfirmLang] = useState<string | null>(null) // target of a pending translate confirmation
  const [editorNonce, setEditorNonce] = useState(0) // bump to force the editor to reload content after a translation
  const cur = drafts[activeLang] || emptyDraft()
  const setCur = (patch: Partial<Draft>) =>
    setDrafts((d) => ({ ...d, [activeLang]: { ...(d[activeLang] || emptyDraft()), ...patch } }))

  const isEdit = post.published_snapshot != null
  const isUnpublished = post.status === 'unpublished'
  const html = DOMPurify.sanitize(post.content || '', SAFE)

  const startEdit = () => {
    const seed: Record<string, Draft> = { [originalLang]: { title: post.title, excerpt: post.excerpt, content: post.content } }
    for (const l of tabLangs) {
      if (l === originalLang) continue
      const tv = post.translations?.[l]
      seed[l] = tv ? { title: tv.title || '', excerpt: tv.excerpt || '', content: tv.content || '' } : emptyDraft()
    }
    setDrafts(seed); setActiveLang(originalLang)
    setECover(post.cover_image_url); setEPractitioner(post.practitioner_id)
    setEditing(true); setOpen(true)
  }

  const hasContent = (l: string) => {
    const d = drafts[l]
    return l === originalLang || !!(d && (d.title.trim() || d.content.trim()))
  }

  // Open a language. An already-filled language just opens; an empty
  // translation prompts to auto-translate the original into it.
  const switchLang = (l: string) => {
    setActiveLang(l)
    if (l !== originalLang && !hasContent(l)) setConfirmLang(l)
  }

  // Translate the original into `target` via DeepL, then drop it into that draft.
  const doTranslate = async (target: string) => {
    setConfirmLang(null)
    const orig = drafts[originalLang] || emptyDraft()
    setTranslating(true)
    const res = await fetch('/api/admin/blogs/translate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source: originalLang, target, title: orig.title, excerpt: orig.excerpt, content: orig.content }),
    })
    setTranslating(false)
    if (!res.ok) {
      const e = await res.json().catch(() => ({}))
      toast.error(e?.error === 'DeepL is not configured (missing DEEPL_API_KEY).' ? 'Translation not configured yet' : 'Translation failed')
      return
    }
    const d = await res.json() as Draft
    setActiveLang(target)
    setDrafts((prev) => ({ ...prev, [target]: { title: d.title || '', excerpt: d.excerpt || '', content: d.content || '' } }))
    setEditorNonce((n) => n + 1) // remount the editor so it shows the translated body
    toast.success('Translated')
  }

  const saveEdit = async () => {
    setSavingEdit(true)
    const orig = drafts[originalLang] || emptyDraft()
    const translations: Record<string, Draft> = {}
    for (const l of tabLangs) {
      if (l === originalLang) continue
      const d = drafts[l]
      if (d && (d.title.trim() || d.content.trim())) translations[l] = d
    }
    const res = await fetch('/api/admin/blogs', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'save', postId: post.id, fields: { title: orig.title, excerpt: orig.excerpt, content: orig.content, cover_image_url: eCover, practitioner_id: ePractitioner, translations } }),
    })
    setSavingEdit(false)
    if (!res.ok) { toast.error('Save failed'); return }
    toast.success('Saved')
    setEditing(false)
    await reload()
  }

  const onCover = async (file: File) => {
    setCoverBusy(true)
    const url = await uploadAdminImage(file)
    setCoverBusy(false)
    if (url) setECover(url)
  }

  return (
    <div className="rounded-2xl border border-gray-100 bg-white overflow-hidden">
      {editing ? (
        <div className="p-5">
          {/* Cover */}
          {eCover ? (
            <div className="relative mb-4 group">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={eCover} alt="" className="w-full h-44 object-cover rounded-xl" />
              <button onClick={() => setECover(null)} className="absolute top-2 right-2 p-1.5 rounded-full bg-black/55 text-white"><X className="w-3.5 h-3.5" /></button>
            </div>
          ) : (
            <button onClick={() => coverRef.current?.click()} disabled={coverBusy} className="mb-4 inline-flex items-center gap-1.5 text-sm text-gray-400 hover:text-teal-700">
              {coverBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImagePlus className="w-4 h-4" />} Add cover image
            </button>
          )}
          <input ref={coverRef} type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && onCover(e.target.files[0])} />

          {/* Author — show who it's under, and let an admin reassign it. */}
          <label className="block text-xs font-medium uppercase tracking-wide text-gray-400 mb-1.5">Practitioner</label>
          <select value={ePractitioner} onChange={(e) => setEPractitioner(e.target.value)}
            className="w-full mb-4 rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-teal-400 bg-white">
            {!practitioners.some((pr) => pr.id === ePractitioner) && (
              <option value={ePractitioner}>{author?.name || 'Current practitioner'}</option>
            )}
            {practitioners.map((pr) => (
              <option key={pr.id} value={pr.id}>{pr.name}</option>
            ))}
          </select>

          {/* Language variants. Opening an empty translation offers to
              auto-translate the original into it (DeepL). */}
          <div className="flex items-center gap-1.5 mb-4 flex-wrap">
            <span className="text-xs font-medium uppercase tracking-wide text-gray-400 mr-1">Language</span>
            {tabLangs.map((l) => (
              <button key={l} type="button" onClick={() => switchLang(l)}
                className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${activeLang === l ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'}`}>
                {langLabel(l)}{l === originalLang ? ' · original' : hasContent(l) ? '' : ' · translate'}
              </button>
            ))}
            {translating && <span className="inline-flex items-center gap-1.5 text-xs text-teal-700"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Translating…</span>}
            {!translating && activeLang !== originalLang && hasContent(activeLang) && (
              <button type="button" onClick={() => setConfirmLang(activeLang)}
                className="inline-flex items-center gap-1 text-xs text-gray-400 hover:text-teal-700">
                <Languages className="w-3.5 h-3.5" /> Re-translate from {langLabel(originalLang)}
              </button>
            )}
          </div>

          <textarea value={cur.title} onChange={(e) => setCur({ title: e.target.value })} rows={1} placeholder="Title"
            className="w-full resize-none border-0 outline-none bg-transparent text-2xl font-semibold text-gray-900 placeholder:text-gray-300 leading-tight tracking-tight mb-4" />

          <RichBlogEditor key={`${activeLang}:${editorNonce}`} value={cur.content} onChange={(c) => setCur({ content: c })} uploadImage={uploadAdminImage} placeholder="Edit the post…" />

          <label className="block text-xs font-medium uppercase tracking-wide text-gray-400 mt-5 mb-1.5">Summary</label>
          <textarea value={cur.excerpt} onChange={(e) => setCur({ excerpt: e.target.value })} rows={2}
            className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-teal-400 resize-none" />

          <div className="flex items-center justify-end gap-2 mt-4">
            <button onClick={() => setEditing(false)} className="px-3.5 py-1.5 text-sm text-gray-500 hover:text-gray-800">Cancel</button>
            <button onClick={saveEdit} disabled={savingEdit} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-medium bg-gray-900 text-white hover:bg-gray-800 disabled:opacity-50">
              {savingEdit ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />} Save edits
            </button>
          </div>
          <p className="text-[11px] text-gray-400 mt-2 text-right">Saved under {practitioners.find((pr) => pr.id === ePractitioner)?.name || author?.name || 'the practitioner'}&apos;s name. Approve to publish.</p>

          {/* Confirm before calling the (paid) translation API. */}
          {confirmLang && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setConfirmLang(null)}>
              <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center gap-2 mb-2">
                  <Languages className="w-4 h-4 text-teal-700" />
                  <h3 className="text-sm font-semibold text-gray-900">Translate this post?</h3>
                </div>
                <p className="text-sm text-gray-500 leading-relaxed">
                  This will translate the title, summary, and body from{' '}
                  <span className="font-medium text-gray-700">{langLabel(originalLang)}</span> into{' '}
                  <span className="font-medium text-gray-700">{langLabel(confirmLang)}</span>
                  {hasContent(confirmLang) ? ', replacing the current version' : ''}. Formatting is kept, and you can edit it after.
                </p>
                <div className="flex items-center justify-end gap-2 mt-4">
                  <button onClick={() => setConfirmLang(null)} className="px-3.5 py-1.5 text-sm text-gray-500 hover:text-gray-800">Cancel</button>
                  <button onClick={() => doTranslate(confirmLang)} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-medium bg-teal-600 text-white hover:bg-teal-700">
                    <Languages className="w-3.5 h-3.5" /> Translate
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="px-5 py-4">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <span className="text-xs text-gray-400">{author?.name || 'Practitioner'}</span>
                  <span className="text-xs text-gray-300">·</span>
                  <span className="text-xs text-gray-400">{post.submitted_at ? new Date(post.submitted_at).toLocaleDateString('en-US', { day: 'numeric', month: 'short' }) : ''}</span>
                  <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-500 border border-gray-200">{langLabel(post.language)}</span>
                  {isEdit && <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">edit to a live post</span>}
                  {isUnpublished && <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-500 border border-gray-200">taken down</span>}
                </div>
                <h3 className="text-lg font-semibold text-gray-900">{post.title || 'Untitled'}</h3>
                {post.excerpt && <p className="text-sm text-gray-500 mt-1">{post.excerpt}</p>}
              </div>
              {post.cover_image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={post.cover_image_url} alt="" className="w-20 h-20 object-cover rounded-xl shrink-0" />
              )}
            </div>
            <div className="mt-3 flex items-center gap-4">
              <button onClick={() => setOpen((v) => !v)} className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800">
                {open ? <><ChevronUp className="w-3.5 h-3.5" /> Hide</> : <><ChevronDown className="w-3.5 h-3.5" /> Read full post</>}
              </button>
              <button onClick={startEdit} className="inline-flex items-center gap-1 text-xs font-medium text-gray-500 hover:text-gray-800">
                <Pencil className="w-3.5 h-3.5" /> Edit
              </button>
            </div>
          </div>

          {open && (
            <div className="px-5 pb-5 border-t border-gray-50 pt-4">
              {post.cover_image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={post.cover_image_url} alt="" className="w-full h-52 object-cover rounded-xl mb-5" />
              )}
              <div className="blog-content" dangerouslySetInnerHTML={{ __html: html }} />
            </div>
          )}

          <div className="px-5 py-3 bg-gray-50/60 border-t border-gray-100">
            {isUnpublished ? (
              <div className="flex items-center justify-end">
                <button onClick={() => onAct(post.id, 'approve')} disabled={busy} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-medium bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-50">
                  {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />} Publish again
                </button>
              </div>
            ) : noteMode ? (
              <div className="space-y-2">
                <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} autoFocus placeholder="What should they change?" className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-amber-400 resize-none" />
                <div className="flex items-center justify-end gap-2">
                  <button onClick={() => setNoteMode(false)} className="px-3 py-1.5 text-sm text-gray-500 hover:text-gray-800">Cancel</button>
                  <button disabled={busy} onClick={() => onAct(post.id, 'request_changes', note)} className="px-4 py-1.5 rounded-full text-sm font-medium bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-50">Send back</button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-end gap-2">
                <button onClick={() => setNoteMode(true)} disabled={busy} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-sm font-medium text-gray-700 border border-gray-200 hover:bg-white disabled:opacity-50">
                  <MessageSquare className="w-3.5 h-3.5" /> Request changes
                </button>
                <button onClick={() => onAct(post.id, 'approve')} disabled={busy} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-medium bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-50">
                  {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />} {isEdit ? 'Approve update' : 'Approve & publish'}
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
