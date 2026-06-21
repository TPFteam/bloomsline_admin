'use client'

import Link from 'next/link'
import { FileText, Presentation, Smartphone, ChevronRight } from 'lucide-react'

const items = [
  { href: '/internal/appea', icon: Presentation, title: 'Appea pitch', desc: 'Eight-slide investor presentation.' },
  { href: '/internal/notification-flows', icon: FileText, title: 'Notification flows', desc: 'Internal design doc for notifications.' },
  { href: '/internal/moments', icon: Smartphone, title: 'Moments (product design)', desc: 'Product design reference for the Moments feature.' },
]

export default function InternalIndex() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="text-2xl font-semibold text-neutral-900 mb-1">Internal</h1>
      <p className="text-sm text-neutral-500 mb-8">Working docs and presentations, kept out of the main app.</p>
      <div className="space-y-3">
        {items.map((it) => (
          <Link
            key={it.href}
            href={it.href}
            className="group flex items-center gap-4 rounded-xl border border-neutral-200 bg-white px-5 py-4 hover:border-neutral-400 transition-colors"
          >
            <div className="w-10 h-10 rounded-lg bg-neutral-100 flex items-center justify-center">
              <it.icon className="w-5 h-5 text-neutral-600" />
            </div>
            <div className="flex-1">
              <div className="text-sm font-semibold text-neutral-900">{it.title}</div>
              <div className="text-xs text-neutral-500">{it.desc}</div>
            </div>
            <ChevronRight className="w-4 h-4 text-neutral-300 group-hover:text-neutral-600" />
          </Link>
        ))}
      </div>
    </div>
  )
}
