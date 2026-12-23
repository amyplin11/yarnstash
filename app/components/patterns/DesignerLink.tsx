'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { designerPath } from '@/lib/patterns/designer'

/**
 * A designer's name, leading to the page of their patterns. `inCard` is for
 * cards that are themselves links: an anchor can't sit inside an anchor, so
 * there it is a button that keeps the click from reaching the card.
 */
export function DesignerLink({
  designer,
  inCard = false,
  className = '',
}: {
  designer: string
  inCard?: boolean
  className?: string
}) {
  const router = useRouter()
  const cls = `underline decoration-current/30 underline-offset-4 transition-colors hover:decoration-current ${className}`

  if (!inCard) {
    return (
      <Link href={designerPath(designer)} className={cls}>
        {designer}
      </Link>
    )
  }
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        router.push(designerPath(designer))
      }}
      className={`text-left ${cls}`}
    >
      {designer}
    </button>
  )
}
