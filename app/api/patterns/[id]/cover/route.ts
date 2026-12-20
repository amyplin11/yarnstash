import { NextRequest, NextResponse } from 'next/server'
import { getRequestUser } from '@/lib/auth/require-user'
import { COVER_BUCKET } from '@/lib/patterns/cover-image'

// Long enough for the browser to fetch the image after the redirect; short
// enough that a copied link stops working soon after. The redirect itself is
// cached privately below, so a grid of cards doesn't re-sign on every render.
const SIGNED_URL_TTL_SECONDS = 600
const REDIRECT_CACHE_SECONDS = 300

/**
 * Redirects to a short-lived signed URL for a pattern's cover photo.
 *
 * Same shape as GET /api/patterns/[id]/pdf: the bucket is private, the row is
 * checked for ownership, and signing runs on the caller's own client so the
 * owner-scoped storage policy applies too. 404 when the pattern has no cover,
 * which the card treats as "show the plain card".
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const { supabase, userId } = await getRequestUser()
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { data: pattern, error: patternError } = await supabase
      .from('patterns')
      .select('id, cover_image_path')
      .eq('id', id)
      .eq('user_id', userId)
      .single()

    if (patternError || !pattern) {
      return NextResponse.json({ error: 'Pattern not found' }, { status: 404 })
    }
    if (!pattern.cover_image_path) {
      return NextResponse.json({ error: 'This pattern has no cover image' }, { status: 404 })
    }

    const { data: signed, error: signError } = await supabase.storage
      .from(COVER_BUCKET)
      .createSignedUrl(pattern.cover_image_path, SIGNED_URL_TTL_SECONDS)

    if (signError || !signed?.signedUrl) {
      console.error('Error signing cover image url:', signError)
      return NextResponse.json({ error: 'Could not open the cover image' }, { status: 500 })
    }

    const response = NextResponse.redirect(signed.signedUrl, 307)
    // Private: the redirect target is per-user. Shorter than the URL's own
    // lifetime, so a cached redirect never points at an expired link.
    response.headers.set('Cache-Control', `private, max-age=${REDIRECT_CACHE_SECONDS}`)
    return response
  } catch (error) {
    console.error('Error in GET /api/patterns/[id]/cover:', error)
    return NextResponse.json({ error: 'Failed to open cover image' }, { status: 500 })
  }
}
