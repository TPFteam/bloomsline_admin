'use client'

import { useEffect, useState } from 'react'
import { Send, Loader2, Mail, Check, X } from 'lucide-react'
import { toast } from 'sonner'

interface Invite {
  id: string
  email: string
  full_name: string | null
  status: string
  created_at: string
}

export default function InvitesPage() {
  const [invites, setInvites] = useState<Invite[]>([])
  const [loading, setLoading] = useState(true)
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [sending, setSending] = useState(false)

  useEffect(() => {
    fetchInvites()
  }, [])

  async function fetchInvites() {
    try {
      const res = await fetch('/api/admin/invites')
      if (res.ok) {
        const data = await res.json()
        setInvites(data.invites || [])
      }
    } catch {}
    setLoading(false)
  }

  async function sendInvite(e: React.FormEvent) {
    e.preventDefault()
    if (!email.trim()) return
    setSending(true)

    try {
      const res = await fetch('/api/admin/invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), name: name.trim() }),
      })

      if (res.ok) {
        toast.success(`Invite sent to ${email}`)
        setEmail('')
        setName('')
        fetchInvites()
      } else {
        const data = await res.json()
        toast.error(data.error || 'Failed to send invite')
      }
    } catch {
      toast.error('Failed to send invite')
    }
    setSending(false)
  }

  const statusColor = (status: string) => {
    switch (status) {
      case 'approved': return 'bg-emerald-50 text-emerald-700'
      case 'pending': return 'bg-amber-50 text-amber-700'
      case 'rejected': return 'bg-red-50 text-red-700'
      default: return 'bg-gray-50 text-gray-700'
    }
  }

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Invite Practitioners</h1>
        <p className="text-sm text-gray-500 mt-1">Send invitations to join Bloomsline Care</p>
      </div>

      {/* Send Invite Form */}
      <form onSubmit={sendInvite} className="bg-white rounded-xl border border-gray-200 p-6 mb-8 max-w-lg">
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="practitioner@example.com"
              required
              className="w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-gray-200"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Name (optional)</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Dr. Jane Smith"
              className="w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-gray-200"
            />
          </div>
          <button
            type="submit"
            disabled={sending || !email.trim()}
            className="flex items-center gap-2 px-5 py-2.5 bg-gray-900 text-white rounded-xl text-sm font-medium hover:bg-gray-800 disabled:opacity-50"
          >
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            Send Invite
          </button>
        </div>
      </form>

      {/* Invites List */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="px-5 py-3 border-b border-gray-100 bg-gray-50">
          <h2 className="text-sm font-medium text-gray-700">Sent Invites ({invites.length})</h2>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-6 h-6 text-gray-400 animate-spin" />
          </div>
        ) : invites.length === 0 ? (
          <div className="text-center py-12">
            <Mail className="w-10 h-10 text-gray-300 mx-auto mb-3" />
            <p className="text-sm text-gray-500">No invites sent yet</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {invites.map((invite) => (
              <div key={invite.id} className="flex items-center justify-between px-5 py-4">
                <div>
                  <p className="text-sm font-medium text-gray-900">{invite.full_name || invite.email}</p>
                  {invite.full_name && <p className="text-xs text-gray-500">{invite.email}</p>}
                </div>
                <div className="flex items-center gap-3">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColor(invite.status)}`}>
                    {invite.status}
                  </span>
                  <span className="text-xs text-gray-400">
                    {new Date(invite.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
