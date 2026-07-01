'use client'

import { useState, useEffect, useRef } from 'react'
import { Upload, Download, CheckCircle2, XCircle, ArrowLeft, Users, Mail, Calendar, FolderUp } from 'lucide-react'
import { toast } from 'sonner'
import JSZip from 'jszip'

// ─── Shared CSV parsing utilities ───

const EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/

function normalizeDate(input: string): string | null {
  const trimmed = input.trim()
  if (!trimmed) return null
  if (DATE_REGEX.test(trimmed)) {
    const d = new Date(trimmed)
    return isNaN(d.getTime()) ? null : trimmed
  }
  const parts = trimmed.split(/[/.\-]/)
  if (parts.length === 3) {
    let day: number, month: number, year: number
    if (parts[2].length === 4) {
      year = parseInt(parts[2])
      const a = parseInt(parts[0])
      const b = parseInt(parts[1])
      if (a > 12) { day = a; month = b }
      else if (b > 12) { month = a; day = b }
      else { day = a; month = b }
    } else if (parts[0].length === 4) {
      year = parseInt(parts[0])
      month = parseInt(parts[1])
      day = parseInt(parts[2])
    } else {
      return null
    }
    if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900 || year > 2100) return null
    const str = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    const d = new Date(str)
    return isNaN(d.getTime()) ? null : str
  }
  return null
}

function normalizeDateTime(input: string): string | null {
  const trimmed = input.trim()
  if (!trimmed) return null
  // Try direct ISO parse first
  const direct = new Date(trimmed)
  if (!isNaN(direct.getTime())) return direct.toISOString()
  // Try splitting date and time
  const parts = trimmed.split(/[\sT]+/)
  if (parts.length >= 2) {
    const datePart = normalizeDate(parts[0])
    if (datePart) {
      const d = new Date(`${datePart}T${parts[1]}`)
      if (!isNaN(d.getTime())) return d.toISOString()
    }
  }
  // Try date-only
  const dateOnly = normalizeDate(trimmed)
  if (dateOnly) return new Date(`${dateOnly}T00:00:00`).toISOString()
  return null
}

function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/)[0] || ''
  const tabCount = (firstLine.match(/\t/g) || []).length
  const commaCount = (firstLine.match(/,/g) || []).length
  const semiCount = (firstLine.match(/;/g) || []).length
  if (tabCount >= commaCount && tabCount >= semiCount) return '\t'
  if (semiCount > commaCount) return ';'
  return ','
}

function parseDelimited(text: string, fieldPatterns: Record<string, RegExp>): { headers: string[]; rows: string[][] } {
  if (!text.trim()) return { headers: [], rows: [] }
  const delimiter = detectDelimiter(text)

  // Parse CSV respecting quoted fields (which may contain newlines)
  const parseRows = (input: string): string[][] => {
    const rows: string[][] = []
    let current = ''
    let inQuotes = false
    const fields: string[] = []

    for (let i = 0; i < input.length; i++) {
      const char = input[i]
      const next = input[i + 1]

      if (char === '"') {
        if (inQuotes && next === '"') {
          // Escaped quote ""
          current += '"'
          i++
        } else {
          inQuotes = !inQuotes
        }
      } else if (char === delimiter && !inQuotes) {
        fields.push(current.trim())
        current = ''
      } else if ((char === '\n' || (char === '\r' && next === '\n')) && !inQuotes) {
        if (char === '\r') i++ // skip \n after \r
        fields.push(current.trim())
        if (fields.some(f => f !== '')) rows.push([...fields])
        fields.length = 0
        current = ''
      } else {
        current += char
      }
    }
    // Last field/row
    fields.push(current.trim())
    if (fields.some(f => f !== '')) rows.push(fields)

    return rows
  }

  const allRows = parseRows(text)
  if (allRows.length === 0) return { headers: [], rows: [] }

  const headerRow = allRows[0]
  const looksLikeHeaders = headerRow.some(h =>
    Object.values(fieldPatterns).some(pattern => pattern.test(h.toLowerCase()))
  ) || !headerRow.some(h => EMAIL_REGEX.test(h))

  if (looksLikeHeaders) {
    return {
      headers: headerRow.map(h => h.replace(/^\uFEFF/, '').trim().toLowerCase()),
      rows: allRows.slice(1),
    }
  }
  return {
    headers: Array.from({ length: headerRow.length }, (_, i) => `column_${i + 1}`),
    rows: allRows,
  }
}

function autoMapColumns(headers: string[], fieldPatterns: Record<string, RegExp>): Record<number, string> {
  const mapping: Record<number, string> = {}
  const usedFields = new Set<string>()
  headers.forEach((header, idx) => {
    for (const [field, pattern] of Object.entries(fieldPatterns)) {
      if (!usedFields.has(field) && pattern.test(header)) {
        mapping[idx] = field
        usedFields.add(field)
        break
      }
    }
  })
  return mapping
}

// ─── Member import types & patterns ───

type MemberImportRow = {
  first_name: string
  last_name: string
  email: string
  phone?: string
  date_of_birth?: string
  is_minor?: boolean
  internal_notes?: string
  ec_name?: string
  ec_relationship?: string
  ec_phone?: string
  ec_email?: string
  referral_source?: string
  referral_name?: string
  referral_email?: string
  valid: boolean
  error?: string
}

const MEMBER_FIELD_PATTERNS: Record<string, RegExp> = {
  first_name: /^(first.?name|prénom|prenom|nombre|given.?name|firstname)$/i,
  last_name: /^(last.?name|nom|apellido|surname|family.?name|lastname)$/i,
  email: /^(e?.?mail|courriel|correo)$/i,
  phone: /^(phone|tel|téléphone|telephone|telefono|mobile|cell)$/i,
  date_of_birth: /^(date.?of.?birth|dob|birth.?date|date.?naissance|date.?de.?naissance|fecha.?nacimiento|birthday)$/i,
  is_minor: /^(is.?minor|minor|mineur|menor)$/i,
  internal_notes: /^(history|histor(ique|y)|internal.?notes|background|context|about|remarks|remarques|antécédents|antecedents)$/i,
  ec_name: /^(emergency.?contact.?name|ec.?name|contact.?urgence.?nom|personne.?de.?confiance)$/i,
  ec_relationship: /^(emergency.?contact.?relationship|ec.?relationship|relation|lien)$/i,
  ec_phone: /^(emergency.?contact.?phone|ec.?phone|ec.?tel)$/i,
  ec_email: /^(emergency.?contact.?email|ec.?email|ec.?e?.?mail)$/i,
  referral_source: /^(referral.?source|referred.?by|source|source.?de.?r[ée]f[ée]rence|adress[ée].?par)$/i,
  referral_name: /^(referral.?name|referrer.?name|nom.?du.?r[ée]f[ée]rent)$/i,
  referral_email: /^(referral.?email|referrer.?email|email.?du.?r[ée]f[ée]rent)$/i,
}

const MEMBER_IMPORT_FIELDS = [
  { value: 'first_name', label: 'First Name' },
  { value: 'last_name', label: 'Last Name' },
  { value: 'email', label: 'Email' },
  { value: 'phone', label: 'Phone' },
  { value: 'date_of_birth', label: 'Date of Birth' },
  { value: 'is_minor', label: 'Is Minor' },
  { value: 'internal_notes', label: 'History / Notes' },
  { value: 'ec_name', label: 'Emergency Contact Name' },
  { value: 'ec_relationship', label: 'Emergency Contact Relationship' },
  { value: 'ec_phone', label: 'Emergency Contact Phone' },
  { value: 'ec_email', label: 'Emergency Contact Email' },
  { value: 'referral_source', label: 'Referred By (Source)' },
  { value: 'referral_name', label: 'Referred By (Name)' },
  { value: 'referral_email', label: 'Referred By (Email)' },
]

const REFERRAL_SOURCE_VALUES = ['practitioner', 'patient', 'online', 'social_media', 'word_of_mouth', 'insurance', 'other'] as const

function parseReferralSource(raw: string): string {
  const lower = raw.trim().toLowerCase()
  if (!lower) return ''
  // Exact match
  if (REFERRAL_SOURCE_VALUES.includes(lower as any)) return lower
  // Fuzzy match
  if (lower.includes('practit') || lower.includes('praticien') || lower.includes('doctor') || lower.includes('médecin')) return 'practitioner'
  if (lower.includes('patient') || lower.includes('existing') || lower.includes('existant')) return 'patient'
  if (lower.includes('online') || lower.includes('search') || lower.includes('internet') || lower.includes('ligne')) return 'online'
  if (lower.includes('social') || lower.includes('réseaux') || lower.includes('instagram') || lower.includes('facebook')) return 'social_media'
  if (lower.includes('word') || lower.includes('mouth') || lower.includes('bouche')) return 'word_of_mouth'
  if (lower.includes('insurance') || lower.includes('assurance') || lower.includes('health network') || lower.includes('réseau')) return 'insurance'
  return 'other'
}

function normalizePhone(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  // Already has +, return as-is
  if (trimmed.startsWith('+')) return trimmed
  // Looks like a country code only (1-4 digits) or full number starting with digits — add +
  if (/^\d/.test(trimmed)) return '+' + trimmed
  return trimmed
}

function validateMemberRows(headers: string[], rows: string[][], mapping: Record<number, string>): MemberImportRow[] {
  const fieldToIdx: Record<string, number> = {}
  Object.entries(mapping).forEach(([idx, field]) => {
    if (field && field !== 'skip') fieldToIdx[field] = parseInt(idx)
  })

  const seenEmails = new Set<string>()

  return rows.map(row => {
    const firstName = fieldToIdx.first_name !== undefined ? (row[fieldToIdx.first_name] || '').trim() : ''
    const lastName = fieldToIdx.last_name !== undefined ? (row[fieldToIdx.last_name] || '').trim() : ''
    const email = fieldToIdx.email !== undefined ? (row[fieldToIdx.email] || '').trim().toLowerCase() : ''
    const phone = fieldToIdx.phone !== undefined ? normalizePhone(row[fieldToIdx.phone] || '') : ''
    const dobRaw = fieldToIdx.date_of_birth !== undefined ? (row[fieldToIdx.date_of_birth] || '').trim() : ''
    const dob = dobRaw ? normalizeDate(dobRaw) : undefined
    const minorStr = fieldToIdx.is_minor !== undefined ? (row[fieldToIdx.is_minor] || '').trim().toLowerCase() : ''
    const isMinor = ['true', 'yes', 'oui', '1', 'vrai'].includes(minorStr)
    const internalNotes = fieldToIdx.internal_notes !== undefined ? (row[fieldToIdx.internal_notes] || '').trim() : ''
    const ecName = fieldToIdx.ec_name !== undefined ? (row[fieldToIdx.ec_name] || '').trim() : ''
    const ecRelationship = fieldToIdx.ec_relationship !== undefined ? (row[fieldToIdx.ec_relationship] || '').trim() : ''
    const ecPhone = fieldToIdx.ec_phone !== undefined ? normalizePhone(row[fieldToIdx.ec_phone] || '') : ''
    const ecEmail = fieldToIdx.ec_email !== undefined ? (row[fieldToIdx.ec_email] || '').trim() : ''

    const refSourceRaw = fieldToIdx.referral_source !== undefined ? (row[fieldToIdx.referral_source] || '').trim() : ''
    const refSource = refSourceRaw ? parseReferralSource(refSourceRaw) : ''
    const refName = fieldToIdx.referral_name !== undefined ? (row[fieldToIdx.referral_name] || '').trim() : ''
    const refEmail = fieldToIdx.referral_email !== undefined ? (row[fieldToIdx.referral_email] || '').trim() : ''

    const base: MemberImportRow = { first_name: firstName, last_name: lastName, email, phone: phone || undefined, date_of_birth: dob || undefined, is_minor: isMinor, internal_notes: internalNotes || '', ec_name: ecName || undefined, ec_relationship: ecRelationship || undefined, ec_phone: ecPhone || undefined, ec_email: ecEmail || undefined, referral_source: refSource || undefined, referral_name: refName || undefined, referral_email: refEmail || undefined, valid: true }

    if (!firstName) return { ...base, valid: false, error: 'First name required' }
    if (email && !EMAIL_REGEX.test(email)) return { ...base, valid: false, error: 'Invalid email' }
    if (email && seenEmails.has(email)) return { ...base, valid: false, error: 'Duplicate email' }
    if (dobRaw && !dob) return { ...base, valid: false, error: 'Invalid date' }

    if (email) seenEmails.add(email)
    return base
  })
}

// ─── Session import types & patterns ───

type SessionType = 'initial_consultation' | 'follow_up'
type SessionFormat = 'in_person' | 'virtual' | 'phone'
type SessionStatus = 'completed' | 'cancelled' | 'no_show' | 'scheduled'

type SessionImportRow = {
  email: string
  scheduled_at: string
  duration_minutes: number
  session_type: SessionType
  session_format: SessionFormat
  status: SessionStatus
  notes?: string
  cancellation_reason?: string
  valid: boolean
  error?: string
}

const SESSION_FIELD_PATTERNS: Record<string, RegExp> = {
  email: /^(invitee.?e?.?mail|e?.?mail|courriel|correo|client.?email)$/i,
  scheduled_at: /^(start.?date.?(&|and)?.?time|scheduled.?at|date.?time|start.?time|start|date|session.?date)$/i,
  end_time: /^(end.?date.?(&|and)?.?time|end.?time|end)$/i,
  duration_minutes: /^(duration|duration.?min(ute)?s?|event.?type.?name|event.?type|length)$/i,
  session_type: /^(session.?type|type.?de.?s[ée]ance|tipo)$/i,
  session_format: /^(location|format|session.?format|mode)$/i,
  canceled: /^(cancel[le]?d|cancelled|annul[ée]?)$/i,
  cancellation_reason: /^(cancel[le]?d?.?reason|cancellation.?reason|reason|motif)$/i,
  notes: /^(notes|comments|comment|remarques|observations)$/i,
}

const SESSION_IMPORT_FIELDS = [
  { value: 'email', label: 'Email' },
  { value: 'scheduled_at', label: 'Start Date & Time' },
  { value: 'end_time', label: 'End Date & Time' },
  { value: 'duration_minutes', label: 'Duration / Event Type' },
  { value: 'session_type', label: 'Session Type' },
  { value: 'session_format', label: 'Location / Format' },
  { value: 'canceled', label: 'Canceled (TRUE/FALSE)' },
  { value: 'cancellation_reason', label: 'Cancellation Reason' },
  { value: 'notes', label: 'Notes / Comments' },
]

const SESSION_TYPE_OPTIONS: { value: SessionType; label: string }[] = [
  { value: 'follow_up', label: 'Follow-up' },
  { value: 'initial_consultation', label: 'Initial Consultation' },
]

const SESSION_FORMAT_OPTIONS: { value: SessionFormat; label: string }[] = [
  { value: 'virtual', label: 'Virtual' },
  { value: 'in_person', label: 'In Person' },
  { value: 'phone', label: 'Phone' },
]

function parseDurationFromText(text: string): number {
  const trimmed = text.trim()
  // Try plain number first
  const num = parseInt(trimmed)
  if (!isNaN(num) && num > 0 && num < 480) return num
  // Try "30 Minute Meeting" or "60 min" patterns
  const match = trimmed.match(/(\d+)\s*min/i)
  if (match) return parseInt(match[1])
  return 60 // default
}

function parseSessionFormat(text: string): SessionFormat {
  const lower = text.trim().toLowerCase()
  if (lower.includes('person') || lower.includes('office') || lower.includes('clinic') || lower.includes('cabinet')) return 'in_person'
  if (lower.includes('phone') || lower.includes('call') || lower.includes('téléphone')) return 'phone'
  return 'virtual' // default — Google Meet, Zoom, etc.
}

function validateSessionRows(headers: string[], rows: string[][], mapping: Record<number, string>, requireEmail: boolean = true): SessionImportRow[] {
  const fieldToIdx: Record<string, number> = {}
  Object.entries(mapping).forEach(([idx, field]) => {
    if (field && field !== 'skip') fieldToIdx[field] = parseInt(idx)
  })

  return rows.map(row => {
    const email = fieldToIdx.email !== undefined ? (row[fieldToIdx.email] || '').trim().toLowerCase() : ''
    const scheduledRaw = fieldToIdx.scheduled_at !== undefined ? (row[fieldToIdx.scheduled_at] || '').trim() : ''
    const scheduledAt = scheduledRaw ? normalizeDateTime(scheduledRaw) : null
    const durationRaw = fieldToIdx.duration_minutes !== undefined ? (row[fieldToIdx.duration_minutes] || '').trim() : ''
    const duration = durationRaw ? parseDurationFromText(durationRaw) : 60
    const typeRaw = fieldToIdx.session_type !== undefined ? (row[fieldToIdx.session_type] || '').trim().toLowerCase() : ''
    const sessionType: SessionType = typeRaw.includes('initial') || typeRaw.includes('consultation') ? 'initial_consultation' : 'follow_up'
    const formatRaw = fieldToIdx.session_format !== undefined ? (row[fieldToIdx.session_format] || '').trim() : ''
    const sessionFormat = formatRaw ? parseSessionFormat(formatRaw) : 'virtual'
    const canceledRaw = fieldToIdx.canceled !== undefined ? (row[fieldToIdx.canceled] || '').trim().toLowerCase() : ''
    const isCanceled = ['true', 'yes', 'oui', '1', 'vrai'].includes(canceledRaw)
    const cancellationReason = fieldToIdx.cancellation_reason !== undefined ? (row[fieldToIdx.cancellation_reason] || '').trim() : ''
    const notes = fieldToIdx.notes !== undefined ? (row[fieldToIdx.notes] || '').trim() : ''

    // Calculate duration from start/end if no explicit duration
    let finalDuration = duration
    if (!durationRaw && fieldToIdx.end_time !== undefined) {
      const endRaw = (row[fieldToIdx.end_time] || '').trim()
      const endAt = endRaw ? normalizeDateTime(endRaw) : null
      if (scheduledAt && endAt) {
        const diff = Math.round((new Date(endAt).getTime() - new Date(scheduledAt).getTime()) / 60000)
        if (diff > 0 && diff < 480) finalDuration = diff
      }
    }

    const base: SessionImportRow = {
      email,
      scheduled_at: scheduledAt || '',
      duration_minutes: finalDuration,
      session_type: sessionType,
      session_format: sessionFormat,
      status: isCanceled ? 'cancelled' : 'completed',
      notes: notes || '',
      cancellation_reason: (isCanceled && cancellationReason) ? cancellationReason : '',
      valid: true,
    }

    if (requireEmail && !email) return { ...base, valid: false, error: 'Email required' }
    if (requireEmail && email && !EMAIL_REGEX.test(email)) return { ...base, valid: false, error: 'Invalid email' }
    if (!scheduledAt) return { ...base, valid: false, error: 'Invalid date/time' }

    return base
  })
}

// ─── Component ───

type Practitioner = {
  id: string
  full_name: string
  email: string
  is_linked: boolean
}

type ImportStep = 'upload' | 'mapping' | 'preview' | 'importing' | 'result'
type ActiveTab = 'members' | 'sessions' | 'files'

type MemberOption = {
  id: string
  first_name: string
  last_name: string
  email: string | null
}

export default function MembersPage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('members')

  // Practitioner selection (shared)
  const [practitioners, setPractitioners] = useState<Practitioner[]>([])
  const [practitionersLoading, setPractitionersLoading] = useState(true)
  const [selectedPractitionerId, setSelectedPractitionerId] = useState('')

  // Member import state
  const [memberStep, setMemberStep] = useState<ImportStep>('upload')
  const [memberMode, setMemberMode] = useState<'paste' | 'file'>('paste')
  const [memberPasteText, setMemberPasteText] = useState('')
  const memberFileRef = useRef<HTMLInputElement>(null)
  const [memberRawHeaders, setMemberRawHeaders] = useState<string[]>([])
  const [memberRawRows, setMemberRawRows] = useState<string[][]>([])
  const [memberColumnMapping, setMemberColumnMapping] = useState<Record<number, string>>({})
  const [memberRows, setMemberRows] = useState<MemberImportRow[]>([])
  const [sendInvite, setSendInvite] = useState(false)
  const [memberImporting, setMemberImporting] = useState(false)
  const [memberResult, setMemberResult] = useState<{ imported: number; skipped: number; errors: number } | null>(null)

  // Session import state
  const [sessionStep, setSessionStep] = useState<ImportStep>('upload')
  const [sessionMode, setSessionMode] = useState<'paste' | 'file'>('paste')
  const [sessionPasteText, setSessionPasteText] = useState('')
  const sessionFileRef = useRef<HTMLInputElement>(null)
  const [sessionRawHeaders, setSessionRawHeaders] = useState<string[]>([])
  const [sessionRawRows, setSessionRawRows] = useState<string[][]>([])
  const [sessionColumnMapping, setSessionColumnMapping] = useState<Record<number, string>>({})
  const [sessionRows, setSessionRows] = useState<SessionImportRow[]>([])
  const [sessionImporting, setSessionImporting] = useState(false)
  const [sessionResult, setSessionResult] = useState<{ imported: number; skipped: number; errors: string[] } | null>(null)
  const [sessionMatchMode, setSessionMatchMode] = useState<'email' | 'member'>('email')
  const [sessionSelectedMemberId, setSessionSelectedMemberId] = useState('')

  // Files import state
  const [fileMembers, setFileMembers] = useState<MemberOption[]>([])
  const [fileMembersLoading, setFileMembersLoading] = useState(false)
  const [selectedFileMemberId, setSelectedFileMemberId] = useState('')
  const [pendingFiles, setPendingFiles] = useState<File[]>([])
  const [zipPreviewEntries, setZipPreviewEntries] = useState<{ path: string; isDir: boolean; size: number; excluded: boolean }[]>([])
  const [zipFile, setZipFile] = useState<File | null>(null)
  const [fileUploading, setFileUploading] = useState(false)
  const [fileResult, setFileResult] = useState<{ uploaded: number; folders: number; errors: string[] } | null>(null)
  const filesInputRef = useRef<HTMLInputElement>(null)

  // Fetch practitioner accounts on mount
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

  const selectedPractitioner = practitioners.find(p => p.id === selectedPractitionerId)

  // ─── Member CSV processing ───

  const processMemberData = (text: string) => {
    const { headers, rows } = parseDelimited(text, MEMBER_FIELD_PATTERNS)
    if (rows.length === 0) { toast.error('No data found'); return }
    if (rows.length > 200) { toast.error(`Maximum 200 rows (${rows.length} found)`); return }

    const mapping = autoMapColumns(headers, MEMBER_FIELD_PATTERNS)
    setMemberRawHeaders(headers)
    setMemberRawRows(rows)
    setMemberColumnMapping(mapping)

    const mappedFields = new Set(Object.values(mapping))
    if (mappedFields.has('first_name')) {
      const validated = validateMemberRows(headers, rows, mapping)
      const blocked = validated.filter(r => r.email && !r.first_name)
      if (blocked.length > 0) {
        toast.error(`${blocked.length} row${blocked.length !== 1 ? 's' : ''} ha${blocked.length !== 1 ? 've' : 's'} an email but missing first name. Please fix your data before importing.`)
        return
      }
      setMemberRows(validated)
      setMemberStep('preview')
    } else {
      setMemberStep('mapping')
    }
  }

  const handleMemberPaste = () => {
    if (!memberPasteText.trim()) { toast.error('Please paste your data'); return }
    processMemberData(memberPasteText)
  }

  const handleMemberFile = (file: File) => {
    if (!/\.(csv|tsv|txt)$/i.test(file.name)) { toast.error('Accepted formats: CSV, TSV, or TXT'); return }
    const reader = new FileReader()
    reader.onload = (e) => processMemberData(e.target?.result as string)
    reader.readAsText(file)
  }

  const handleMemberMappingConfirm = () => {
    const mappedFields = new Set(Object.values(memberColumnMapping))
    if (!mappedFields.has('first_name')) {
      toast.error('Please map First Name'); return
    }
    const validated = validateMemberRows(memberRawHeaders, memberRawRows, memberColumnMapping)
    const blocked = validated.filter(r => r.email && !r.first_name)
    if (blocked.length > 0) {
      toast.error(`${blocked.length} row${blocked.length !== 1 ? 's' : ''} ha${blocked.length !== 1 ? 've' : 's'} an email but missing first name. Please fix your data before importing.`)
      return
    }
    setMemberRows(validated)
    setMemberStep('preview')
  }

  const handleMemberImport = async () => {
    const validRows = memberRows.filter(r => r.valid)
    if (validRows.length === 0 || !selectedPractitionerId) return
    setMemberStep('importing'); setMemberImporting(true)
    try {
      const res = await fetch('/api/admin/members/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ practitioner_id: selectedPractitionerId, members: validRows, send_invite: sendInvite }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setMemberResult(data); setMemberStep('result')
      toast.success(`${data.imported} member${data.imported !== 1 ? 's' : ''} imported`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Import failed'); setMemberStep('preview')
    } finally { setMemberImporting(false) }
  }

  const resetMemberImport = () => {
    setMemberStep('upload'); setMemberMode('paste'); setMemberPasteText(''); setMemberRows([]); setMemberResult(null)
    setMemberRawHeaders([]); setMemberRawRows([]); setMemberColumnMapping({}); setSendInvite(false)
    if (memberFileRef.current) memberFileRef.current.value = ''
  }

  const downloadMemberTemplate = () => {
    const csv = 'first_name,last_name,email,phone,date_of_birth,is_minor,history,emergency_contact_name,emergency_contact_relationship,emergency_contact_phone,emergency_contact_email,referral_source,referral_name,referral_email\nJane,Doe,jane@example.com,+1234567890,1990-01-15,false,Previous therapy for anxiety,Marie Doe,Mother,+1234567891,marie@example.com,Another practitioner,Dr. Martin,dr.martin@example.com\nJohn,Smith,john@example.com,,1985-06-20,false,,,,,,,,'
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = url; a.download = 'members_template.csv'; a.click()
    URL.revokeObjectURL(url)
  }

  // ─── Session CSV processing ───

  const processSessionData = (text: string) => {
    const { headers, rows } = parseDelimited(text, SESSION_FIELD_PATTERNS)
    if (rows.length === 0) { toast.error('No data found'); return }
    if (rows.length > 500) { toast.error(`Maximum 500 rows (${rows.length} found)`); return }

    const mapping = autoMapColumns(headers, SESSION_FIELD_PATTERNS)
    setSessionRawHeaders(headers)
    setSessionRawRows(rows)
    setSessionColumnMapping(mapping)

    const mappedFields = new Set(Object.values(mapping))
    const requireEmail = sessionMatchMode === 'email'
    const required = requireEmail
      ? mappedFields.has('email') && mappedFields.has('scheduled_at')
      : mappedFields.has('scheduled_at')
    if (required) {
      setSessionRows(validateSessionRows(headers, rows, mapping, requireEmail))
      setSessionStep('preview')
    } else {
      setSessionStep('mapping')
    }
  }

  const handleSessionPaste = () => {
    if (!sessionPasteText.trim()) { toast.error('Please paste your data'); return }
    processSessionData(sessionPasteText)
  }

  const handleSessionFile = (file: File) => {
    if (!/\.(csv|tsv|txt)$/i.test(file.name)) { toast.error('Accepted formats: CSV, TSV, or TXT'); return }
    const reader = new FileReader()
    reader.onload = (e) => processSessionData(e.target?.result as string)
    reader.readAsText(file)
  }

  const handleSessionMappingConfirm = () => {
    const mappedFields = new Set(Object.values(sessionColumnMapping))
    const requireEmail = sessionMatchMode === 'email'
    if (requireEmail && (!mappedFields.has('email') || !mappedFields.has('scheduled_at'))) {
      toast.error('Please map Email and Start Date & Time'); return
    }
    if (!requireEmail && !mappedFields.has('scheduled_at')) {
      toast.error('Please map Start Date & Time'); return
    }
    setSessionRows(validateSessionRows(sessionRawHeaders, sessionRawRows, sessionColumnMapping, requireEmail))
    setSessionStep('preview')
  }

  const updateSessionRow = (index: number, field: keyof SessionImportRow, value: string) => {
    setSessionRows(prev => {
      const updated = [...prev]
      updated[index] = { ...updated[index], [field]: value }
      return updated
    })
  }

  const handleSessionImport = async () => {
    const validRows = sessionRows.filter(r => r.valid)
    if (validRows.length === 0 || !selectedPractitionerId) return
    if (sessionMatchMode === 'member' && !sessionSelectedMemberId) {
      toast.error('Please select a member'); return
    }
    setSessionStep('importing'); setSessionImporting(true)
    try {
      const res = await fetch('/api/admin/sessions/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          practitioner_id: selectedPractitionerId,
          sessions: validRows,
          member_id: sessionMatchMode === 'member' ? sessionSelectedMemberId : undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setSessionResult(data); setSessionStep('result')
      toast.success(`${data.imported} session${data.imported !== 1 ? 's' : ''} imported`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Import failed'); setSessionStep('preview')
    } finally { setSessionImporting(false) }
  }

  const resetSessionImport = () => {
    setSessionStep('upload'); setSessionMode('paste'); setSessionPasteText(''); setSessionRows([]); setSessionResult(null)
    setSessionRawHeaders([]); setSessionRawRows([]); setSessionColumnMapping({})
    setSessionSelectedMemberId('')
    if (sessionFileRef.current) sessionFileRef.current.value = ''
  }

  const downloadSessionTemplate = () => {
    const csv = 'email,start_date_time,duration_minutes,session_type,session_format,notes,canceled,cancellation_reason\njane@example.com,2025-01-15 10:00,60,follow_up,virtual,First session notes,FALSE,\njohn@example.com,2025-01-16 14:30,30,initial_consultation,in_person,,FALSE,\njane@example.com,2025-01-20 11:00,60,follow_up,virtual,,TRUE,Client unavailable'
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = url; a.download = 'sessions_template.csv'; a.click()
    URL.revokeObjectURL(url)
  }

  // ─── Shared helpers ───

  const handlePractitionerChange = (id: string) => {
    setSelectedPractitionerId(id)
    resetMemberImport()
    resetSessionImport()
    resetFileImport()
    // Fetch members for files tab
    if (id) {
      setFileMembersLoading(true)
      fetch(`/api/admin/members?practitioner_id=${id}`)
        .then(res => res.json())
        .then(data => { setFileMembers(data.members || []); setFileMembersLoading(false) })
        .catch(() => { setFileMembers([]); setFileMembersLoading(false) })
    } else {
      setFileMembers([])
    }
  }

  const resetFileImport = () => {
    setSelectedFileMemberId('')
    setPendingFiles([])
    setZipPreviewEntries([])
    setZipFile(null)
    setFileUploading(false)
    setFileResult(null)
    if (filesInputRef.current) filesInputRef.current.value = ''
  }

  const stageFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    setFileResult(null)
    setZipPreviewEntries([])
    setZipFile(null)

    const fileArr = Array.from(files)
    const zip = fileArr.find(f => f.name.endsWith('.zip'))

    if (zip) {
      // Extract zip contents for preview
      try {
        const jszip = await JSZip.loadAsync(await zip.arrayBuffer())
        const entryMap = new Map<string, { path: string; isDir: boolean; size: number; excluded: boolean }>()

        jszip.forEach((relativePath, entry) => {
          if (relativePath.startsWith('__MACOSX/') || relativePath.includes('/.DS_Store') || relativePath.endsWith('.DS_Store')) return

          // Add implicit parent folders from file paths
          if (!entry.dir) {
            const parts = relativePath.split('/')
            for (let i = 1; i < parts.length; i++) {
              const folderPath = parts.slice(0, i).join('/') + '/'
              if (!entryMap.has(folderPath)) {
                entryMap.set(folderPath, { path: folderPath, isDir: true, size: 0, excluded: false })
              }
            }
          }

          entryMap.set(relativePath, {
            path: relativePath,
            isDir: entry.dir,
            size: entry.dir ? 0 : (entry as any)._data?.uncompressedSize || 0,
            excluded: false,
          })
        })

        const entries = Array.from(entryMap.values())
        entries.sort((a, b) => a.path.localeCompare(b.path))
        setZipPreviewEntries(entries)
        setZipFile(zip)
        setPendingFiles([]) // clear regular files, zip takes over
      } catch {
        toast.error('Failed to read zip file')
      }
    } else {
      setPendingFiles(fileArr)
    }
  }

  const removePendingFile = (index: number) => {
    setPendingFiles(prev => prev.filter((_, i) => i !== index))
  }

  const toggleZipEntry = (index: number) => {
    setZipPreviewEntries(prev => {
      const updated = [...prev]
      const entry = updated[index]
      const newExcluded = !entry.excluded
      updated[index] = { ...entry, excluded: newExcluded }
      // If excluding a folder, also exclude all children
      if (entry.isDir && newExcluded) {
        const folderPath = entry.path
        for (let i = index + 1; i < updated.length; i++) {
          if (updated[i].path.startsWith(folderPath)) {
            updated[i] = { ...updated[i], excluded: true }
          }
        }
      }
      return updated
    })
  }

  const confirmFileUpload = async () => {
    const hasFiles = pendingFiles.length > 0 || (zipFile && zipPreviewEntries.some(e => !e.excluded))
    if (!hasFiles || !selectedPractitionerId || !selectedFileMemberId) return

    setFileUploading(true)
    setFileResult(null)

    let uploadedCount = 0
    let folderCount = 0
    const errors: string[] = []

    try {
      // Separate zip from regular files
      const regularFiles = pendingFiles.filter(f => !f.name.endsWith('.zip'))
      const excludedPaths = new Set(zipPreviewEntries.filter(e => e.excluded).map(e => e.path))

      // Helper: upload a single file via API
      const uploadSingleFile = async (file: File | Blob, fileName: string, parentFolderId: string | null) => {
        const formData = new FormData()
        formData.append('practitioner_id', selectedPractitionerId)
        formData.append('member_id', selectedFileMemberId)
        formData.append('file_name', fileName)
        if (parentFolderId) formData.append('parent_folder_id', parentFolderId)
        formData.append('files', file, fileName)

        const res = await fetch('/api/admin/files/upload', { method: 'POST', body: formData })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error)
        return data
      }

      // Helper: create a folder via API
      const createFolder = async (folderName: string, parentFolderId: string | null): Promise<string | null> => {
        const res = await fetch('/api/admin/files/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            practitioner_id: selectedPractitionerId,
            member_id: selectedFileMemberId,
            create_folder: true,
            folder_name: folderName,
            parent_folder_id: parentFolderId,
          }),
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error)
        return data.folder_id || null
      }

      // Upload regular files (one at a time)
      for (const file of regularFiles) {
        try {
          const data = await uploadSingleFile(file, file.name, null)
          uploadedCount += data.uploaded || 0
        } catch (err) {
          errors.push(`"${file.name}": ${err instanceof Error ? err.message : 'Failed'}`)
        }
      }

      // Process zip file: extract client-side, upload contents (respecting excluded entries)
      if (zipFile) {
        try {
          const zip = await JSZip.loadAsync(await zipFile.arrayBuffer())
          const folderMap = new Map<string, string>() // path → folder_id

          // Collect entries, filtering out excluded ones
          const entries: { path: string; isDir: boolean }[] = []
          zip.forEach((relativePath, entry) => {
            if (relativePath.startsWith('__MACOSX/') || relativePath.includes('/.DS_Store') || relativePath.endsWith('.DS_Store')) return
            if (excludedPaths.has(relativePath)) return
            entries.push({ path: relativePath, isDir: entry.dir })
          })
          entries.sort((a, b) => a.path.split('/').length - b.path.split('/').length)

          // Ensure folder exists (create if needed)
          const ensureFolder = async (folderPath: string): Promise<string | null> => {
            if (folderMap.has(folderPath)) return folderMap.get(folderPath)!
            const parts = folderPath.split('/')
            const folderName = parts[parts.length - 1]
            const parentPath = parts.slice(0, -1).join('/')
            const parentId = parentPath ? await ensureFolder(parentPath) : null

            try {
              const folderId = await createFolder(folderName, parentId)
              if (folderId) {
                folderMap.set(folderPath, folderId)
                folderCount++
              }
              return folderId
            } catch (err) {
              errors.push(`Folder "${folderName}": ${err instanceof Error ? err.message : 'Failed'}`)
              return null
            }
          }

          // Create all folders first
          for (const entry of entries) {
            if (!entry.isDir) continue
            await ensureFolder(entry.path.replace(/\/$/, ''))
          }

          // Upload all files
          for (const entry of entries) {
            if (entry.isDir) continue
            const parts = entry.path.split('/')
            const fileName = parts[parts.length - 1]
            if (!fileName || fileName.startsWith('.')) continue

            const parentPath = parts.slice(0, -1).join('/')
            let parentId: string | null = null
            if (parentPath) {
              parentId = await ensureFolder(parentPath)
            }

            try {
              const content = await zip.file(entry.path)!.async('blob')
              const data = await uploadSingleFile(content, fileName, parentId)
              uploadedCount += data.uploaded || 0
            } catch (err) {
              errors.push(`"${fileName}": ${err instanceof Error ? err.message : 'Failed'}`)
            }
          }
        } catch (err) {
          errors.push(`"${zipFile.name}": ${err instanceof Error ? err.message : 'Failed to extract'}`)
        }
      }

      setFileResult({ uploaded: uploadedCount, folders: folderCount, errors })
      setPendingFiles([])
      setZipPreviewEntries([])
      setZipFile(null)
      if (uploadedCount > 0) {
        toast.success(`${uploadedCount} file${uploadedCount !== 1 ? 's' : ''}${folderCount > 0 ? ` and ${folderCount} folder${folderCount !== 1 ? 's' : ''}` : ''} uploaded`)
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Upload failed')
    } finally {
      setFileUploading(false)
      if (filesInputRef.current) filesInputRef.current.value = ''
    }
  }

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }

  const selectedFileMember = fileMembers.find(m => m.id === selectedFileMemberId)

  const memberValidCount = memberRows.filter(r => r.valid).length
  const memberInvalidCount = memberRows.filter(r => !r.valid).length
  const sessionValidCount = sessionRows.filter(r => r.valid).length
  const sessionInvalidCount = sessionRows.filter(r => !r.valid).length

  // ─── Shared Upload UI ───

  const renderUploadStep = (
    mode: 'paste' | 'file',
    setMode: (m: 'paste' | 'file') => void,
    pasteText: string,
    setPasteText: (t: string) => void,
    onPaste: () => void,
    onFile: (f: File) => void,
    fileRef: React.RefObject<HTMLInputElement | null>,
    onDownload: () => void,
    placeholder: string,
  ) => (
    <div className="bg-white rounded-xl border border-gray-200 p-6 mb-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-gray-900 text-white flex items-center justify-center text-sm font-medium">2</div>
          <h2 className="text-lg font-semibold text-gray-900">Upload Data</h2>
        </div>
        <button onClick={onDownload} className="flex items-center gap-2 text-sm text-gray-500 hover:text-gray-900 transition-colors">
          <Download className="w-4 h-4" /> Download Template
        </button>
      </div>
      <div className="flex gap-2 mb-4">
        <button onClick={() => setMode('paste')} className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${mode === 'paste' ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
          Paste Data
        </button>
        <button onClick={() => setMode('file')} className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${mode === 'file' ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
          Upload File
        </button>
      </div>
      {mode === 'paste' ? (
        <div>
          <textarea value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder={placeholder}
            className="w-full h-48 px-4 py-3 rounded-xl border border-gray-200 text-sm font-mono resize-none focus:outline-none focus:ring-2 focus:ring-gray-900/10" />
          <button onClick={onPaste} disabled={!pasteText.trim()}
            className="mt-3 px-6 py-2.5 bg-gray-900 text-white text-sm font-medium rounded-xl hover:bg-gray-800 transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
            Parse Data
          </button>
        </div>
      ) : (
        <div>
          <div onClick={() => fileRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); e.stopPropagation() }}
            onDrop={(e) => { e.preventDefault(); e.stopPropagation(); const file = e.dataTransfer.files[0]; if (file) onFile(file) }}
            className="border-2 border-dashed border-gray-200 rounded-xl p-12 text-center cursor-pointer hover:border-gray-400 transition-colors">
            <Upload className="w-10 h-10 text-gray-300 mx-auto mb-3" />
            <p className="text-sm text-gray-600 font-medium">Click to upload or drag & drop</p>
            <p className="text-xs text-gray-400 mt-1">CSV, TSV, or TXT files accepted</p>
          </div>
          <input ref={fileRef} type="file" accept=".csv,.tsv,.txt" className="hidden"
            onChange={(e) => { const file = e.target.files?.[0]; if (file) onFile(file) }} />
        </div>
      )}
    </div>
  )

  // ─── Shared Mapping UI ───

  const renderMappingStep = (
    rawHeaders: string[],
    columnMapping: Record<number, string>,
    setColumnMapping: React.Dispatch<React.SetStateAction<Record<number, string>>>,
    importFields: { value: string; label: string }[],
    requiredFields: string[],
    onConfirm: () => void,
    onBack: () => void,
  ) => (
    <div className="bg-white rounded-xl border border-gray-200 p-6 mb-6">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-8 h-8 rounded-full bg-gray-900 text-white flex items-center justify-center text-sm font-medium">2</div>
        <h2 className="text-lg font-semibold text-gray-900">Map Columns</h2>
      </div>
      <p className="text-sm text-gray-500 mb-4">
        We couldn&apos;t auto-detect all required fields. Please map your columns below.
        <span className="text-red-500 ml-1">* = required</span>
      </p>
      <div className="space-y-3 max-w-lg">
        {rawHeaders.map((header, idx) => (
          <div key={idx} className="flex items-center gap-4">
            <span className="text-sm text-gray-600 w-48 truncate font-mono">{header}</span>
            <span className="text-gray-300">→</span>
            <select value={columnMapping[idx] || ''} onChange={(e) => setColumnMapping(prev => ({ ...prev, [idx]: e.target.value }))}
              className="flex-1 px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900/10">
              <option value="">— Skip —</option>
              {importFields.map(f => (
                <option key={f.value} value={f.value}>{f.label}{requiredFields.includes(f.value) ? ' *' : ''}</option>
              ))}
            </select>
          </div>
        ))}
      </div>
      <div className="flex gap-3 mt-6">
        <button onClick={onBack} className="px-4 py-2.5 text-sm text-gray-600 hover:text-gray-900 transition-colors">
          <ArrowLeft className="w-4 h-4 inline mr-1" /> Back
        </button>
        <button onClick={onConfirm} className="px-6 py-2.5 bg-gray-900 text-white text-sm font-medium rounded-xl hover:bg-gray-800 transition-colors">
          Continue
        </button>
      </div>
    </div>
  )

  return (
    <div className="p-8 max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Members</h1>
        <p className="text-sm text-gray-500 mt-1">Bulk import members and sessions for practitioners</p>
      </div>

      {/* Step 1: Practitioner Selection */}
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
          <select value={selectedPractitionerId} onChange={(e) => handlePractitionerChange(e.target.value)}
            className="w-full max-w-md px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900/10">
            <option value="">Choose a practitioner...</option>
            {practitioners.map(p => (
              <option key={p.id} value={p.id}>{p.full_name} — {p.email}</option>
            ))}
          </select>
        )}
      </div>

      {/* Tab toggle */}
      {selectedPractitionerId && (
        <div className="flex gap-2 mb-6">
          <button onClick={() => setActiveTab('members')}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium transition-colors ${activeTab === 'members' ? 'bg-gray-900 text-white' : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'}`}>
            <Users className="w-4 h-4" /> Import Members
          </button>
          <button onClick={() => setActiveTab('sessions')}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium transition-colors ${activeTab === 'sessions' ? 'bg-gray-900 text-white' : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'}`}>
            <Calendar className="w-4 h-4" /> Import Sessions
          </button>
          <button onClick={() => setActiveTab('files')}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium transition-colors ${activeTab === 'files' ? 'bg-gray-900 text-white' : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'}`}>
            <FolderUp className="w-4 h-4" /> Import Files
          </button>
        </div>
      )}

      {/* ═══════════ MEMBERS TAB ═══════════ */}
      {selectedPractitionerId && activeTab === 'members' && (
        <>
          {/* Upload */}
          {memberStep === 'upload' && renderUploadStep(
            memberMode, setMemberMode, memberPasteText, setMemberPasteText, handleMemberPaste, handleMemberFile, memberFileRef, downloadMemberTemplate,
            'Paste your CSV data here...\n\nExample:\nfirst_name,last_name,email,phone\nJane,Doe,jane@example.com,+1234567890'
          )}

          {/* Mapping */}
          {memberStep === 'mapping' && renderMappingStep(
            memberRawHeaders, memberColumnMapping, setMemberColumnMapping, MEMBER_IMPORT_FIELDS,
            ['first_name'], handleMemberMappingConfirm,
            () => { setMemberStep('upload'); setMemberRawHeaders([]); setMemberRawRows([]) }
          )}

          {/* Preview */}
          {memberStep === 'preview' && (
            <div className="bg-white rounded-xl border border-gray-200 p-6 mb-6">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-gray-900 text-white flex items-center justify-center text-sm font-medium">3</div>
                  <h2 className="text-lg font-semibold text-gray-900">Preview & Import</h2>
                </div>
                <div className="flex items-center gap-4 text-sm">
                  <span className="text-emerald-600 font-medium">{memberValidCount} valid</span>
                  {memberInvalidCount > 0 && <span className="text-red-500 font-medium">{memberInvalidCount} invalid</span>}
                </div>
              </div>
              <p className="text-sm text-gray-500 mb-1">Importing for <span className="font-medium text-gray-900">{selectedPractitioner?.full_name}</span></p>
              <p className="text-xs text-gray-400 mb-4">Duplicate emails (already existing for this practitioner) will be skipped automatically.</p>

              <div className="overflow-x-auto border border-gray-100 rounded-lg mb-6">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100">
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 w-8"></th>
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">First Name</th>
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">Last Name</th>
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">Email</th>
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">Phone</th>
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">DOB</th>
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">Minor</th>
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">History</th>
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">Emergency Contact</th>
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">Referred By</th>
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 w-8"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {memberRows.map((row, idx) => (
                      <tr key={idx} className={`border-b border-gray-50 ${!row.valid ? 'bg-red-50/50' : ''}`}>
                        <td className="px-3 py-2">{row.valid ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <XCircle className="w-4 h-4 text-red-400" />}</td>
                        <td className="px-3 py-2 text-gray-900">{row.first_name || '—'}</td>
                        <td className="px-3 py-2 text-gray-900">{row.last_name || '—'}</td>
                        <td className="px-3 py-2 text-gray-600">{row.email || '—'}</td>
                        <td className="px-3 py-2 text-gray-600">{row.phone || '—'}</td>
                        <td className="px-3 py-2 text-gray-600">{row.date_of_birth || '—'}</td>
                        <td className="px-3 py-2 text-gray-600">{row.is_minor ? 'Yes' : '—'}</td>
                        <td className="px-3 py-2 text-gray-500 text-xs max-w-40 truncate" title={row.internal_notes}>{row.internal_notes || '—'}</td>
                        <td className="px-3 py-2 text-gray-500 text-xs max-w-40 truncate" title={row.ec_name}>{row.ec_name ? `${row.ec_name}${row.ec_relationship ? ` (${row.ec_relationship})` : ''}` : '—'}</td>
                        <td className="px-3 py-2 text-gray-500 text-xs max-w-40 truncate" title={row.referral_source}>{row.referral_source || row.referral_name || '—'}</td>
                        <td className="px-3 py-2">
                          {!row.valid && <span className="text-xs text-red-500">{row.error}</span>}
                          <button onClick={() => setMemberRows(prev => prev.filter((_, i) => i !== idx))} className="text-gray-300 hover:text-red-400 ml-2 text-xs">✕</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <label className="flex items-center gap-3 mb-6 cursor-pointer select-none">
                <input type="checkbox" checked={sendInvite} onChange={(e) => setSendInvite(e.target.checked)}
                  className="w-4 h-4 rounded border-gray-300 text-gray-900 focus:ring-gray-900/20" />
                <div>
                  <span className="text-sm font-medium text-gray-900 flex items-center gap-1.5"><Mail className="w-3.5 h-3.5" /> Send welcome email to imported members</span>
                  <span className="text-xs text-gray-400 block mt-0.5">Members will receive an invitation to create their account</span>
                </div>
              </label>

              <div className="flex items-center gap-3">
                <button onClick={() => { setMemberStep('upload'); setMemberRows([]) }} className="px-4 py-2.5 text-sm text-gray-600 hover:text-gray-900 transition-colors">
                  <ArrowLeft className="w-4 h-4 inline mr-1" /> Back
                </button>
                <button onClick={handleMemberImport} disabled={memberValidCount === 0}
                  className="px-6 py-2.5 bg-gray-900 text-white text-sm font-medium rounded-xl hover:bg-gray-800 transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
                  Import {memberValidCount} Member{memberValidCount !== 1 ? 's' : ''}
                </button>
              </div>
            </div>
          )}

          {/* Importing */}
          {memberStep === 'importing' && (
            <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
              <div className="animate-spin w-8 h-8 border-2 border-gray-200 border-t-gray-900 rounded-full mx-auto mb-4" />
              <p className="text-sm text-gray-600">Importing members...</p>
            </div>
          )}

          {/* Result */}
          {memberStep === 'result' && memberResult && (
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center"><CheckCircle2 className="w-5 h-5 text-emerald-600" /></div>
                <div>
                  <h2 className="text-lg font-semibold text-gray-900">Import Complete</h2>
                  <p className="text-sm text-gray-500">For <span className="font-medium text-gray-700">{selectedPractitioner?.full_name}</span></p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-4 mb-6">
                <div className="bg-emerald-50 rounded-xl p-4 text-center">
                  <div className="text-2xl font-bold text-emerald-700">{memberResult.imported}</div>
                  <div className="text-xs text-emerald-600 mt-1">Imported</div>
                </div>
                <div className="bg-amber-50 rounded-xl p-4 text-center">
                  <div className="text-2xl font-bold text-amber-700">{memberResult.skipped}</div>
                  <div className="text-xs text-amber-600 mt-1">Skipped (duplicates)</div>
                </div>
                <div className="bg-red-50 rounded-xl p-4 text-center">
                  <div className="text-2xl font-bold text-red-700">{memberResult.errors}</div>
                  <div className="text-xs text-red-600 mt-1">Errors</div>
                </div>
              </div>
              <button onClick={resetMemberImport} className="px-6 py-2.5 bg-gray-900 text-white text-sm font-medium rounded-xl hover:bg-gray-800 transition-colors">Import More</button>
            </div>
          )}
        </>
      )}

      {/* ═══════════ SESSIONS TAB ═══════════ */}
      {selectedPractitionerId && activeTab === 'sessions' && (
        <>
          {/* Match Mode Toggle */}
          {(sessionStep === 'upload' || sessionStep === 'mapping') && (
            <div className="bg-white rounded-xl border border-gray-200 p-6 mb-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-8 h-8 rounded-full bg-gray-900 text-white flex items-center justify-center text-sm font-medium">2</div>
                <h2 className="text-lg font-semibold text-gray-900">Match Sessions To</h2>
              </div>
              <div className="flex gap-2 mb-4">
                <button onClick={() => { setSessionMatchMode('email'); setSessionSelectedMemberId('') }}
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${sessionMatchMode === 'email' ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
                  By Email (CSV column)
                </button>
                <button onClick={() => setSessionMatchMode('member')}
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${sessionMatchMode === 'member' ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
                  Selected Member
                </button>
              </div>
              {sessionMatchMode === 'email' ? (
                <p className="text-xs text-gray-400">Sessions will be matched to members using the email column in your CSV.</p>
              ) : (
                <>
                  <p className="text-xs text-gray-400 mb-3">All sessions in your CSV will be assigned to the selected member. Email column not required.</p>
                  {fileMembersLoading ? (
                    <div className="text-sm text-gray-400">Loading members...</div>
                  ) : fileMembers.length === 0 ? (
                    <div className="text-sm text-gray-500">No members found for this practitioner. Import members first.</div>
                  ) : (
                    <select value={sessionSelectedMemberId} onChange={(e) => setSessionSelectedMemberId(e.target.value)}
                      className="w-full max-w-md px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900/10">
                      <option value="">Choose a member...</option>
                      {fileMembers.map(m => (
                        <option key={m.id} value={m.id}>
                          {m.first_name} {m.last_name}{m.email ? ` — ${m.email}` : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </>
              )}
            </div>
          )}

          {/* Upload */}
          {sessionStep === 'upload' && (sessionMatchMode === 'email' || sessionSelectedMemberId) && renderUploadStep(
            sessionMode, setSessionMode, sessionPasteText, setSessionPasteText, handleSessionPaste, handleSessionFile, sessionFileRef, downloadSessionTemplate,
            sessionMatchMode === 'email'
              ? 'Paste your Calendly or session export here...\n\nExample:\nemail,start_date_time,duration_minutes,session_type,session_format\njane@example.com,2025-01-15 10:00,60,follow_up,virtual'
              : 'Paste your sessions data here...\n\nExample:\nstart_date_time,duration_minutes,session_type,session_format,notes\n2025-01-15 10:00,60,follow_up,virtual,'
          )}

          {/* Mapping */}
          {sessionStep === 'mapping' && renderMappingStep(
            sessionRawHeaders, sessionColumnMapping, setSessionColumnMapping, SESSION_IMPORT_FIELDS,
            sessionMatchMode === 'email' ? ['email', 'scheduled_at'] : ['scheduled_at'], handleSessionMappingConfirm,
            () => { setSessionStep('upload'); setSessionRawHeaders([]); setSessionRawRows([]) }
          )}

          {/* Preview */}
          {sessionStep === 'preview' && (
            <div className="bg-white rounded-xl border border-gray-200 p-6 mb-6">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-gray-900 text-white flex items-center justify-center text-sm font-medium">3</div>
                  <h2 className="text-lg font-semibold text-gray-900">Preview & Import Sessions</h2>
                </div>
                <div className="flex items-center gap-4 text-sm">
                  <span className="text-emerald-600 font-medium">{sessionValidCount} valid</span>
                  {sessionInvalidCount > 0 && <span className="text-red-500 font-medium">{sessionInvalidCount} invalid</span>}
                </div>
              </div>
              <p className="text-sm text-gray-500 mb-1">
                Importing for <span className="font-medium text-gray-900">{selectedPractitioner?.full_name}</span>
                {sessionMatchMode === 'member' && sessionSelectedMemberId && (() => {
                  const m = fileMembers.find(fm => fm.id === sessionSelectedMemberId)
                  return m ? <> → patient <span className="font-medium text-gray-900">{m.first_name} {m.last_name}</span></> : null
                })()}
              </p>
              <p className="text-xs text-gray-400 mb-4">
                {sessionMatchMode === 'member'
                  ? 'All sessions will be assigned to the selected patient.'
                  : 'Sessions will be matched to members by email. Rows with no matching member will be skipped.'}
              </p>

              <div className="overflow-x-auto border border-gray-100 rounded-lg mb-6">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100">
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 w-8"></th>
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">Email</th>
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">Date & Time</th>
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 w-20">Min</th>
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">Type</th>
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">Format</th>
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">Status</th>
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">Notes</th>
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 w-8"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {sessionRows.map((row, idx) => (
                      <tr key={idx} className={`border-b border-gray-50 ${!row.valid ? 'bg-red-50/50' : ''}`}>
                        <td className="px-3 py-2">{row.valid ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <XCircle className="w-4 h-4 text-red-400" />}</td>
                        <td className="px-3 py-2 text-gray-600 text-xs">{row.email || '—'}</td>
                        <td className="px-3 py-2 text-gray-900 text-xs whitespace-nowrap">
                          {row.scheduled_at ? new Date(row.scheduled_at).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}
                        </td>
                        <td className="px-3 py-2 text-gray-600">{row.duration_minutes}</td>
                        <td className="px-3 py-2">
                          <select value={row.session_type} onChange={(e) => updateSessionRow(idx, 'session_type', e.target.value)}
                            className="px-2 py-1 rounded-md border border-gray-200 text-xs focus:outline-none focus:ring-1 focus:ring-gray-900/10">
                            {SESSION_TYPE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                          </select>
                        </td>
                        <td className="px-3 py-2">
                          <select value={row.session_format} onChange={(e) => updateSessionRow(idx, 'session_format', e.target.value)}
                            className="px-2 py-1 rounded-md border border-gray-200 text-xs focus:outline-none focus:ring-1 focus:ring-gray-900/10">
                            {SESSION_FORMAT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                          </select>
                        </td>
                        <td className="px-3 py-2">
                          <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${
                            row.status === 'completed' ? 'bg-emerald-50 text-emerald-700' :
                            row.status === 'cancelled' ? 'bg-red-50 text-red-600' :
                            row.status === 'no_show' ? 'bg-amber-50 text-amber-700' :
                            'bg-blue-50 text-blue-700'
                          }`}>
                            {row.status}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-gray-500 text-xs max-w-32 truncate" title={row.notes}>{row.notes || '—'}</td>
                        <td className="px-3 py-2">
                          {!row.valid && <span className="text-xs text-red-500">{row.error}</span>}
                          <button onClick={() => setSessionRows(prev => prev.filter((_, i) => i !== idx))} className="text-gray-300 hover:text-red-400 ml-1 text-xs">✕</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center gap-3">
                <button onClick={() => { setSessionStep('upload'); setSessionRows([]) }} className="px-4 py-2.5 text-sm text-gray-600 hover:text-gray-900 transition-colors">
                  <ArrowLeft className="w-4 h-4 inline mr-1" /> Back
                </button>
                <button onClick={handleSessionImport} disabled={sessionValidCount === 0}
                  className="px-6 py-2.5 bg-gray-900 text-white text-sm font-medium rounded-xl hover:bg-gray-800 transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
                  Import {sessionValidCount} Session{sessionValidCount !== 1 ? 's' : ''}
                </button>
              </div>
            </div>
          )}

          {/* Importing */}
          {sessionStep === 'importing' && (
            <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
              <div className="animate-spin w-8 h-8 border-2 border-gray-200 border-t-gray-900 rounded-full mx-auto mb-4" />
              <p className="text-sm text-gray-600">Importing sessions...</p>
            </div>
          )}

          {/* Result */}
          {sessionStep === 'result' && sessionResult && (
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center"><CheckCircle2 className="w-5 h-5 text-emerald-600" /></div>
                <div>
                  <h2 className="text-lg font-semibold text-gray-900">Session Import Complete</h2>
                  <p className="text-sm text-gray-500">For <span className="font-medium text-gray-700">{selectedPractitioner?.full_name}</span></p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-4 mb-6">
                <div className="bg-emerald-50 rounded-xl p-4 text-center">
                  <div className="text-2xl font-bold text-emerald-700">{sessionResult.imported}</div>
                  <div className="text-xs text-emerald-600 mt-1">Imported</div>
                </div>
                <div className="bg-amber-50 rounded-xl p-4 text-center">
                  <div className="text-2xl font-bold text-amber-700">{sessionResult.skipped}</div>
                  <div className="text-xs text-amber-600 mt-1">Skipped (no member match)</div>
                </div>
                <div className="bg-red-50 rounded-xl p-4 text-center">
                  <div className="text-2xl font-bold text-red-700">{sessionResult.errors.length}</div>
                  <div className="text-xs text-red-600 mt-1">Errors</div>
                </div>
              </div>
              {sessionResult.errors.length > 0 && (
                <div className="bg-red-50 rounded-lg p-3 mb-4 text-xs text-red-600 space-y-1">
                  {sessionResult.errors.map((err, i) => <div key={i}>{err}</div>)}
                </div>
              )}
              <button onClick={resetSessionImport} className="px-6 py-2.5 bg-gray-900 text-white text-sm font-medium rounded-xl hover:bg-gray-800 transition-colors">Import More</button>
            </div>
          )}
        </>
      )}

      {/* ═══════════ FILES TAB ═══════════ */}
      {selectedPractitionerId && activeTab === 'files' && (
        <>
          {/* Step 2: Select Member */}
          <div className="bg-white rounded-xl border border-gray-200 p-6 mb-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-8 h-8 rounded-full bg-gray-900 text-white flex items-center justify-center text-sm font-medium">2</div>
              <h2 className="text-lg font-semibold text-gray-900">Select Member</h2>
            </div>
            {fileMembersLoading ? (
              <div className="text-sm text-gray-400">Loading members...</div>
            ) : fileMembers.length === 0 ? (
              <div className="text-sm text-gray-500">No members found for this practitioner. Import members first.</div>
            ) : (
              <select value={selectedFileMemberId} onChange={(e) => { setSelectedFileMemberId(e.target.value); setFileResult(null) }}
                className="w-full max-w-md px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900/10">
                <option value="">Choose a member...</option>
                {fileMembers.map(m => (
                  <option key={m.id} value={m.id}>
                    {m.first_name} {m.last_name}{m.email ? ` — ${m.email}` : ''}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Step 3: Select Files */}
          {selectedFileMemberId && !fileUploading && !fileResult && pendingFiles.length === 0 && !zipFile && (
            <div className="bg-white rounded-xl border border-gray-200 p-6 mb-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-8 h-8 rounded-full bg-gray-900 text-white flex items-center justify-center text-sm font-medium">3</div>
                <h2 className="text-lg font-semibold text-gray-900">Select Files</h2>
              </div>
              <p className="text-sm text-gray-500 mb-4">
                Uploading for <span className="font-medium text-gray-900">{selectedFileMember?.first_name} {selectedFileMember?.last_name}</span>.
                Upload individual files or a <span className="font-medium">.zip</span> file to preserve folder structure.
              </p>

              <div
                onClick={() => filesInputRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); e.stopPropagation() }}
                onDrop={(e) => { e.preventDefault(); e.stopPropagation(); stageFiles(e.dataTransfer.files) }}
                className="border-2 border-dashed border-gray-200 rounded-xl p-12 text-center cursor-pointer hover:border-gray-400 transition-colors"
              >
                <Upload className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                <p className="text-sm text-gray-600 font-medium">Click to select or drag & drop</p>
                <p className="text-xs text-gray-400 mt-1">Any file type accepted. Upload a .zip to preserve folder structure.</p>
              </div>
              <input
                ref={filesInputRef}
                type="file"
                multiple
                accept="*/*,.zip,.rar,.7z"
                className="hidden"
                onChange={(e) => stageFiles(e.target.files)}
              />
            </div>
          )}

          {/* Step 4: Preview & Confirm — regular files */}
          {selectedFileMemberId && !fileUploading && !fileResult && pendingFiles.length > 0 && (
            <div className="bg-white rounded-xl border border-gray-200 p-6 mb-6">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-gray-900 text-white flex items-center justify-center text-sm font-medium">4</div>
                  <h2 className="text-lg font-semibold text-gray-900">Preview & Confirm</h2>
                </div>
                <span className="text-sm text-gray-500">{pendingFiles.length} file{pendingFiles.length !== 1 ? 's' : ''} selected</span>
              </div>
              <p className="text-sm text-gray-500 mb-4">
                Uploading to <span className="font-medium text-gray-900">{selectedFileMember?.first_name} {selectedFileMember?.last_name}</span>
              </p>

              <div className="border border-gray-100 rounded-lg mb-6 divide-y divide-gray-50">
                {pendingFiles.map((file, idx) => (
                  <div key={idx} className="flex items-center gap-3 px-4 py-3">
                    <div className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center flex-shrink-0">
                      <Upload className="w-4 h-4 text-gray-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-gray-900 truncate">{file.name}</p>
                      <p className="text-xs text-gray-400">{formatFileSize(file.size)}</p>
                    </div>
                    <button onClick={() => removePendingFile(idx)} className="text-gray-300 hover:text-red-400 text-xs flex-shrink-0">✕</button>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-3">
                <button onClick={() => setPendingFiles([])} className="px-4 py-2.5 text-sm text-gray-600 hover:text-gray-900 transition-colors">
                  <ArrowLeft className="w-4 h-4 inline mr-1" /> Back
                </button>
                <button onClick={confirmFileUpload} className="px-6 py-2.5 bg-gray-900 text-white text-sm font-medium rounded-xl hover:bg-gray-800 transition-colors">
                  Upload {pendingFiles.length} File{pendingFiles.length !== 1 ? 's' : ''}
                </button>
              </div>
            </div>
          )}

          {/* Step 4: Preview & Confirm — zip contents */}
          {selectedFileMemberId && !fileUploading && !fileResult && zipFile && zipPreviewEntries.length > 0 && (() => {
            const includedFiles = zipPreviewEntries.filter(e => !e.excluded && !e.isDir)
            const includedFolders = zipPreviewEntries.filter(e => !e.excluded && e.isDir)
            return (
            <div className="bg-white rounded-xl border border-gray-200 p-6 mb-6">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-gray-900 text-white flex items-center justify-center text-sm font-medium">4</div>
                  <h2 className="text-lg font-semibold text-gray-900">Preview Zip Contents</h2>
                </div>
                <span className="text-sm text-gray-500">{includedFiles.length} file{includedFiles.length !== 1 ? 's' : ''}, {includedFolders.length} folder{includedFolders.length !== 1 ? 's' : ''}</span>
              </div>
              <p className="text-sm text-gray-500 mb-1">
                Uploading to <span className="font-medium text-gray-900">{selectedFileMember?.first_name} {selectedFileMember?.last_name}</span>
              </p>
              <p className="text-xs text-gray-400 mb-4">Uncheck items to exclude them from upload.</p>

              <div className="border border-gray-100 rounded-lg mb-6 max-h-96 overflow-y-auto">
                {zipPreviewEntries.map((entry, idx) => {
                  const depth = entry.path.replace(/\/$/, '').split('/').length - 1
                  const name = entry.path.replace(/\/$/, '').split('/').pop() || entry.path
                  return (
                    <div key={idx} className={`flex items-center gap-3 px-4 py-2.5 border-b border-gray-50 ${entry.excluded ? 'opacity-40' : ''}`}
                      style={{ paddingLeft: `${16 + depth * 20}px` }}>
                      <input type="checkbox" checked={!entry.excluded} onChange={() => toggleZipEntry(idx)}
                        className="w-4 h-4 rounded border-gray-300 text-gray-900 focus:ring-gray-900/20 flex-shrink-0" />
                      <div className={`w-6 h-6 rounded flex items-center justify-center flex-shrink-0 ${entry.isDir ? 'bg-blue-50' : 'bg-gray-50'}`}>
                        {entry.isDir
                          ? <FolderUp className="w-3.5 h-3.5 text-blue-500" />
                          : <Upload className="w-3.5 h-3.5 text-gray-400" />
                        }
                      </div>
                      <span className={`text-sm truncate flex-1 ${entry.isDir ? 'font-medium text-gray-900' : 'text-gray-600'}`}>{name}</span>
                      {!entry.isDir && entry.size > 0 && (
                        <span className="text-xs text-gray-400 flex-shrink-0">{formatFileSize(entry.size)}</span>
                      )}
                    </div>
                  )
                })}
              </div>

              <div className="flex items-center gap-3">
                <button onClick={() => { setZipFile(null); setZipPreviewEntries([]) }} className="px-4 py-2.5 text-sm text-gray-600 hover:text-gray-900 transition-colors">
                  <ArrowLeft className="w-4 h-4 inline mr-1" /> Back
                </button>
                <button onClick={confirmFileUpload} disabled={includedFiles.length === 0}
                  className="px-6 py-2.5 bg-gray-900 text-white text-sm font-medium rounded-xl hover:bg-gray-800 transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
                  Upload {includedFiles.length} File{includedFiles.length !== 1 ? 's' : ''}
                </button>
              </div>
            </div>
            )
          })()}

          {/* Uploading state */}
          {fileUploading && (
            <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
              <div className="animate-spin w-8 h-8 border-2 border-gray-200 border-t-gray-900 rounded-full mx-auto mb-4" />
              <p className="text-sm text-gray-600">Uploading files...</p>
            </div>
          )}

          {/* Result */}
          {fileResult && (
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center"><CheckCircle2 className="w-5 h-5 text-emerald-600" /></div>
                <div>
                  <h2 className="text-lg font-semibold text-gray-900">Upload Complete</h2>
                  <p className="text-sm text-gray-500">For <span className="font-medium text-gray-700">{selectedFileMember?.first_name} {selectedFileMember?.last_name}</span></p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-4 mb-6">
                <div className="bg-emerald-50 rounded-xl p-4 text-center">
                  <div className="text-2xl font-bold text-emerald-700">{fileResult.uploaded}</div>
                  <div className="text-xs text-emerald-600 mt-1">Files Uploaded</div>
                </div>
                <div className="bg-blue-50 rounded-xl p-4 text-center">
                  <div className="text-2xl font-bold text-blue-700">{fileResult.folders}</div>
                  <div className="text-xs text-blue-600 mt-1">Folders Created</div>
                </div>
                <div className="bg-red-50 rounded-xl p-4 text-center">
                  <div className="text-2xl font-bold text-red-700">{fileResult.errors.length}</div>
                  <div className="text-xs text-red-600 mt-1">Errors</div>
                </div>
              </div>
              {fileResult.errors.length > 0 && (
                <div className="bg-red-50 rounded-lg p-3 mb-4 text-xs text-red-600 space-y-1">
                  {fileResult.errors.map((err, i) => <div key={i}>{err}</div>)}
                </div>
              )}
              <button onClick={() => setFileResult(null)} className="px-6 py-2.5 bg-gray-900 text-white text-sm font-medium rounded-xl hover:bg-gray-800 transition-colors">Upload More</button>
            </div>
          )}

          {/* Empty state when no member selected */}
          {!selectedFileMemberId && fileMembers.length > 0 && (
            <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
              <FolderUp className="w-12 h-12 text-gray-200 mx-auto mb-3" />
              <p className="text-sm text-gray-500">Select a member above to upload files</p>
            </div>
          )}
        </>
      )}

      {/* Empty state */}
      {!selectedPractitionerId && (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
          <Users className="w-12 h-12 text-gray-200 mx-auto mb-3" />
          <p className="text-sm text-gray-500">Select a practitioner above to start importing</p>
        </div>
      )}
    </div>
  )
}
