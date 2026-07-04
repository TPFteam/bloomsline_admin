import { redirect } from 'next/navigation'

// Consolidated into the Studio page (Blogs · Videos · Reviews tabs).
export default function ReviewsRedirect() {
  redirect('/studio?tab=reviews')
}
