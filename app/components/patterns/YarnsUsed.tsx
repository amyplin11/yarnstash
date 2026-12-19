'use client'

import { useId, useState } from 'react'
import type { NotePart } from '@/lib/patterns/note-parts'
import { UsedNote, type UsedHints } from './UsedNote'
import type { PatternNotesApi } from './usePatternNotes'

export interface YarnSlot {
  /** The material's note part (target kind `material`). */
  part: NotePart
  /** How the pattern names it: "Main Color: Isager Yarn Eco Soft". */
  label: string
  hints?: UsedHints
}

/**
 * The knitter's side of the Materials card, laid out like Gauge and Needles:
 * the yarns already recorded as saved boxes, then one "Add the yarn you used"
 * button rather than one per yarn the pattern lists (a pattern with
 * alternatives can list five). The form asks which of the pattern's yarns it
 * stands in for.
 *
 * Each yarn is still its own note on its own material, so the notes panel,
 * All notes and other sizes see them exactly as before.
 */
export function YarnsUsed({
  slots,
  notes,
  anchorId,
}: {
  slots: YarnSlot[]
  notes: PatternNotesApi
  /** DOM id for a part's note, so the notes panel can scroll to it. */
  anchorId: (partKey: string) => string
}) {
  const [adding, setAdding] = useState<string | null>(null)
  const pickerId = useId()

  if (notes.loading) return null

  const recorded = slots.filter((s) => notes.mine(s.part.key))
  const open = slots.filter((s) => !notes.mine(s.part.key))
  const addingSlot = adding ? slots.find((s) => s.part.key === adding) : undefined

  return (
    <div className="space-y-3">
      {recorded.map((slot) => (
        <div key={slot.part.key} id={anchorId(slot.part.key)} className="scroll-mt-8 rounded-xl">
          {slots.length > 1 && (
            <p className="mb-1.5 text-xs font-medium text-foreground/55">For {slot.label}</p>
          )}
          <UsedNote
            notes={notes}
            kind="yarn"
            target={slot.part.target}
            partKey={slot.part.key}
            partLabel={slot.part.label}
            hints={slot.hints}
          />
        </div>
      ))}

      {addingSlot ? (
        <UsedNote
          // Remount when the picker switches yarn, so the form picks up that
          // yarn's placeholders.
          key={addingSlot.part.key}
          notes={notes}
          kind="yarn"
          target={addingSlot.part.target}
          partKey={addingSlot.part.key}
          partLabel={addingSlot.part.label}
          hints={addingSlot.hints}
          showOthers={false}
          hideAdd
          startOpen
          onDone={() => setAdding(null)}
          formHeader={
            open.length > 1 ? (
              <div>
                <label htmlFor={pickerId} className="block text-xs font-medium text-foreground/60 mb-1">
                  In place of
                </label>
                <select
                  id={pickerId}
                  value={addingSlot.part.key}
                  onChange={(e) => setAdding(e.target.value)}
                  className="w-full rounded-lg border border-foreground/15 bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-terracotta/40 focus:border-terracotta/50"
                >
                  {open.map((s) => (
                    <option key={s.part.key} value={s.part.key}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : slots.length > 1 ? (
              <p className="text-xs text-foreground/55">In place of {addingSlot.label}</p>
            ) : null
          }
        />
      ) : (
        open.length > 0 && (
          <button
            type="button"
            onClick={() => setAdding(open[0].part.key)}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-terracotta/45 px-3 py-2.5 text-sm font-medium text-terracotta hover:bg-terracotta-soft/40 hover:border-terracotta transition-colors"
          >
            <span aria-hidden="true" className="text-base leading-none">+</span>
            {recorded.length > 0 ? 'Add another yarn you used' : 'Add the yarn you used'}
          </button>
        )
      )}
    </div>
  )
}
