import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server-client'

export const dynamic = 'force-dynamic'

function generateStoragePath(memberId: string, fileName: string): string {
  const ext = fileName.split('.').pop() || 'bin'
  const random = Math.random().toString(36).substring(2, 8)
  return `${memberId}/${Date.now()}_${random}.${ext}`
}

function getMimeType(fileName: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase() || ''
  const mimeMap: Record<string, string> = {
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    svg: 'image/svg+xml',
    txt: 'text/plain',
    csv: 'text/csv',
    mp4: 'video/mp4',
    mp3: 'audio/mpeg',
  }
  return mimeMap[ext] || 'application/octet-stream'
}

export async function POST(request: NextRequest) {
  try {
    const contentType = request.headers.get('content-type') || ''

    const adminClient = createAdminClient()

    // JSON mode: create folder
    if (contentType.includes('application/json')) {
      const { practitioner_id, member_id, create_folder, folder_name, parent_folder_id } = await request.json()

      if (!practitioner_id || !member_id || !create_folder || !folder_name) {
        return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
      }

      const { data: folder, error } = await adminClient
        .from('member_files')
        .insert({
          member_id,
          practitioner_id,
          file_name: folder_name,
          is_folder: true,
          parent_folder_id: parent_folder_id || null,
          file_type: '',
          storage_path: '',
          category: 'general',
        })
        .select('id')
        .single()

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 })
      }

      return NextResponse.json({ folder_id: folder.id })
    }

    // FormData mode: upload file
    const formData = await request.formData()
    const practitionerId = formData.get('practitioner_id') as string
    const memberId = formData.get('member_id') as string
    const fileName = formData.get('file_name') as string | null
    const parentFolderId = formData.get('parent_folder_id') as string | null
    const file = formData.get('files') as File

    if (!practitionerId || !memberId || !file) {
      return NextResponse.json({ error: 'practitioner_id, member_id, and file required' }, { status: 400 })
    }

    const name = fileName || file.name
    const buffer = Buffer.from(await file.arrayBuffer())
    const storagePath = generateStoragePath(memberId, name)
    const detectedType = getMimeType(name)
    const fileType = (file.type && file.type !== 'application/octet-stream') ? file.type : detectedType

    const { error: uploadError } = await adminClient.storage
      .from('member-files')
      .upload(storagePath, buffer, { contentType: fileType, upsert: false, cacheControl: '3600' })

    if (uploadError) {
      return NextResponse.json({ error: uploadError.message }, { status: 500 })
    }

    const { error: dbError } = await adminClient
      .from('member_files')
      .insert({
        member_id: memberId,
        practitioner_id: practitionerId,
        file_name: name,
        file_type: fileType,
        file_size: buffer.length,
        storage_path: storagePath,
        is_folder: false,
        parent_folder_id: parentFolderId || null,
        category: 'general',
      })

    if (dbError) {
      // Clean up storage if db insert fails
      await adminClient.storage.from('member-files').remove([storagePath])
      return NextResponse.json({ error: dbError.message }, { status: 500 })
    }

    return NextResponse.json({ uploaded: 1, folders: 0, errors: [] })
  } catch (error) {
    console.error('Error uploading files:', error)
    const message = error instanceof Error ? error.message : 'Internal server error'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
