'use client'

import { tokenize, type TextPiece } from '@/lib/patterns/instruction-text'
import { bareWord } from '@/lib/patterns/reminders'

/** DOM id of the bookmarked word, for "Go to bookmark" to scroll to. */
export const BOOKMARK_ELEMENT_ID = 'pattern-bookmark'

/**
 * A piece of instruction text whose words can take the bookmark.
 *
 * While `placing` is on, every word is a button: tapping one calls `onPlace`
 * with its position in the step's full text. The bookmarked word, wherever
 * `bookmarkOffset` falls (on it or inside it), gets a ribbon and a highlight,
 * and clicking it calls `onRemove`.
 * Otherwise it renders as plain text.
 *
 * Reminders show here too: `highlights` are spans of the step's text that are
 * a pattern note (shaded), and `triggers` are words that call for one ("turn"),
 * which are picked out and carry the note as a tooltip.
 */
export function BookmarkableText({
  piece,
  placing,
  bookmarkOffset,
  onPlace,
  onRemove,
  highlights = [],
  triggers = [],
}: {
  piece: TextPiece
  placing: boolean
  /** [start, end) spans, in the step's full text, to shade as a pattern note. */
  highlights?: [number, number][]
  /** Words to pick out, each with the note it calls for. */
  triggers?: { word: string; note: string }[]
  /** The bookmark's position in this step's text, or null if it isn't in this step. */
  bookmarkOffset: number | null
  onPlace: (offset: number) => void
  onRemove: () => void
}) {
  const inPiece =
    bookmarkOffset !== null &&
    bookmarkOffset >= piece.offset &&
    bookmarkOffset < piece.offset + piece.text.length

  const pieceEnd = piece.offset + piece.text.length
  const hasHighlight = highlights.some(([a, b]) => a < pieceEnd && b > piece.offset)
  const triggerFor = (word: string) => {
    if (triggers.length === 0) return undefined
    const bare = bareWord(word)
    return triggers.find((t) => bareWord(t.word) === bare)
  }

  // Fast path: nothing to mark, shade or tap.
  if (!placing && !inPiece && !hasHighlight && !piece.text.split(/\s+/).some((w) => triggerFor(w))) {
    return <>{piece.text}</>
  }

  const tokens = tokenize(piece)
  // The word holding the bookmark: the last word starting at or before it.
  let markedIndex = -1
  if (inPiece) {
    tokens.forEach((t, i) => {
      if (t.isWord && t.offset <= bookmarkOffset!) markedIndex = i
    })
  }

  return (
    <>
      {tokens.map((t, i) => {
        const shaded = highlights.some(([a, b]) => t.offset >= a && t.offset < b)
        // Whitespace inside a note is shaded too, so the note reads as one band.
        const shade = shaded ? 'bg-honey-soft dark:bg-honey/25 box-decoration-clone' : ''
        if (!t.isWord) return shaded ? <span key={i} className={shade}>{t.text}</span> : t.text
        const trigger = triggerFor(t.text)
        const pick = trigger
          ? 'font-semibold text-honey underline decoration-honey/50 decoration-dotted decoration-2 underline-offset-4'
          : ''
        const marked = i === markedIndex
        if (placing) {
          return (
            <button
              key={i}
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onPlace(t.offset)
              }}
              aria-label={`Bookmark at "${t.text}"`}
              className={`inline rounded px-0.5 -mx-0.5 align-baseline text-inherit transition-colors hover:bg-bookmark-soft hover:text-bookmark-deep focus:outline-none focus-visible:ring-2 focus-visible:ring-bookmark ${
                marked ? 'bg-bookmark-soft' : shade
              } ${pick}`}
            >
              {t.text}
            </button>
          )
        }
        if (marked) {
          return (
            <mark
              key={i}
              id={BOOKMARK_ELEMENT_ID}
              className="scroll-mt-24 bg-transparent text-inherit"
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onRemove()
                }}
                title="Remove bookmark"
                aria-label={`Bookmark at "${t.text}". Remove bookmark`}
                className={`group/mark inline cursor-pointer rounded-md bg-bookmark-soft px-1 py-0.5 align-baseline font-medium text-bookmark-deep transition-colors hover:bg-clay-soft hover:text-clay focus:outline-none focus-visible:ring-2 focus-visible:ring-bookmark ${pick}`}
              >
                <BookmarkIcon className="mr-1 inline-block h-[0.95em] w-[0.95em] -translate-y-px align-middle text-bookmark group-hover/mark:text-clay" />
                {t.text}
              </button>
            </mark>
          )
        }
        if (shaded || trigger) {
          return (
            <span key={i} className={`${shade} ${pick}`} title={trigger?.note}>
              {t.text}
            </span>
          )
        }
        return t.text
      })}
    </>
  )
}

export function BookmarkIcon({ className = '', filled = true }: { className?: string; filled?: boolean }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={2}
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1z" />
    </svg>
  )
}
