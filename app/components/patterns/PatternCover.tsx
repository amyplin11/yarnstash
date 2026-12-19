'use client'

import { useState } from 'react'

/**
 * A pattern's main photo, filling the top of its card. Renders nothing when
 * the pattern has no cover, or when the image fails to load, so the card
 * falls back to its plain look rather than showing a broken image.
 *
 * The source is GET /api/patterns/[id]/cover, which redirects to a signed
 * URL in the private `pattern-images` bucket.
 */
export function PatternCover({
  pattern,
  className = 'w-full aspect-[4/3] object-cover object-[center_30%]',
  eager = false,
}: {
  pattern: { id: string; name: string; cover_image_path?: string | null }
  /**
   * Size, shape and cropping. Defaults to the cards' 4:3 frame, cropped to
   * keep the upper part (most covers are portraits of someone wearing the
   * piece, so that keeps the garment and the face in view).
   */
  className?: string
  /** Load immediately — for a photo at the top of the page, not one in a grid. */
  eager?: boolean
}) {
  const [failed, setFailed] = useState(false)
  if (!pattern.cover_image_path || failed) return null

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
