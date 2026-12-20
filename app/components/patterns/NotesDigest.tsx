'use client'

import { useState, type ReactNode } from 'react'
import type { NotePart } from '@/lib/patterns/note-parts'
import type { PatternNotesApi } from './usePatternNotes'

/**
 * Every note written for the size being knit, in the order the pattern reads,
 * for the overview's notes panel. Each note is the same editor the part has
 * on the page (rendered by `renderNote`), so the needles and yarn forms can
 * be changed right here; the part's name jumps to it on the page.
 *
 * The whole-pattern note is left out; the panel shows that one above.
 */
export function NotesDigest({
  parts,
  notes,
  onJump,
  renderNote,
}: {
  parts: NotePart[]
  notes: PatternNotesApi
  onJump: (part: NotePart) => void
  renderNote: (part: NotePart) => ReactNode
}) {
  // A part stays listed once it has shown up here, so clearing a note's text
  // in the panel doesn't pull the field out from under the cursor. Updated
  // while rendering (React's "adjust state on prop change" pattern).
  const [kept, setKept] = useState<Set<string>>(() => new Set())
  const newlyNoted = parts.filter(
    (part) => part.group !== 'pattern' && notes.mine(part.key) && !kept.has(part.key)
  )
  if (newlyNoted.length > 0) {
    setKept(new Set([...kept, ...newlyNoted.map((p) => p.key)]))
  }

  const rows = parts.filter(
    (part) => part.group !== 'pattern' && (notes.mine(part.key) || kept.has(part.key))
  )
  if (rows.length === 0) return null

  return (
    // Capped so a long list scrolls inside the panel instead of pushing the
    // counters below it out of the sticky column.
    <ul className="-mr-2 max-h-[28rem] space-y-4 overflow-y-auto pr-2">
      {rows.map((part) => (
        <li key={part.key}>
          <button
            type="button"
            onClick={() => onJump(part)}
            title="Show on the page"
            className="mb-1.5 inline-flex max-w-full items-center gap-1 text-xs font-medium text-foreground/55 hover:text-terracotta transition-colors"
          >
            <span className="truncate">{part.label}</span>
            <span aria-hidden="true">↗</span>
          </button>
          {renderNote(part)}
        </li>
      ))}
    </ul>
  )
}
