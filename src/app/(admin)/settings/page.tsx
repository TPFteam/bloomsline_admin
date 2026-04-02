'use client'

import { useEffect, useState } from 'react'
import { Users, Plus, Loader2, Shield, Eye, Headphones, Crown, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'

interface AdminUser {
  id: string
  user_id: string | null
  email: string
  role: string
  name: string | null
  is_active: boolean
  created_at: string
}

const roles = [
  { value: 'super_admin', label: 'Super Admin', icon: Crown, color: 'text-amber-600 bg-amber-50', description: 'Full access to everything' },
  { value: 'admin', label: 'Admin', icon: Shield, color: 'text-blue-600 bg-blue-50', description: 'Manage practitioners and resources' },
  { value: 'support', label: 'Support', icon: Headphones, color: 'text-purple-600 bg-purple-50', description: 'View and assist practitioners' },
  { value: 'viewer', label: 'Viewer', icon: Eye, color: 'text-gray-600 bg-gray-50', description: 'Read-only access' },
]

export default function SettingsPage() {
  const [users, setUsers] = useState<AdminUser[]>([])
  const [loading, setLoading] = useState(true)
  const [showAdd, setShowAdd] = useState(false)
  const [newEmail, setNewEmail] = useState('')
  const [newName, setNewName] = useState('')
  const [newRole, setNewRole] = useState('viewer')
  const [adding, setAdding] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)

  useEffect(() => {
    fetchUsers()
  }, [])

  async function fetchUsers() {
    try {
      const res = await fetch('/api/admin/users')
      if (res.ok) {
        const data = await res.json()
        setUsers(data.users || [])
      }
    } catch {}
    setLoading(false)
  }

  async function addUser(e: React.FormEvent) {
    e.preventDefault()
    if (!newEmail.trim()) return
    setAdding(true)

    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: newEmail.trim(), name: newName.trim(), role: newRole }),
      })

      if (res.ok) {
        toast.success(`Added ${newEmail}`)
        setNewEmail('')
        setNewName('')
        setNewRole('viewer')
        setShowAdd(false)
        fetchUsers()
      } else {
        const data = await res.json()
        toast.error(data.error || 'Failed to add')
      }
    } catch {
      toast.error('Failed to add user')
    }
    setAdding(false)
  }

  async function updateRole(id: string, role: string) {
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, role }),
      })
      if (res.ok) {
        setUsers(prev => prev.map(u => u.id === id ? { ...u, role } : u))
        toast.success('Role updated')
      }
    } catch {
      toast.error('Failed to update')
    }
  }

  async function toggleActive(id: string, is_active: boolean) {
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, is_active }),
      })
      if (res.ok) {
        setUsers(prev => prev.map(u => u.id === id ? { ...u, is_active } : u))
        toast.success(is_active ? 'User activated' : 'User deactivated')
      }
    } catch {
      toast.error('Failed to update')
    }
  }

  async function deleteUser(id: string) {
    try {
      const res = await fetch(`/api/admin/users?id=${id}`, { method: 'DELETE' })
      if (res.ok) {
        setUsers(prev => prev.filter(u => u.id !== id))
        toast.success('User removed')
      }
    } catch {
      toast.error('Failed to remove')
    }
    setDeleteConfirm(null)
  }

  const getRoleInfo = (role: string) => roles.find(r => r.value === role) || roles[3]

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Admin Users</h1>
          <p className="text-sm text-gray-500 mt-1">Manage who has access to the admin portal</p>
        </div>
        <button
          onClick={() => setShowAdd(true)}
          className="flex items-center gap-2 px-4 py-2.5 bg-gray-900 text-white rounded-xl text-sm font-medium hover:bg-gray-800"
        >
          <Plus className="w-4 h-4" />
          Add User
        </button>
      </div>

      {/* Role Legend */}
      <div className="grid grid-cols-4 gap-3 mb-8">
        {roles.map((role) => (
          <div key={role.value} className="bg-white rounded-xl border border-gray-200 p-4">
            <div className={`w-8 h-8 rounded-lg flex items-center justify-center mb-2 ${role.color}`}>
              <role.icon className="w-4 h-4" />
            </div>
            <p className="text-sm font-medium text-gray-900">{role.label}</p>
            <p className="text-xs text-gray-500 mt-0.5">{role.description}</p>
          </div>
        ))}
      </div>

      {/* Users List */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-8 h-8 text-gray-400 animate-spin" />
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="grid grid-cols-[1fr_200px_150px_120px_80px] gap-4 px-5 py-3 border-b border-gray-100 bg-gray-50 text-xs font-medium text-gray-500 uppercase tracking-wider">
            <div>User</div>
            <div>Role</div>
            <div>Status</div>
            <div>Added</div>
            <div></div>
          </div>

          <div className="divide-y divide-gray-100">
            {users.map((user) => {
              const roleInfo = getRoleInfo(user.role)
              return (
                <div key={user.id} className="grid grid-cols-[1fr_200px_150px_120px_80px] gap-4 px-5 py-4 items-center">
                  <div>
                    <p className="text-sm font-medium text-gray-900">{user.name || user.email}</p>
                    {user.name && <p className="text-xs text-gray-500">{user.email}</p>}
                    {!user.user_id && <span className="text-xs text-amber-600">Not signed in yet</span>}
                  </div>
                  <div>
                    <select
                      value={user.role}
                      onChange={(e) => updateRole(user.id, e.target.value)}
                      className={`text-xs font-medium px-3 py-1.5 rounded-lg border-0 cursor-pointer ${roleInfo.color}`}
                    >
                      {roles.map(r => (
                        <option key={r.value} value={r.value}>{r.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <button
                      onClick={() => toggleActive(user.id, !user.is_active)}
                      className={`text-xs font-medium px-3 py-1.5 rounded-full ${
                        user.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {user.is_active ? 'Active' : 'Disabled'}
                    </button>
                  </div>
                  <div>
                    <span className="text-xs text-gray-400">
                      {new Date(user.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                    </span>
                  </div>
                  <div>
                    <button
                      onClick={() => setDeleteConfirm(user.id)}
                      className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Add User Modal */}
      {showAdd && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-gray-900">Add Admin User</h3>
              <button onClick={() => setShowAdd(false)}>
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>
            <form onSubmit={addUser} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="user@example.com"
                  required
                  className="w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-gray-200"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Name</label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Jane Smith"
                  className="w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-gray-200"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Role</label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  className="w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-gray-200"
                >
                  {roles.map(r => (
                    <option key={r.value} value={r.value}>{r.label} — {r.description}</option>
                  ))}
                </select>
              </div>
              <p className="text-xs text-gray-500">
                The user will need to sign in at the admin portal with this email. They must use Google Sign-In with this exact email address.
              </p>
              <div className="flex gap-3 justify-end">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="px-4 py-2.5 text-sm text-gray-600 hover:bg-gray-50 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adding}
                  className="flex items-center gap-2 px-5 py-2.5 bg-gray-900 text-white rounded-xl text-sm font-medium hover:bg-gray-800 disabled:opacity-50"
                >
                  {adding && <Loader2 className="w-4 h-4 animate-spin" />}
                  Add User
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {deleteConfirm && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 max-w-sm w-full shadow-xl">
            <h3 className="text-lg font-bold text-gray-900 mb-2">Remove User?</h3>
            <p className="text-sm text-gray-500 mb-6">This will revoke their admin access immediately.</p>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setDeleteConfirm(null)}
                className="px-4 py-2.5 text-sm text-gray-600 hover:bg-gray-50 rounded-xl"
              >
                Cancel
              </button>
              <button
                onClick={() => deleteUser(deleteConfirm)}
                className="px-5 py-2.5 bg-red-600 text-white rounded-xl text-sm font-medium hover:bg-red-700"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
