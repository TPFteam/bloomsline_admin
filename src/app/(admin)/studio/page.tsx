'use client'

import { useEffect, useState } from 'react'
import { BlogApprovals } from '@/components/studio/BlogApprovals'
import { VideoApprovals } from '@/components/studio/VideoApprovals'
import { ReviewApprovals } from '@/components/studio/ReviewApprovals'

type Tab = 'blogs' | 'videos' | 'reviews'

export default function StudioPage() {
  const [tab, setTab] = useState<Tab>('blogs')

  // Deep-link support: /studio?tab=videos etc.
  useEffect(() => {
    const initial = new URLSearchParams(window.location.search).get('tab')
    if (initial === 'videos' || initial === 'reviews') setTab(initial)
  }, [])

  const switchTab = (next: Tab) => {
    setTab(next)
    const url = new URL(window.location.href)
    if (next === 'blogs') url.searchParams.delete('tab')
    else url.searchParams.set('tab', next)
    window.history.replaceState(null, '', url.toString())
  }

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-bold text-gray-900 mb-1">Studio</h1>
      <p className="text-sm text-gray-500 mb-6">Approve practitioner content before it goes live on bloomsline.com.</p>

      <div className="flex items-center gap-1 mb-8 bg-gray-100 p-1 rounded-full w-fit">
        {([
          { id: 'blogs' as Tab, label: 'Blogs' },
          { id: 'videos' as Tab, label: 'Videos' },
          { id: 'reviews' as Tab, label: 'Reviews' },
        ]).map((tb) => (
          <button
            key={tb.id}
            onClick={() => switchTab(tb.id)}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-all ${
              tab === tb.id ? 'bg-white shadow-sm text-teal-700' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            {tb.label}
          </button>
        ))}
      </div>

      {tab === 'blogs' && <BlogApprovals />}
      {tab === 'videos' && <VideoApprovals />}
      {tab === 'reviews' && <ReviewApprovals />}
    </div>
  )
}
