'use client'

import { useState } from 'react'
import { PatternDoodle } from './PatternDoodle'

/**
 * A pattern's main photo, filling the top of its card. With no cover, or one
 * that fails to load, `doodle` draws the kind of thing the pattern makes in its
 * place; without it nothing renders.
 *
 * The source is GET /api/patterns/[id]/cover, which redirects to a signed
 * URL in the private `pattern-images` bucket.
 */
export function PatternCover({
  pattern,
  className = 'w-full aspect-[4/3] object-cover object-[center_30%]',
  eager = false,
  doodle = false,
}: {
  pattern: { id: string; name: string; pattern_type?: string; cover_image_path?: string | null }
  /**
   * Size, shape and cropping. Defaults to the cards' 4:3 frame, cropped to
   * keep the upper part (most covers are portraits of someone wearing the
   * piece, so that keeps the garment and the face in view).
   */
  className?: string
  /** Load immediately — for a photo at the top of the page, not one in a grid. */
  eager?: boolean
  /** Draw a placeholder when there is no photo, for cards in a grid. */
  doodle?: boolean
}) {
  const [failed, setFailed] = useState(false)
  if (!pattern.cover_image_path || failed) {
    return doodle ? <PatternDoodle type={pattern.pattern_type} name={pattern.name} /> : null
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- a redirect to a signed URL; next/image would need the storage host whitelisted and gains nothing for one size
    <img
      src={`/api/patterns/${pattern.id}/cover`}
      alt={`${pattern.name}, finished`}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailed(true)}
      className={`block bg-foreground/5 ${className}`}
    />
  )
}
