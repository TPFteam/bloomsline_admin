'use client'

import { useState, useEffect } from 'react'
import { Smartphone, Heart, BookOpen, Stethoscope, Loader2, Share2, MessageCircle, HandHeart } from 'lucide-react'
import { toast } from 'sonner'

type Practitioner = {
  id: string
  full_name: string
  email: string
  is_linked: boolean
}

type MobileFeatures = {
  moments: boolean
  stories: boolean
  my_care: boolean
  affirmations: boolean
  stories_shareable: boolean
  talk_to_bloom: boolean
}

const DEFAULT_FEATURES: MobileFeatures = { moments: true, stories: true, my_care: true, affirmations: true, stories_shareable: true, talk_to_bloom: false }

const FEATURE_CONFIG = [
  {
    key: 'moments' as const,
    label: 'Moments',
    description: 'Emotional check-ins, mood tracking, and daily capture',
    icon: Heart,
    color: 'text-rose-500',
    bg: 'bg-rose-50',
  },
  {
    key: 'my_care' as const,
    label: 'My Care',
    description: 'Sessions, resources, practitioner info, and booking',
    icon: Stethoscope,
    color: 'text-emerald-500',
    bg: 'bg-emerald-50',
  },
  {
    key: 'affirmations' as const,
    label: 'A Few Words',
    description: 'Gentle, personalized words in the For You tab',
    icon: HandHeart,
    color: 'text-pink-500',
    bg: 'bg-pink-50',
  },
  {
    key: 'stories' as const,
    label: 'Stories',
    description: 'Daily recap, Your Day stories, and seeds metric',
    icon: BookOpen,
    color: 'text-blue-500',
    bg: 'bg-blue-50',
  },
  {
    key: 'talk_to_bloom' as const,
    label: 'Talk to Bloom',
    description: 'AI reflection companion in the Moments tab',
    icon: MessageCircle,
    color: 'text-gray-900',
    bg: 'bg-gray-100',
    dependsOn: 'moments' as const,
  },
  {
    key: 'stories_shareable' as const,
    label: 'Stories Sharing',
    description: 'Allow patients to publish, share links, and use secret codes for stories',
    icon: Share2,
    color: 'text-violet-500',
    bg: 'bg-violet-50',
    dependsOn: 'stories' as const,
  },
]

export default function MobileConfigPage() {
  const [practitioners, setPractitioners] = useState<Practitioner[]>([])
  const [practitionersLoading, setPractitionersLoading] = useState(true)
  const [selectedPractitionerId, setSelectedPractitionerId] = useState('')

  const [features, setFeatures] = useState<MobileFeatures>(DEFAULT_FEATURES)
  const [featuresLoading, setFeaturesLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [hasChanges, setHasChanges] = useState(false)
  const [originalFeatures, setOriginalFeatures] = useState<MobileFeatures>(DEFAULT_FEATURES)

  // Fetch practitioners on mount
  useEffect(() => {
    fetch('/api/admin/practitioners/accounts')
      .then(res => res.json())
      .then(data => {
        setPractitioners(data.practitioners || [])
        setPractitionersLoading(false)
      })
      .catch(() => {
        toast.error('Failed to load practitioners')
        setPractitionersLoading(false)
      })
  }, [])

  // Fetch features when practitioner changes
  useEffect(() => {
    if (!selectedPractitionerId) {
      setFeatures(DEFAULT_FEATURES)
      setOriginalFeatures(DEFAULT_FEATURES)
      setHasChanges(false)
      return
    }

    setFeaturesLoading(true)
    fetch(`/api/admin/mobile-config?practitioner_id=${selectedPractitionerId}`)
      .then(res => res.json())
      .then(data => {
        const f = data.mobile_features || DEFAULT_FEATURES
        setFeatures(f)
        setOriginalFeatures(f)
        setHasChanges(false)
        setFeaturesLoading(false)
      })
      .catch(() => {
        setFeatures(DEFAULT_FEATURES)
        setOriginalFeatures(DEFAULT_FEATURES)
        setFeaturesLoading(false)
      })
  }, [selectedPractitionerId])

  const toggleFeature = (key: keyof MobileFeatures) => {
    setFeatures(prev => {
      const updated = { ...prev, [key]: !prev[key] }
      setHasChanges(JSON.stringify(updated) !== JSON.stringify(originalFeatures))
      return updated
    })
  }

  const handleSave = async () => {
    if (!selectedPractitionerId) return
    setSaving(true)
    try {
      const res = await fetch('/api/admin/mobile-config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ practitioner_id: selectedPractitionerId, mobile_features: features }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setOriginalFeatures(features)
      setHasChanges(false)
      toast.success('Mobile features updated')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save')
    } finally {
      setSaving(false)
    }
  }

  const enabledCount = Object.values(features).filter(Boolean).length
  const selectedPractitioner = practitioners.find(p => p.id === selectedPractitionerId)

  return (
    <div className="p-8 max-w-3xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Mobile Config</h1>
        <p className="text-sm text-gray-500 mt-1">Configure which features are visible in the mobile app per practitioner</p>
      </div>

      {/* Step 1: Select Practitioner */}
      <div className="bg-white rounded-xl border border-gray-200 p-6 mb-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-8 h-8 rounded-full bg-gray-900 text-white flex items-center justify-center text-sm font-medium">1</div>
          <h2 className="text-lg font-semibold text-gray-900">Select Practitioner</h2>
        </div>
        {practitionersLoading ? (
          <div className="text-sm text-gray-400">Loading practitioners...</div>
        ) : practitioners.length === 0 ? (
          <div className="text-sm text-gray-500">No practitioner accounts found</div>
        ) : (
          <select
            value={selectedPractitionerId}
            onChange={(e) => setSelectedPractitionerId(e.target.value)}
            className="w-full max-w-md px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900/10"
          >
            <option value="">Choose a practitioner...</option>
            {practitioners.map(p => (
              <option key={p.id} value={p.id}>{p.full_name} — {p.email}</option>
            ))}
          </select>
        )}
      </div>

      {/* Step 2: Feature Toggles */}
      {selectedPractitionerId && (
        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-gray-900 text-white flex items-center justify-center text-sm font-medium">2</div>
              <div>
                <h2 className="text-lg font-semibold text-gray-900">Mobile Features</h2>
                <p className="text-xs text-gray-400 mt-0.5">
                  For <span className="font-medium text-gray-600">{selectedPractitioner?.full_name}</span>
                </p>
              </div>
            </div>
            {featuresLoading && <Loader2 className="w-4 h-4 text-gray-400 animate-spin" />}
          </div>

          {featuresLoading ? (
            <div className="text-sm text-gray-400 text-center py-8">Loading configuration...</div>
          ) : (
            <>
              <div className="space-y-4">
                {FEATURE_CONFIG.map(({ key, label, description, icon: Icon, color, bg, dependsOn }) => {
                  // Hide if parent feature is disabled
                  if (dependsOn && !features[dependsOn]) return null
                  return (
                  <div
                    key={key}
                    className={`flex items-center gap-4 p-4 rounded-xl border transition-colors ${
                      features[key] ? 'border-gray-200 bg-white' : 'border-gray-100 bg-gray-50'
                    } ${dependsOn ? 'ml-6' : ''}`}
                  >
                    <div className={`w-10 h-10 rounded-xl ${bg} flex items-center justify-center flex-shrink-0`}>
                      <Icon className={`w-5 h-5 ${color}`} />
                    </div>
                    <div className="flex-1">
                      <h3 className={`text-sm font-medium ${features[key] ? 'text-gray-900' : 'text-gray-400'}`}>{label}</h3>
                      <p className={`text-xs mt-0.5 ${features[key] ? 'text-gray-500' : 'text-gray-400'}`}>{description}</p>
                    </div>
                    <button
                      onClick={() => toggleFeature(key)}
                      className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 ${
                        features[key] ? 'bg-gray-900' : 'bg-gray-200'
                      }`}
                    >
                      <span className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${
                        features[key] ? 'translate-x-[22px]' : 'translate-x-0.5'
                      }`} />
                    </button>
                  </div>
                  )
                })}
              </div>

              {enabledCount === 0 && (
                <div className="mt-4 p-3 bg-amber-50 rounded-lg text-xs text-amber-700">
                  All features are disabled. Patients of this practitioner won&apos;t see any tabs in the mobile app.
                </div>
              )}

              {/* Save button */}
              <div className="mt-6 flex items-center gap-3">
                <button
                  onClick={handleSave}
                  disabled={!hasChanges || saving}
                  className="px-6 py-2.5 bg-gray-900 text-white text-sm font-medium rounded-xl hover:bg-gray-800 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
                {hasChanges && (
                  <button
                    onClick={() => { setFeatures(originalFeatures); setHasChanges(false) }}
                    className="px-4 py-2.5 text-sm text-gray-500 hover:text-gray-900 transition-colors"
                  >
                    Discard
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Empty state */}
      {!selectedPractitionerId && (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
          <Smartphone className="w-12 h-12 text-gray-200 mx-auto mb-3" />
          <p className="text-sm text-gray-500">Select a practitioner to configure their mobile app features</p>
        </div>
      )}
    </div>
  )
}
