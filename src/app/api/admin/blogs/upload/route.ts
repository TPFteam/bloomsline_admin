import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server-client'
import { createMainClient } from '@/lib/supabase/main-client'

async function requireAdmin(): Promise<boolean> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return false
  const { data } = await supabase.from('admin_users').select('user_id').eq('user_id', user.id).eq('is_active', true).maybeSingle()
  return !!data
}

// Upload an image (when an admin edits a post) to care's public blog-images
// bucket. The main service-role client bypasses storage RLS.
export async function POST(request: Request) {
  try {
    if (!(await requireAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const form = await request.formData()
    const file = form.get('file') as File | null
    if (!file) return NextResponse.json({ error: 'no_file' }, { status: 400 })

    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase()
    const path = `admin-edits/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
    const main = createMainClient()
    const { error } = await main.storage.from('blog-images').upload(path, file, { contentType: file.type, upsert: true })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    const { data } = main.storage.from('blog-images').getPublicUrl(path)
    return NextResponse.json({ url: data.publicUrl })
  } catch (error) {
    console.error('admin/blogs/upload error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
