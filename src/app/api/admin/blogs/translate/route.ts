import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server-client'

// Only an active admin may call the translation API.
async function requireAdmin(): Promise<boolean> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return false
  const { data } = await supabase
    .from('admin_users')
    .select('user_id')
    .eq('user_id', user.id)
    .eq('is_active', true)
    .maybeSingle()
  return !!data
}

// Our locale codes -> DeepL codes.
const TARGET: Record<string, string> = { en: 'EN-US', fr: 'FR' }
const SOURCE: Record<string, string> = { en: 'EN', fr: 'FR' }

// POST { source, target, title, excerpt, content } -> { title, excerpt, content }
// Translates original-language fields into the target language via DeepL.
// The body is HTML, so tag_handling=html keeps bold/headings/lists/links/images intact.
export async function POST(request: Request) {
  try {
    if (!(await requireAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const key = process.env.DEEPL_API_KEY
    if (!key) return NextResponse.json({ error: 'DeepL is not configured (missing DEEPL_API_KEY).' }, { status: 500 })

    const { source, target, title, excerpt, content } = await request.json() as {
      source?: string; target?: string; title?: string; excerpt?: string; content?: string
    }
    const targetLang = target ? TARGET[target] : undefined
    const sourceLang = source ? SOURCE[source] : undefined
    if (!targetLang) return NextResponse.json({ error: 'bad_request' }, { status: 400 })

    // Free-tier keys end with ":fx" and use a different host.
    const endpoint = key.trim().endsWith(':fx')
      ? 'https://api-free.deepl.com/v2/translate'
      : 'https://api.deepl.com/v2/translate'

    const translate = async (text: string | undefined, html: boolean): Promise<string> => {
      if (!text || !text.trim()) return ''
      const params = new URLSearchParams()
      params.append('text', text)
      params.append('target_lang', targetLang)
      if (sourceLang) params.append('source_lang', sourceLang)
      if (html) params.append('tag_handling', 'html')
      const r = await fetch(endpoint, {
        method: 'POST',
        headers: { Authorization: `DeepL-Auth-Key ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params,
      })
      if (!r.ok) throw new Error(`DeepL ${r.status}: ${await r.text().catch(() => '')}`)
      const j = await r.json() as { translations?: { text: string }[] }
      return j.translations?.[0]?.text || ''
    }

    const [tTitle, tExcerpt, tContent] = await Promise.all([
      translate(title, false),
      translate(excerpt, false),
      translate(content, true),
    ])

    return NextResponse.json({ title: tTitle, excerpt: tExcerpt, content: tContent })
  } catch (error) {
    console.error('admin/blogs/translate error:', error)
    return NextResponse.json({ error: 'translate_failed' }, { status: 500 })
  }
}
