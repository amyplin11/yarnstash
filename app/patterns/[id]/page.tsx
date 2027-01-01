'use client'

import { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef, use } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useAuth } from '@/lib/auth/AuthContext'
import { Card } from '@/app/components/ui/Card'
import { Badge } from '@/app/components/ui/Badge'
import { Button } from '@/app/components/ui/Button'
import { ArrowRightIcon, CheckIcon } from '@/app/components/ui/icons'
import { useDialog } from '@/app/components/ui/DialogProvider'
import { StitchCounters } from '@/app/components/patterns/StitchCounters'
import { PatternCover } from '@/app/components/patterns/PatternCover'
import { PatternImages } from '@/app/components/patterns/PatternImages'
import { PartNote, NoteIcon } from '@/app/components/patterns/PartNote'
import type { UsedHints } from '@/app/components/patterns/UsedNote'
import { AllNotesView } from '@/app/components/patterns/AllNotesView'
import { NotesDigest } from '@/app/components/patterns/NotesDigest'
import { YarnsUsed } from '@/app/components/patterns/YarnsUsed'
import { BookmarkableText, BookmarkIcon, BOOKMARK_ELEMENT_ID } from '@/app/components/patterns/BookmarkableText'
import { DesignerLink } from '@/app/components/patterns/DesignerLink'
import { StepProgress } from '@/app/components/patterns/StepProgress'
import { ReminderCallout } from '@/app/components/patterns/Reminders'
import { appliesToSection, findSpan, parseReminders, reminderSpans, remindersForStep } from '@/lib/patterns/reminders'
import { celebrate } from '@/lib/celebrate'
import { layoutInstruction } from '@/lib/patterns/instruction-text'
import { usePatternNotes } from '@/app/components/patterns/usePatternNotes'
import { listNoteParts, type NotePart } from '@/lib/patterns/note-parts'
import type { NotesContent, ChartContent, StitchPatternContent, SchematicContent } from '@/lib/types/pattern'

interface Instruction {
  id: string
  step_number: number
  instruction_text: string
  row_start?: number
  row_end?: number
  is_repeat?: boolean
  repeat_count?: string
  is_setup_row?: boolean
  is_decrease_row?: boolean
  is_increase_row?: boolean
  notes?: string
  size_variations?: Record<string, string>
}

interface Section {
  id: string
  section_name: string
  section_order: number
  description?: string
  section_type?: string
  content?: unknown
  instructions: Instruction[]
}

interface WipData {
  id: string
  current_section_id?: string
  current_instruction_id?: string
  completed_instructions?: string[]
  row_counter?: number
  selected_size?: string
  last_worked_at?: string
  /** Set once the pattern is marked done (see /api/patterns/[id]/done). */
  completed_at?: string | null
  /** The one bookmark: a word in a step's text (see /api/patterns/[id]/bookmark). */
  bookmark_instruction_id?: string | null
  bookmark_offset?: number | null
}

interface PatternData {
  pattern: {
    id: string
    name: string
    designer?: string
    difficulty?: string
    pattern_type?: string
    pdf_url?: string
    storage_path?: string
    pdf_filename?: string
    notes?: string
    created_at: string
    /** The size the extraction was run for, or null if it covered every size. */
    selected_size?: string | null
  }
  details: {
    sizes?: string[]
    finished_measurements?: Record<string, Record<string, string>>
    gauge_stitches?: number
    gauge_rows?: number
    gauge_needle_size?: string
    gauge_notes?: string
    needles?: Array<{ size: string; type: string; length?: string }>
    notions?: string[]
    abbreviations?: Record<string, string>
    construction_method?: string
    stitch_techniques?: string[]
    /** Notes to keep in mind across steps; parsed by parseReminders. */
    reminders?: unknown
  } | null
  materials: Array<{
    id: string
    yarn_weight?: string
    yarn_name?: string
    yarn_brand?: string
    yardage_needed?: number
    grams_needed?: number
    skeins_needed?: Record<string, number>
    color_name?: string
  }>
  sections: Section[]
  wip: WipData | null
}

interface FlatStep {
  sectionId: string
  sectionName: string
  instruction: Instruction
  globalIndex: number
}

const difficultyVariant: Record<string, 'success' | 'info' | 'warning' | 'frogged'> = {
  beginner: 'success',
  easy: 'info',
  intermediate: 'warning',
  advanced: 'frogged',
}

/** Step-by-step offers Mark done on this many steps at the end. */
const MARK_DONE_STEPS = 3

function PatternDetailPageInner({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { user, loading: authLoading } = useAuth()
  const router = useRouter()
  const { confirm, notify } = useDialog()
  const [data, setData] = useState<PatternData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [savingDone, setSavingDone] = useState(false)
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set())
  const [followMode, setFollowMode] = useState(false)
  const [currentStepIndex, setCurrentStepIndex] = useState(0)
  // "Tap a word" mode for placing the bookmark, on the overview or a step.
  const [placingBookmark, setPlacingBookmark] = useState(false)
  // Where the bookmark just was, for a few seconds after removing it, for Undo.
  const [removedBookmark, setRemovedBookmark] = useState<{ instructionId: string; offset: number } | null>(null)
  // The removal being saved, so an Undo is saved after it and not before.
  const bookmarkRemovalRef = useRef<Promise<void>>(Promise.resolve())
  const [bookmarkError, setBookmarkError] = useState<string | null>(null)
  const [flatSteps, setFlatSteps] = useState<FlatStep[]>([])
  const [selectedSize, setSelectedSize] = useState<string | null>(null)
  const [showSizePicker, setShowSizePicker] = useState(false)
  const [notesView, setNotesView] = useState(false)
  const [showTags, setShowTags] = useState(false)
  // Which way the last step change went, so the new step slides in from there.
  const [stepFrom, setStepFrom] = useState<'above' | 'below' | null>(null)
  const steppedAtRef = useRef(0)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Notes are kept per size: the one being knit is the one they're written for.
  const patternNotes = usePatternNotes(id, selectedSize)
  const noteParts = useMemo(() => (data ? listNoteParts(data) : []), [data])
  // Look a part up by what it's attached to: a row id, or 'gauge' / 'needles' /
  // 'notions' / 'pattern' for the blocks without one.
  const partsByTarget = useMemo(() => {
    const map = new Map<string, NotePart>()
    for (const part of noteParts) {
      const t = part.target
      map.set(t.kind === 'pattern' ? 'pattern' : t.kind === 'anchor' ? t.anchor : t.id, part)
    }
    return map
  }, [noteParts])
  const noteFor = (
    targetKey: string,
    extra?: { className?: string; addLabel?: string; addBlock?: boolean; usedHints?: UsedHints }
  ) => {
    const part = partsByTarget.get(targetKey)
    if (!part) return null
    return (
      // The id is what the notes panel scrolls to (see jumpToNote).
      <div id={noteAnchorId(part.key)} className="scroll-mt-8 rounded-xl">
        <PartNote
          notes={patternNotes}
          target={part.target}
          partKey={part.key}
          partLabel={part.label}
          className={extra?.className}
          addLabel={extra?.addLabel}
          addBlock={extra?.addBlock}
          usedHints={extra?.usedHints}
        />
      </div>
    )
  }

  // Scroll from the notes panel to a part's note. A step's note only renders
  // while its section is open, so open the section first and scroll once it
  // has rendered.
  const jumpToNote = (part: NotePart) => {
    if (part.sectionId) {
      setExpandedSections((prev) => (prev.has(part.sectionId!) ? prev : new Set(prev).add(part.sectionId!)))
    }
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const el = document.getElementById(noteAnchorId(part.key))
        if (!el) return
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        el.animate(
          [{ backgroundColor: 'rgb(196 98 63 / 0.16)' }, { backgroundColor: 'transparent' }],
          { duration: 1600, easing: 'ease-out' }
        )
      })
    )
  }

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/auth/login')
    }
  }, [user, authLoading, router])

  useEffect(() => {
    if (user && id) {
      fetchPattern()
    }
  }, [user, id])

  // Build flattened step list when data loads
  useEffect(() => {
    if (!data) return
    const steps: FlatStep[] = []
    let globalIndex = 0
    for (const section of data.sections) {
      const sectionType = section.section_type || 'written_instructions'
      if (sectionType === 'written_instructions' && section.instructions.length > 0) {
        for (const instruction of section.instructions) {
          steps.push({
            sectionId: section.id,
            sectionName: section.section_name,
            instruction,
            globalIndex,
          })
          globalIndex++
        }
      }
    }
    setFlatSteps(steps)

    // If there's saved wip, find the matching step index
    if (data.wip?.current_instruction_id && steps.length > 0) {
      const savedIndex = steps.findIndex(
        (s) => s.instruction.id === data.wip!.current_instruction_id
      )
      if (savedIndex >= 0) {
        setCurrentStepIndex(savedIndex)
      }
    }
  }, [data])

  const fetchPattern = async () => {
    try {
      const response = await fetch(`/api/patterns/${id}`)
      if (!response.ok) {
        if (response.status === 404) throw new Error('Pattern not found')
        throw new Error('Failed to fetch pattern')
      }
      const result = await response.json()
      setData(result)
      // The size the extraction ran for wins: its values are baked into every
      // instruction_text, so a saved WIP size must not contradict them.
      if (result.pattern?.selected_size) {
        setSelectedSize(result.pattern.selected_size)
      } else if (result.wip?.selected_size) {
        setSelectedSize(result.wip.selected_size)
      }
      if (result.sections?.length > 0) {
        setExpandedSections(new Set([result.sections[0].id]))
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load pattern')
    } finally {
      setLoading(false)
    }
  }

  // Auto-save progress (debounced)
  const saveProgress = useCallback(
    (stepIndex: number) => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
      saveTimerRef.current = setTimeout(async () => {
        if (!flatSteps[stepIndex]) return
        const step = flatSteps[stepIndex]
        try {
          await fetch(`/api/patterns/${id}/wip`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              current_section_id: step.sectionId,
              current_instruction_id: step.instruction.id,
              selected_size: selectedSize,
            }),
          })
        } catch (err) {
          console.error('Failed to save progress:', err)
        }
      }, 500)
    },
    [flatSteps, id, selectedSize]
  )

  const goToStep = useCallback(
    (index: number) => {
      if (index < 0 || index >= flatSteps.length) return
      steppedAtRef.current = Date.now()
      setStepFrom(index > currentStepIndex ? 'below' : 'above')
      setCurrentStepIndex(index)
      saveProgress(index)
      // Keep the loaded progress row in step with where you are, so Continue
      // and its "Step N of M" line are right after going back to the overview.
      const step = flatSteps[index]
      setData((prev) =>
        prev
          ? {
              ...prev,
              wip: {
                ...(prev.wip ?? { id: '' }),
                current_instruction_id: step.instruction.id,
                current_section_id: step.sectionId,
              },
            }
          : prev
      )
    },
    [flatSteps, saveProgress, currentStepIndex]
  )

  // Arrow keys in step-by-step: left/right are Previous/Next. Up/down are too,
  // once a step too long for the screen has been scrolled to that end.
  const stepScrollRef = useRef<HTMLDivElement>(null)
  const attachStepScroll = useCallback((element: HTMLDivElement | null) => {
    stepScrollRef.current = element
    return element ? trackOverflow(element) : undefined
  }, [])
  // Each step starts at its top, however far the last one was scrolled.
  useLayoutEffect(() => {
    stepScrollRef.current?.scrollTo(0, 0)
  }, [currentStepIndex])
  useEffect(() => {
    if (!followMode || notesView) return
    const onKey = (e: KeyboardEvent) => {
      // defaultPrevented: the timeline handles its own arrows when focused.
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select, dialog, [contenteditable="true"]')) return

      const vertical = e.key === 'ArrowUp' || e.key === 'ArrowDown'
      const delta =
        e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
      if (!delta) return
      e.preventDefault()

      const scroller = stepScrollRef.current
      if (vertical && scroller) {
        const left =
          delta > 0 ? scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop : scroller.scrollTop
        if (left > 1) {
          scroller.scrollBy({ top: delta * 80 })
          return
        }
      }
      // A held key scrolls, but shouldn't race through the steps.
      if (e.repeat) return
      goToStep(currentStepIndex + delta)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [followMode, notesView, goToStep, currentStepIndex])

  const enterFollowMode = useCallback(() => {
    if (data?.wip?.current_instruction_id && flatSteps.length > 0) {
      const savedIndex = flatSteps.findIndex(
        (s) => s.instruction.id === data.wip!.current_instruction_id
      )
      if (savedIndex >= 0) {
        setCurrentStepIndex(savedIndex)
      }
    }
    // A pattern extracted for one size has no size_variations to filter, so
    // there is nothing to choose — go straight to following it.
    const bakedSize = data?.pattern?.selected_size ?? null
    if (bakedSize) {
      setSelectedSize(bakedSize)
      setFollowMode(true)
      return
    }
    // Otherwise the extraction covered every size and the choice is real.
    const hasSizes = data?.details?.sizes && data.details.sizes.length > 0
    if (hasSizes && !selectedSize) {
      setShowSizePicker(true)
      return
    }
    setFollowMode(true)
  }, [data, flatSteps, selectedSize])

  // Get the instruction text for the user's selected size
  const textForSize = (instr: Instruction): string => {
    if (selectedSize && instr.size_variations?.[selectedSize]) {
      return instr.size_variations[selectedSize]
    }
    return instr.instruction_text
  }

  // Split grouped instruction text into lead paragraph + numbered sub-steps
  // Render a step's text. Words become tappable while placing the bookmark,
  // and the bookmarked word carries a ribbon; layoutInstruction keeps each
  // piece's position in the full text so the bookmark lands on the same word.
  // Notes the pattern wants kept in mind beyond the step they're written in.
  const reminders = parseReminders(data?.details?.reminders)

  const renderInstructionText = (text: string, instrId: string, sectionName: string, large?: boolean) => {
    const layout = layoutInstruction(text)
    // A note written in this step is shaded; a word that calls for one of this
    // section's notes ("turn") is picked out, with the note as its tooltip.
    const highlights = reminderSpans(text, reminders)
    const triggers = reminders
      .filter((r) => r.trigger && appliesToSection(r, sectionName))
      .map((r) => ({ word: r.trigger!, note: r.text }))
    const bookmarkOffset =
      data?.wip?.bookmark_instruction_id === instrId ? (data.wip.bookmark_offset ?? 0) : null
    const words = (piece: { text: string; offset: number }) => (
      <BookmarkableText
        piece={piece}
        placing={placingBookmark}
        bookmarkOffset={bookmarkOffset}
        onPlace={(offset) => placeBookmark(instrId, offset)}
        onRemove={removeBookmark}
        highlights={highlights}
        triggers={triggers}
      />
    )

    if (layout.kind === 'plain') {
      const cls = large
        ? 'text-2xl leading-relaxed text-foreground whitespace-pre-wrap'
        : 'text-sm text-foreground whitespace-pre-wrap'
      return <p className={cls}>{words(layout.body)}</p>
    }

    const textCls = large ? 'text-2xl leading-relaxed text-foreground' : 'text-sm text-foreground'
    const listCls = large
      ? 'list-decimal list-inside space-y-2 mt-2 text-xl leading-relaxed text-foreground'
      : 'list-decimal list-inside space-y-1 mt-1 text-sm text-foreground'

    return (
      <>
        {layout.lead && <p className={textCls}>{words(layout.lead)}</p>}
        <ol className={listCls}>
          {layout.rows.map((row, i) => (
            <li key={i}>
              {row.label && <span className="font-medium">{row.label}: </span>}
              {words(row.body)}
            </li>
          ))}
        </ol>
      </>
    )
  }

  // ─── Bookmark ───
  const bookmarkStep = data?.wip?.bookmark_instruction_id
    ? flatSteps.find((s) => s.instruction.id === data.wip!.bookmark_instruction_id)
    : undefined

  const applyWip = (wip: WipData | null) =>
    setData((prev) => (prev ? { ...prev, wip } : prev))

  // Place (or move) the bookmark on a word. Also moves your place to that
  // step, so Continue opens step-by-step there. Optimistic; rolled back if
  // the save fails. Undoing a removal puts only the bookmark back: your place
  // may have been elsewhere all along.
  const placeBookmark = (instructionId: string, offset: number, { keepPlace = false } = {}) => {
    const step = flatSteps.find((s) => s.instruction.id === instructionId)
    const before = data?.wip ?? null
    setPlacingBookmark(false)
    setBookmarkError(null)
    setRemovedBookmark(null)
    applyWip({
      ...(before ?? { id: '' }),
      bookmark_instruction_id: instructionId,
      bookmark_offset: offset,
      ...(keepPlace
        ? {}
        : {
            current_instruction_id: instructionId,
            current_section_id: step?.sectionId ?? before?.current_section_id,
          }),
    })
    if (step && !keepPlace) setCurrentStepIndex(step.globalIndex)
    bookmarkRemovalRef.current
      .then(() =>
        fetch(`/api/patterns/${id}/bookmark`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ instruction_id: instructionId, offset, keep_place: keepPlace }),
        })
      )
      .then(async (res) => {
        if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? 'Could not save the bookmark')
        const { wip } = await res.json()
        if (wip) applyWip(wip)
      })
      .catch((err) => {
        applyWip(before)
        setBookmarkError(err instanceof Error ? err.message : 'Could not save the bookmark')
      })
  }

  const removeBookmark = () => {
    const before = data?.wip ?? null
    setPlacingBookmark(false)
    setBookmarkError(null)
    if (before) applyWip({ ...before, bookmark_instruction_id: null, bookmark_offset: null })
    if (before?.bookmark_instruction_id) {
      setRemovedBookmark({
        instructionId: before.bookmark_instruction_id,
        offset: before.bookmark_offset ?? 0,
      })
    }
    bookmarkRemovalRef.current = fetch(`/api/patterns/${id}/bookmark`, { method: 'DELETE' })
      .then((res) => {
        if (!res.ok) throw new Error('Could not remove the bookmark')
      })
      .catch((err) => {
        setRemovedBookmark(null)
        applyWip(before)
        setBookmarkError(err instanceof Error ? err.message : 'Could not remove the bookmark')
      })
  }

  useEffect(() => {
    if (!removedBookmark) return
    const timer = setTimeout(() => setRemovedBookmark(null), 8000)
    return () => clearTimeout(timer)
  }, [removedBookmark])

  // Bring the bookmarked word into view: in step-by-step, go to its step;
  // on the overview, open its section first.
  const goToBookmark = () => {
    if (!bookmarkStep) return
    if (followMode) {
      goToStep(bookmarkStep.globalIndex)
    } else {
      setExpandedSections((prev) =>
        prev.has(bookmarkStep.sectionId) ? prev : new Set(prev).add(bookmarkStep.sectionId)
      )
    }
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        document.getElementById(BOOKMARK_ELEMENT_ID)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      )
    )
  }

  useEffect(() => {
    if (!placingBookmark) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPlacingBookmark(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [placingBookmark])

  // Shown while placing the bookmark, after removing it, and for a failed save. The overview
  // floats it over the page; step-by-step gives it a row above the controls so
  // it never covers Previous and Next.
  const bookmarkBar = (position: string) =>
    placingBookmark || bookmarkError || removedBookmark ? (
      <div
        role="status"
        className={`flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-ink px-5 py-3 text-sm text-parchment shadow-xl ${position}`}
      >
        {placingBookmark ? (
          <>
            <BookmarkIcon className="h-4 w-4 shrink-0 text-bookmark-soft" />
            <span className="flex-1">Tap a word in the pattern to put your bookmark there.</span>
            {data?.wip?.bookmark_instruction_id && (
              <button type="button" onClick={removeBookmark} className="text-parchment/70 hover:text-parchment underline-offset-2 hover:underline">
                Remove bookmark
              </button>
            )}
            <button
              type="button"
              onClick={() => setPlacingBookmark(false)}
              className="rounded-full bg-parchment/15 px-3 py-1 font-medium hover:bg-parchment/25"
            >
              Cancel
            </button>
          </>
        ) : removedBookmark && !bookmarkError ? (
          <>
            <span className="flex-1">Bookmark removed.</span>
            <button
              type="button"
              onClick={() =>
                placeBookmark(removedBookmark.instructionId, removedBookmark.offset, { keepPlace: true })
              }
              className="rounded-full bg-parchment/15 px-3 py-1 font-medium hover:bg-parchment/25"
            >
              Undo
            </button>
          </>
        ) : (
          <>
            <span className="flex-1">{bookmarkError}</span>
            <button
              type="button"
              onClick={() => setBookmarkError(null)}
              className="rounded-full bg-parchment/15 px-3 py-1 font-medium hover:bg-parchment/25"
            >
              Dismiss
            </button>
          </>
        )}
      </div>
    ) : null

  const bookmarkLabel = placingBookmark
    ? 'Tap a word…'
    : data?.wip?.bookmark_instruction_id
      ? 'Move bookmark'
      : 'Bookmark'
  const toggleBookmarkPlacing = () => {
    setBookmarkError(null)
    setRemovedBookmark(null)
    setPlacingBookmark((v) => !v)
  }

  // The toggle that starts (or cancels) placing the bookmark.
  const bookmarkButton = (className: string) => (
    <button
      type="button"
      onClick={toggleBookmarkPlacing}
      aria-pressed={placingBookmark}
      className={`items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
        placingBookmark
          ? 'border-bookmark bg-bookmark text-white'
          : 'border-bookmark/50 bg-surface text-bookmark-deep hover:bg-bookmark-soft'
      } ${className}`}
    >
      <BookmarkIcon className="h-4 w-4" filled={Boolean(data?.wip?.bookmark_instruction_id)} />
      {bookmarkLabel}
    </button>
  )

  const handleSizeSelect = useCallback(
    (size: string | null) => {
      setSelectedSize(size)
      // Persist to WIP (fire-and-forget)
      fetch(`/api/patterns/${id}/wip`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selected_size: size }),
      }).catch((err) => console.error('Failed to save size:', err))
    },
    [id]
  )

  // Mark the pattern done, or not done after all. Finishing from step-by-step
  // returns to the overview, which says so.
  const markDone = async (done: boolean) => {
    setSavingDone(true)
    try {
      const res = await fetch(`/api/patterns/${id}/done`, { method: done ? 'PUT' : 'DELETE' })
      const result = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(result.error)
      const completedAt: string | null = result.wip?.completed_at ?? null
      setData((prev) =>
        prev ? { ...prev, wip: { ...(prev.wip ?? { id: '' }), completed_at: completedAt } } : prev
      )
      if (done) {
        celebrate()
        if (followMode) {
          setFollowMode(false)
          window.scrollTo(0, 0)
        }
      }
    } catch (err) {
      notify({
        title: done ? 'Couldn’t mark this as done' : 'Couldn’t change that',
        message: (err instanceof Error && err.message) || 'Please try again.',
      })
    } finally {
      setSavingDone(false)
    }
  }

  // This button takes Next's place on the last step, so ignore a click that
  // comes right after getting there: it was a quick second click on Next.
  const finishFromLastStep = () => {
    if (Date.now() - steppedAtRef.current > 700) markDone(true)
  }

  const handleDelete = async () => {
    const ok = await confirm({
      title: `Delete “${data?.pattern.name ?? 'this pattern'}”?`,
      message: 'This removes the pattern and its PDF. It can’t be undone.',
      confirmLabel: 'Delete pattern',
      destructive: true,
    })
    if (!ok) return
    setDeleting(true)
    try {
      const response = await fetch(`/api/patterns/${id}`, { method: 'DELETE' })
      if (!response.ok) throw new Error('Failed to delete pattern')
      router.push('/patterns')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete pattern')
      setDeleting(false)
    }
  }

  const toggleSection = (sectionId: string) => {
    setExpandedSections((prev) => {
      const next = new Set(prev)
      if (next.has(sectionId)) {
        next.delete(sectionId)
      } else {
        next.add(sectionId)
      }
      return next
    })
  }

  if (loading || authLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="text-foreground/70">Loading pattern...</p>
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Card className="p-8 max-w-md text-center">
          <p className="text-foreground/70 mb-4">{error || 'Pattern not found'}</p>
          <Link href="/patterns">
            <Button variant="primary">Back to Patterns</Button>
          </Link>
        </Card>
      </div>
    )
  }

  const { pattern, details, materials, sections } = data
  // When a size was chosen at upload, lib/patterns/extraction-prompt.ts asks for
  // that size's values only and suppresses size_variations — so the numbers on
  // screen are fixed and the other sizes cannot be offered.
  const extractedSize = pattern.selected_size ?? null
  const hasGauge = details?.gauge_stitches || details?.gauge_rows
  // Offered as suggestions in the "what I used" forms for gauge and needles.
  const needleSizes = (details?.needles ?? []).map((n) => n.size).filter(Boolean)
  // What the pattern calls for, shown as placeholders in a part's "what I
  // used" form. Shared by the cards and the notes panel so both forms match.
  const usedHintsFor = (part: NotePart | undefined): UsedHints | undefined => {
    const t = part?.target
    if (!t) return undefined
    if (t.kind === 'anchor' && t.anchor === 'gauge') {
      return {
        stitches: details?.gauge_stitches,
        rows: details?.gauge_rows,
        needle: details?.gauge_needle_size,
        needleSizes,
      }
    }
    if (t.kind === 'anchor' && t.anchor === 'needles') return { needleSizes }
    if (t.kind === 'material') {
      const mat = materials.find((m) => m.id === t.id)
      return { yarn: mat ? [mat.yarn_brand, mat.yarn_name].filter(Boolean).join(' ') || null : null }
    }
    return undefined
  }
  // Construction and stitch techniques: useful once, clutter after that, so
  // they wait behind "Show more".
  const extraTags = [
    ...new Set([details?.construction_method, ...(details?.stitch_techniques ?? [])].filter((t): t is string => Boolean(t))),
  ]
  const currentStep = flatSteps[currentStepIndex]

  // ─── Size picker screen ───
  if (showSizePicker && !extractedSize && details?.sizes && details.sizes.length > 0) {
    return (
      <div className="min-h-screen bg-background">
        <main className="container mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 py-8">
          <div className="flex items-center justify-between mb-6">
            <button
              onClick={() => setShowSizePicker(false)}
              className="inline-flex items-center text-sm text-foreground/60 hover:text-foreground transition-colors"
            >
              <svg className="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
              Back
            </button>
            <p className="text-sm text-foreground/50">
              {pattern.name}
            </p>
          </div>

          <div className="text-center mb-8">
            <h2 className="text-2xl font-bold text-foreground mb-2">Choose your size</h2>
            <p className="text-foreground/60">Instructions will be filtered to your selected size.</p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-w-lg mx-auto">
            {details.sizes.map((size) => (
              <button
                key={size}
                onClick={() => {
                  handleSizeSelect(size)
                  setShowSizePicker(false)
                  setFollowMode(true)
                }}
                className="px-4 py-3 rounded-lg text-sm font-medium transition-colors bg-foreground/5 text-foreground/70 hover:bg-terracotta hover:text-white"
              >
                {size}
              </button>
            ))}
          </div>
        </main>
      </div>
    )
  }

  // ─── All notes ───
  if (notesView) {
    return (
      <AllNotesView
        patternName={pattern.name}
        size={selectedSize}
        parts={noteParts}
        notes={patternNotes}
        onBack={() => setNotesView(false)}
        onGoToStep={(instructionId) => {
          const index = flatSteps.findIndex((s) => s.instruction.id === instructionId)
          if (index < 0) return
          setCurrentStepIndex(index)
          setNotesView(false)
          setFollowMode(true)
        }}
      />
    )
  }

  // ─── Follow-along mode ───
  if (followMode && currentStep) {
    const instr = currentStep.instruction

    // Find which section step we're on within this section
    const sectionSteps = flatSteps.filter((s) => s.sectionId === currentStep.sectionId)
    const stepInSection = sectionSteps.findIndex(
      (s) => s.instruction.id === instr.id
    ) + 1

    // Mark done only shows once the end is in sight.
    const nearEnd = currentStepIndex >= flatSteps.length - MARK_DONE_STEPS

    // Going to the bookmark is a filled pill whose arrow points the way there;
    // moving it is a plain ribbon link. They sit together, so they shouldn't
    // look alike.
    const goToBookmarkButton = (className: string) =>
      bookmarkStep &&
      bookmarkStep.globalIndex !== currentStepIndex && (
        <button
          type="button"
          onClick={goToBookmark}
          className={`items-center gap-1 rounded-full bg-bookmark-soft py-1 pl-2 pr-2.5 text-xs font-medium text-bookmark-deep transition-colors hover:bg-bookmark hover:text-white ${className}`}
        >
          <ArrowRightIcon
            className={`h-3.5 w-3.5 ${bookmarkStep.globalIndex < currentStepIndex ? '-rotate-90' : 'rotate-90'}`}
            strokeWidth={2.2}
          />
          Go to bookmark
        </button>
      )

    // The same as bookmarkButton, as a small text link.
    const bookmarkLink = (className: string) => (
      <button
        type="button"
        onClick={toggleBookmarkPlacing}
        aria-pressed={placingBookmark}
        className={`items-center gap-1 text-xs font-medium ${
          placingBookmark
            ? 'rounded-full bg-bookmark px-2 py-0.5 text-white'
            : 'text-bookmark hover:text-bookmark-deep hover:underline underline-offset-2'
        } ${className}`}
      >
        <BookmarkIcon className="h-3.5 w-3.5" filled={Boolean(bookmarkStep)} />
        {bookmarkLabel}
      </button>
    )

    // Fixed-height column: a slim header, then the step between previews of its
    // neighbours, then the counters and Previous/Next pinned to the bottom. The
    // step's card takes the height that's left and grows past it when the step
    // is longer. Then card and previews scroll together, fading out where there
    // is more, so the text is never cut off at the card's edge.
    // Below lg the sidebar becomes a sticky top bar; Sidebar publishes its
    // height as --app-header-h (0 on desktop) so the column fits beneath it.
    return (
      <div
        data-step-view
        className="relative flex flex-col bg-background"
        style={{ height: 'calc(100dvh - var(--app-header-h, 0px))' }}
      >
        {/* Bookmark controls on wide screens: pinned beside the top of the
            timeline, level with the header. Smaller ones have them in it. */}
        <div className="absolute left-11 top-5 z-20 hidden flex-col items-start gap-1.5 whitespace-nowrap lg:flex 2xl:flex-row 2xl:items-center 2xl:gap-3">
          {bookmarkLink('inline-flex')}
          {goToBookmarkButton('inline-flex')}
        </div>
        <main className="mx-auto flex min-h-0 w-full max-w-5xl flex-1 flex-col px-4 sm:px-6 lg:pl-41 lg:pr-8 pt-4 pb-4">
          {/* Top bar */}
          {/* The minimum height keeps the step still when Mark done appears. */}
          <div className="flex min-h-9 shrink-0 items-center justify-between gap-3 mb-3">
            <button
              onClick={() => setFollowMode(false)}
              className="inline-flex shrink-0 items-center text-sm text-foreground/60 hover:text-foreground transition-colors"
            >
              <svg className="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
              Overview
            </button>
            <div className="flex min-w-0 items-center gap-2">
              <p className="hidden truncate text-sm text-foreground/60 sm:block">
                {pattern.name}
              </p>
              {selectedSize && (
                <Badge text={`Size ${selectedSize}`} variant="primary" />
              )}
              {data.wip?.completed_at ? (
                <span className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-bookmark-deep">
                  <CheckIcon className="h-4 w-4" />
                  Finished
                </span>
              ) : nearEnd && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => markDone(true)}
                  disabled={savingDone}
                  className="shrink-0 max-sm:px-3"
                >
                  <CheckIcon className="h-4 w-4" />
                  {savingDone ? 'Saving…' : 'Mark done'}
                </Button>
              )}
              {/* Wide screens have these at the top of the timeline. */}
              {bookmarkLink('ml-2 hidden shrink-0 sm:inline-flex lg:hidden')}
              {goToBookmarkButton('ml-1 hidden shrink-0 sm:inline-flex lg:hidden')}
            </div>
          </div>

          {/* A phone's top bar has no room for these. */}
          <div className="mb-2 flex shrink-0 items-center justify-end gap-3 sm:hidden">
            {bookmarkLink('inline-flex')}
            {goToBookmarkButton('inline-flex')}
          </div>

          {/* The steps, with progress marked down their left side. */}
          <div className="flex min-h-0 flex-1 gap-1 sm:gap-2">
            {/* Flush with the screen's edge: beside the cards on a phone, the
                full height of the view on wide screens. */}
            <StepProgress
              steps={flatSteps.map((s) => ({ section: s.sectionName }))}
              index={currentStepIndex}
              onGo={goToStep}
              bookmarkIndex={bookmarkStep?.globalIndex ?? null}
              className="z-20 -ml-4 w-14 shrink-0 sm:-ml-6 sm:w-16 lg:absolute lg:inset-y-4 lg:left-0 lg:ml-0 lg:w-38"
            />
            <div
              ref={attachStepScroll}
              className="min-w-0 flex-1 overflow-y-auto lg:-mx-6 lg:px-6 [mask-image:linear-gradient(to_bottom,transparent,#000_var(--fade-top,0px),#000_calc(100%_-_var(--fade-bottom,0px)),transparent)]"
            >
              <div className="flex min-h-full flex-col">
                <StepPreview
                  side="previous"
                  step={flatSteps[currentStepIndex - 1]}
                  text={flatSteps[currentStepIndex - 1] && textForSize(flatSteps[currentStepIndex - 1].instruction)}
                  currentSection={currentStep.sectionName}
                  onClick={() => goToStep(currentStepIndex - 1)}
                />

                {/* The step in focus. Keyed by step so each new one slides in. */}
                <Card
                  key={instr.id}
                  className={`relative z-10 my-1 flex flex-1 shrink-0 flex-col p-5 shadow-[0_24px_60px_-34px_rgba(28,26,23,0.65)] sm:p-8 ${
                    stepFrom === 'below' ? 'animate-step-in [--step-from:2.5rem]' : stepFrom === 'above' ? 'animate-step-in [--step-from:-2.5rem]' : ''
                  } ${
                    instr.is_setup_row
                      ? 'border-blue-300 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/10'
                      : instr.is_decrease_row
                      ? 'border-amber-300 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/10'
                      : instr.is_increase_row
                      ? 'border-green-300 dark:border-green-800 bg-green-50/50 dark:bg-green-950/10'
                      : ''
                  }`}
                >
                  {/* Auto margins centre a short step. */}
                  <div className="my-auto w-full">
                    {/* Section, then where in it: "Body  Step 2 of 5", or the pattern's own
                        row numbers with the count after them. */}
                    <div className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <h2 className="font-display text-2xl tracking-tight text-ink">{currentStep.sectionName}</h2>
                      <span className="font-mono text-lg font-bold text-terracotta">
                        {instr.row_start ? stepLabel(instr) : `Step ${stepInSection} of ${sectionSteps.length}`}
                      </span>
                      {instr.row_start && (
                        <span className="text-sm text-ink-muted">
                          {stepInSection} of {sectionSteps.length}
                        </span>
                      )}

                      {/* Flags */}
                      {instr.is_setup_row && <Badge text="setup" variant="info" />}
                      {instr.is_decrease_row && <Badge text="decrease" variant="warning" />}
                      {instr.is_increase_row && <Badge text="increase" variant="success" />}
                    </div>

                    {/* Instruction text */}
                    <ReminderCallout
                      reminders={remindersForStep(reminders, currentStep.sectionName, textForSize(instr))}
                      className="mb-5"
                    />
                    {renderInstructionText(textForSize(instr), instr.id, currentStep.sectionName, true)}

                    {/* Repeat info */}
                    {instr.is_repeat && instr.repeat_count && (
                      <div className="mt-4 p-3 bg-terracotta-soft dark:bg-terracotta-deep/20 rounded-lg">
                        <p className="text-sm font-medium text-terracotta-deep dark:text-terracotta">
                          Repeat {instr.repeat_count}
                        </p>
                      </div>
                    )}

                    {/* Notes */}
                    {instr.notes && (
                      <div className="mt-4 p-3 bg-foreground/5 rounded-lg">
                        <p className="text-sm text-foreground/70 italic">{instr.notes}</p>
                      </div>
                    )}

                    {/* The knitter's own notes: this step's, then its section's */}
                    {noteFor(instr.id, { className: 'mt-4', addLabel: 'Add a note to this step' })}
                    {patternNotes.mine(partsByTarget.get(currentStep.sectionId)?.key ?? '') && (
                      <div className="mt-3">
                        <p className="text-xs font-semibold text-foreground/50 uppercase tracking-wide mb-1">
                          {currentStep.sectionName} note
                        </p>
                        {noteFor(currentStep.sectionId)}
                      </div>
                    )}

                    {/* Size variations — only show when no size is selected */}
                    {!selectedSize && instr.size_variations && Object.keys(instr.size_variations).length > 0 && (
                      <div className="mt-4 border-t border-foreground/10 pt-4">
                        <p className="text-xs font-semibold text-foreground/50 uppercase tracking-wide mb-2">
                          Size variations
                        </p>
                        <div className="space-y-1">
                          {Object.entries(instr.size_variations).map(([size, text]) => (
                            <p key={size} className="text-sm text-foreground/70">
                              <span className="font-medium">{size}:</span> {text}
                            </p>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </Card>

                <StepPreview
                  side="next"
                  step={flatSteps[currentStepIndex + 1]}
                  text={flatSteps[currentStepIndex + 1] && textForSize(flatSteps[currentStepIndex + 1].instruction)}
                  currentSection={currentStep.sectionName}
                  onClick={() => goToStep(currentStepIndex + 1)}
                />
              </div>
            </div>
          </div>

          {/* Pinned controls. Counters sit between the step buttons where there
              is room, and in their own row above them on a phone. */}
          <div className="mt-3 shrink-0">
            {bookmarkBar('mb-3')}
            {/* Navigation */}
            <div className="flex flex-wrap items-center justify-between gap-3 sm:flex-nowrap sm:gap-5">
              {/* Placing a bookmark on a phone needs the space for the step. */}
              <StitchCounters
                patternId={id}
                variant="compact"
                className={`order-first w-full min-w-0 sm:order-1 sm:w-auto ${placingBookmark ? 'max-sm:hidden' : ''}`}
              />
              <Button
                className="shrink-0"
                variant="outline"
                size="lg"
                onClick={() => goToStep(currentStepIndex - 1)}
                disabled={currentStepIndex === 0}
              >
                <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
                Previous
              </Button>

              {/* The last step's way forward is finishing. */}
              {currentStepIndex >= flatSteps.length - 1 && !data.wip?.completed_at ? (
                <Button
                  className="shrink-0 sm:order-2"
                  variant="primary"
                  size="lg"
                  onClick={finishFromLastStep}
                  disabled={savingDone}
                >
                  <CheckIcon className="h-5 w-5" />
                  {savingDone ? 'Saving…' : 'Finish project'}
                </Button>
              ) : (
                <Button
                  className="shrink-0 sm:order-2"
                  variant="primary"
                  size="lg"
                  onClick={() => goToStep(currentStepIndex + 1)}
                  disabled={currentStepIndex >= flatSteps.length - 1}
                >
                  Next
                  <svg className="w-5 h-5 ml-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </Button>
              )}
            </div>
          </div>
        </main>
      </div>
    )
  }

  // ─── Overview mode (default) ───
  return (
    <div className="min-h-screen bg-background">
      <main className="container mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-12">
        {bookmarkBar('fixed inset-x-4 bottom-6 z-40 mx-auto max-w-xl')}

        {/* Narrow screens stack everything in one column, ordered title →
            start/continue → photo → size → notes & counters → the rest: both
            columns are display:contents there so their children can be
            interleaved with order. Wide screens are a two-column grid with the
            aside on the right, starting level with the title. */}
        <div className="flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-8 lg:items-start">
          {/* What you reach for while reading the pattern: start or continue,
              notes and counters. On wide screens it stays in view while the
              pattern scrolls. When it is taller than the window it scrolls
              with the page until its bottom shows, then sticks there. It must
              not scroll inside itself: that cuts a card off mid-way, which
              looks like the instructions below are covering it. */}
          <aside
            ref={trackHeight}
            className="contents lg:block lg:order-last lg:sticky lg:top-[min(1rem,calc(100dvh_-_var(--panel-height,0px)_-_1rem))] lg:mb-8 lg:space-y-6"
          >
            <div className="-order-4 mb-8 lg:mb-6">
              {/* The way into step-by-step. Every visit lands on this overview,
                  so Continue / Start is the one obvious next move from it. */}
              {(() => {
                const savedStep = data.wip?.current_instruction_id
                  ? flatSteps.find((s) => s.instruction.id === data.wip!.current_instruction_id)
                  : undefined
                const finishedOn = data.wip?.completed_at
                return (
                  <div className="flex flex-col items-start gap-2">
                    {finishedOn && (
                      <p className="flex items-center gap-1.5 font-medium text-bookmark-deep">
                        <CheckIcon className="h-5 w-5" />
                        Finished {new Date(finishedOn).toLocaleDateString()}
                      </p>
                    )}
                    <div className="flex w-full items-center gap-3">
                      {flatSteps.length > 0 && (
                        <Button variant="primary" size="lg" onClick={enterFollowMode} className="w-full whitespace-nowrap">
                          {finishedOn ? 'Open step-by-step' : savedStep ? 'Continue knitting' : 'Start knitting'}
                          <span aria-hidden="true">→</span>
                        </Button>
                      )}
                    </div>
                    {!finishedOn && (
                      <Button
                        variant="secondary"
                        onClick={() => markDone(true)}
                        disabled={savingDone}
                        className="w-full whitespace-nowrap"
                      >
                        <CheckIcon className="h-5 w-5" />
                        {savingDone ? 'Saving…' : 'Mark done'}
                      </Button>
                    )}
                    {flatSteps.length > 0 && !finishedOn && (
                      <p className="text-sm text-foreground/60">
                        {savedStep ? (
                          <>
                            {savedStep.sectionName} · Step {savedStep.globalIndex + 1} of {flatSteps.length}
                            {data.wip?.last_worked_at && (
                              <> · last worked {new Date(data.wip.last_worked_at).toLocaleDateString()}</>
                            )}
                          </>
                        ) : (
                          <>{flatSteps.length} steps · starting adds it to Current Projects</>
                        )}
                      </p>
                    )}
                    {bookmarkStep && (
                      <button
                        type="button"
                        onClick={goToBookmark}
                        className="inline-flex items-center gap-1 text-sm font-medium text-bookmark hover:text-bookmark-deep"
                      >
                        <BookmarkIcon className="h-4 w-4" />
                        Go to bookmark · {bookmarkStep.sectionName}, step {bookmarkStep.globalIndex + 1}
                      </button>
                    )}
                    {finishedOn && (
                      <button
                        type="button"
                        onClick={() => markDone(false)}
                        disabled={savingDone}
                        className="text-sm font-medium text-ink-muted hover:text-ink disabled:opacity-50"
                      >
                        Mark as not done
                      </button>
                    )}
                  </div>
                )
              })()}
            </div>

            <Card className="-order-1 mb-6 p-5 lg:mb-6">
              <div className="flex items-center justify-between gap-3 mb-3">
                <h3 className="text-sm font-semibold text-foreground/60 uppercase tracking-wide">
                  Your notes{selectedSize ? ` · Size ${selectedSize}` : ''}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setNotesView(true)
                    window.scrollTo(0, 0)
                  }}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-terracotta hover:text-terracotta-deep transition-colors"
                >
                  <NoteIcon className="h-4 w-4" />
                  All notes{patternNotes.mineCount > 0 ? ` (${patternNotes.mineCount})` : ''}
                </button>
              </div>
              {noteFor('pattern', { addLabel: 'Add a note about the whole pattern', addBlock: true })}
              {patternNotes.mineCount > (patternNotes.mine('pattern') ? 1 : 0) ? (
                <div className="mt-4 border-t border-foreground/10 pt-3">
                  <NotesDigest
                    parts={noteParts}
                    notes={patternNotes}
                    onJump={jumpToNote}
                    renderNote={(part) => (
                      <PartNote
                        notes={patternNotes}
                        target={part.target}
                        partKey={part.key}
                        partLabel={part.label}
                        showOthers={false}
                        usedHints={usedHintsFor(part)}
                      />
                    )}
                  />
                </div>
              ) : (
                <p className="mt-3 text-xs text-foreground/45">
                  Add notes to any step, section, yarn, the needles or gauge — each is kept for the size
                  you&apos;re knitting.
                </p>
              )}
            </Card>

            {/* Counters live beside the pattern so they stay in reach. */}
            <StitchCounters patternId={id} className="-order-1 mb-8 lg:mb-0" />
          </aside>

          <div className="contents lg:block lg:min-w-0">
            <div className="-order-5">
              <div className="mb-6">
                <Link
                  href="/patterns"
                  className="inline-flex items-center text-sm text-foreground/60 hover:text-foreground transition-colors"
                >
                  <svg className="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                  </svg>
                  All Patterns
                </Link>
              </div>

              {/* Header */}
              <div className="mb-8">
                <div>
                  <div className="min-w-0">
                    <div className="mb-2 flex items-start gap-2">
                      <h1 className="min-w-0 font-display text-5xl tracking-tight text-ink">{pattern.name}</h1>
                      <button
                        type="button"
                        onClick={handleDelete}
                        disabled={deleting}
                        aria-label={deleting ? `Deleting ${pattern.name}` : `Delete ${pattern.name}`}
                        title="Delete pattern"
                        className="mt-1.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-red-50 hover:text-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <svg className={`h-5 w-5 ${deleting ? 'animate-pulse' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      {pattern.designer && (
                        <p className="text-foreground/70">by <DesignerLink designer={pattern.designer} /></p>
                      )}
                      {pattern.difficulty && (
                        <Badge
                          text={pattern.difficulty}
                          variant={difficultyVariant[pattern.difficulty] || 'secondary'}
                        />
                      )}
                      {pattern.pattern_type && (
                        <Badge text={pattern.pattern_type} variant="secondary" />
                      )}
                      {extraTags.length > 0 && (
                        <button
                          type="button"
                          aria-expanded={showTags}
                          aria-controls="pattern-tags"
                          onClick={() => setShowTags((v) => !v)}
                          className="rounded-full px-2 py-1 text-xs font-medium text-ink-muted underline decoration-current/30 underline-offset-4 hover:text-ink"
                        >
                          {showTags ? 'Show less' : `Show more (${extraTags.length})`}
                        </button>
                      )}
                    </div>
                    {showTags && (
                      <div id="pattern-tags" className="mt-3 flex flex-wrap gap-2">
                        {extraTags.map((t) => (
                          <Badge key={t} text={t} variant="primary" className="max-w-full whitespace-normal" />
                        ))}
                      </div>
                    )}
                  </div>

                </div>
              </div>
            </div>

            {/* The finished piece, from the PDF's main photo. Nothing renders
                when the PDF has none. */}
            <PatternCover
              pattern={pattern}
              eager
              // The whole photo, uncropped: natural aspect ratio, centred, and
              // capped in height so a tall portrait shot doesn't push the rest
              // of the page out of reach.
              className="-order-3 mb-6 mx-auto h-auto w-auto max-w-full max-h-[80vh] rounded-3xl"
            />

            {/* Size picker */}
            {details?.sizes && details.sizes.length > 0 && (
              <Card className="-order-2 px-5 py-3.5 mb-8">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <h3 className="text-xs font-semibold text-foreground/60 uppercase tracking-wide">
                    {selectedSize ? 'Your size' : 'Choose your size'}
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {details.sizes.map((size) => (
                      <button
                        key={size}
                        type="button"
                        disabled={extractedSize !== null}
                        onClick={() => {
                          if (extractedSize !== null) return
                          handleSizeSelect(selectedSize === size ? null : size)
                        }}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                          selectedSize === size
                            ? 'bg-terracotta text-white'
                            : extractedSize !== null
                              ? 'bg-foreground/5 text-foreground/30 cursor-not-allowed'
                              : 'bg-foreground/5 text-foreground/70 hover:bg-foreground/10'
                        }`}
                      >
                        {size}
                      </button>
                    ))}
                  </div>
                </div>
                {extractedSize ? (
                  <p className="text-xs text-foreground/50 mt-2">
                    Extracted for size {extractedSize}. To follow another size, upload the PDF
                    again and pick it.
                  </p>
                ) : selectedSize ? (
                  <p className="text-xs text-foreground/50 mt-2">
                    Instructions will show values for size {selectedSize}. Click again to deselect.
                  </p>
                ) : null}
              </Card>
            )}

            {/* Photos, charts, and schematics from the PDF */}
            <PatternImages patternId={id} className="mb-8" />

            {/* Info cards row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
              {hasGauge && (
                <Card className="p-5">
                  <h3 className="text-sm font-semibold text-foreground/60 uppercase tracking-wide">Gauge</h3>
                  <p className="text-xs text-foreground/45 mb-3">Pattern calls for</p>
                  <div className="space-y-1">
                    {details!.gauge_stitches && (
                      <p className="text-foreground">{details!.gauge_stitches} sts</p>
                    )}
                    {details!.gauge_rows && (
                      <p className="text-foreground">{details!.gauge_rows} rows</p>
                    )}
                    <p className="text-sm text-foreground/60">per 4 inches / 10 cm</p>
                    {details!.gauge_needle_size && (
                      <p className="text-sm text-foreground/70 mt-1">{details!.gauge_needle_size}</p>
                    )}
                    {details!.gauge_notes && (
                      <p className="text-sm text-foreground/60 mt-1 italic">{details!.gauge_notes}</p>
                    )}
                  </div>
                  {noteFor('gauge', {
                    className: 'mt-4 pt-4 border-t border-foreground/10',
                    usedHints: usedHintsFor(partsByTarget.get('gauge')),
                  })}
                </Card>
              )}

              {details?.needles && details.needles.length > 0 && (
                <Card className="p-5">
                  <h3 className="text-sm font-semibold text-foreground/60 uppercase tracking-wide">Needles</h3>
                  <p className="text-xs text-foreground/45 mb-3">Pattern calls for</p>
                  <ul className="space-y-1">
                    {details.needles.map((needle, i) => (
                      <li key={i} className="text-sm text-foreground">
                        {needle.size} {needle.type}{needle.length ? ` — ${needle.length}` : ''}
                      </li>
                    ))}
                  </ul>
                  {noteFor('needles', {
                    className: 'mt-4 pt-4 border-t border-foreground/10',
                    usedHints: usedHintsFor(partsByTarget.get('needles')),
                  })}
                </Card>
              )}
            </div>

            {/* Materials: what the pattern calls for, then the yarn you used,
                laid out like the Gauge and Needles cards. */}
            {materials.length > 0 && (
              <Card className="p-5 mb-8">
                <h3 className="text-sm font-semibold text-foreground/60 uppercase tracking-wide">Materials</h3>
                <p className="text-xs text-foreground/45 mb-3">Pattern calls for</p>
                <ul className="space-y-2">
                  {materials.map((mat) => (
                    <li key={mat.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
                      {mat.color_name && (
                        <span className="text-foreground/60">{mat.color_name}:</span>
                      )}
                      <span className="text-foreground">
                        {[mat.yarn_brand, mat.yarn_name].filter(Boolean).join(' ') || 'Yarn'}
                      </span>
                      {mat.yarn_weight && <Badge text={mat.yarn_weight} variant="secondary" />}
                      {(mat.yardage_needed || mat.grams_needed) && (
                        <span className="text-foreground/50">
                          {[mat.yardage_needed && `${mat.yardage_needed} yds`, mat.grams_needed && `${mat.grams_needed}g`]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
                <div className="mt-4 pt-4 border-t border-foreground/10">
                  <YarnsUsed
                    notes={patternNotes}
                    anchorId={noteAnchorId}
                    slots={materials.flatMap((mat) => {
                      const part = partsByTarget.get(mat.id)
                      if (!part) return []
                      const yarn = [mat.yarn_brand, mat.yarn_name].filter(Boolean).join(' ') || 'Yarn'
                      return [{
                        part,
                        label: mat.color_name ? `${mat.color_name}: ${yarn}` : yarn,
                        hints: usedHintsFor(part),
                      }]
                    })}
                  />
                </div>
              </Card>
            )}

            {/* Notions */}
            {details?.notions && details.notions.length > 0 && (
              <Card className="p-6 mb-8">
                <h2 className="text-lg font-semibold text-foreground mb-3">Notions</h2>
                <ul className="list-disc list-inside text-sm text-foreground/80 space-y-1">
                  {details.notions.map((notion, i) => (
                    <li key={i}>{notion}</li>
                  ))}
                </ul>
                {noteFor('notions', { className: 'mt-3' })}
              </Card>
            )}

            {/* Empty sections warning */}
            {sections.length === 0 && (
              <Card className="p-6 mb-8 border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/10">
                <div className="flex items-start gap-3">
                  <svg className="w-5 h-5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4.5c-.77-.833-2.694-.833-3.464 0L3.34 16.5c-.77.833.192 2.5 1.732 2.5z" />
                  </svg>
                  <div>
                    <h3 className="font-semibold text-amber-800 dark:text-amber-200">No pattern instructions found</h3>
                    <p className="text-sm text-amber-700 dark:text-amber-300 mt-1">
                      The extraction did not capture any step-by-step instructions from this PDF. This can happen if the pattern is very long and the response was truncated. You can try deleting this pattern and re-uploading.
                    </p>
                  </div>
                </div>
              </Card>
            )}
          </div>
        </div>

        {/* The two-column area ends here, so the notes panel stops sticking
            once the instructions start; they get the full width. */}
        {/* Sections / Instructions */}
        {sections.length > 0 && (
          <section
            aria-labelledby="pattern-instructions-heading"
            className="rounded-3xl bg-sage-soft/70 p-4 sm:p-6 space-y-3"
          >
            <div className="flex items-center justify-between gap-3 mb-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-sage-deep">The pattern</p>
                <h2 id="pattern-instructions-heading" className="font-display text-2xl tracking-tight text-ink">
                  Pattern Instructions
                </h2>
              </div>
              {flatSteps.length > 0 && (
                <div className="flex flex-wrap items-center justify-end gap-2">
                {bookmarkButton('inline-flex')}
                <Button variant="primary" onClick={enterFollowMode}>
                  {/* Starting step-by-step is what makes this a project, on the
                      dashboard and under Current Projects — so say so. */}
                  {data.wip?.completed_at
                    ? 'Open step-by-step'
                    : data.wip?.current_instruction_id
                      ? 'Continue project'
                      : 'Start project'}
                </Button>
                </div>
              )}
            </div>

            {sections.length > 1 && (() => {
              // One toggle: expands everything until all sections are open,
              // then collapses them all.
              const allOpen = sections.every((s) => expandedSections.has(s.id))
              return (
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-foreground/50">{sections.length} sections</p>
                  <button
                    type="button"
                    aria-pressed={allOpen}
                    onClick={() =>
                      setExpandedSections(allOpen ? new Set() : new Set(sections.map((s) => s.id)))
                    }
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-sage-deep hover:bg-sage/15 transition-colors"
                  >
                    <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d={allOpen ? 'M16 5l-4 4-4-4m8 14l-4-4-4 4' : 'M8 9l4-4 4 4m0 6l-4 4-4-4'}
                      />
                    </svg>
                    {allOpen ? 'Collapse all' : 'Expand all'}
                  </button>
                </div>
              )
            })()}

            {sections.map((section) => {
              const isExpanded = expandedSections.has(section.id)
              const sectionType = section.section_type || 'written_instructions'

              return (
                <Card key={section.id} className="overflow-hidden">
                  <button
                    onClick={() => toggleSection(section.id)}
                    className="w-full flex items-center justify-between p-5 text-left hover:bg-foreground/5 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <h3 className="font-semibold text-foreground">{section.section_name}</h3>
                      {sectionType !== 'written_instructions' && (
                        <Badge text={sectionType.replace('_', ' ')} variant="info" />
                      )}
                      {section.description && (
                        <span className="text-sm text-foreground/50 hidden sm:inline">
                          {section.description}
                        </span>
                      )}
                    </div>
                    <svg
                      className={`w-5 h-5 text-foreground/40 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                      fill="none" stroke="currentColor" viewBox="0 0 24 24"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </button>

                  {isExpanded && (
                    <div className="px-5 pb-5 border-t border-foreground/10">
                      {noteFor(section.id, { className: 'mt-4', addLabel: 'Add a note to this section' })}
                      {/* Notes from elsewhere in the pattern that apply here
                          (one written in this section is shaded in place). */}
                      <ReminderCallout
                        className="mt-4"
                        reminders={reminders.filter(
                          (r) =>
                            appliesToSection(r, section.section_name) &&
                            !section.instructions.some((i) => findSpan(textForSize(i), r.text))
                        )}
                      />
                      {sectionType === 'written_instructions' && section.instructions.length > 0 && (
                        <div className="space-y-2 mt-4">
                          {section.instructions.map((instr) => (
                            <div
                              key={instr.id}
                              className={`flex gap-4 p-3 rounded-lg ${
                                instr.is_setup_row
                                  ? 'bg-blue-50 dark:bg-blue-950/20'
                                  : instr.is_decrease_row
                                  ? 'bg-amber-50 dark:bg-amber-950/20'
                                  : instr.is_increase_row
                                  ? 'bg-green-50 dark:bg-green-950/20'
                                  : 'bg-foreground/5'
                              }`}
                            >
                              <div className="flex-shrink-0 w-12 text-right">
                                {instr.row_start ? (
                                  <span className="text-sm font-mono text-foreground/60">
                                    {instr.row_start === instr.row_end || !instr.row_end
                                      ? `R${instr.row_start}`
                                      : `R${instr.row_start}-${instr.row_end}`}
                                  </span>
                                ) : (
                                  <span className="text-sm font-mono text-foreground/40">
                                    {instr.step_number}
                                  </span>
                                )}
                              </div>
                              <div className="flex-1 min-w-0">
                                {renderInstructionText(textForSize(instr), instr.id, section.section_name)}
                                {instr.is_repeat && instr.repeat_count && (
                                  <p className="text-xs text-terracotta dark:text-terracotta mt-1">
                                    Repeat {instr.repeat_count}
                                  </p>
                                )}
                                {instr.notes && (
                                  <p className="text-xs text-foreground/50 mt-1 italic">
                                    {instr.notes}
                                  </p>
                                )}
                                {!selectedSize && instr.size_variations && Object.keys(instr.size_variations).length > 0 && (
                                  <div className="mt-2 text-xs text-foreground/60 space-y-0.5">
                                    {Object.entries(instr.size_variations).map(([size, text]) => (
                                      <p key={size}>
                                        <span className="font-medium">{size}:</span> {text}
                                      </p>
                                    ))}
                                  </div>
                                )}
                                {noteFor(instr.id, { className: 'mt-2' })}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {sectionType === 'notes' && section.content != null && (
                        <div className="mt-4 text-sm text-foreground whitespace-pre-wrap">
                          {(section.content as NotesContent).text || JSON.stringify(section.content, null, 2)}
                        </div>
                      )}

                      {sectionType === 'chart' && section.content != null && (
                        <div className="mt-4">
                          <p className="text-sm text-foreground/60 italic">
                            Chart data extracted. Chart visualization coming soon.
                          </p>
                          {(section.content as ChartContent).notes && (
                            <p className="text-sm text-foreground/70 mt-2">
                              {(section.content as ChartContent).notes}
                            </p>
                          )}
                        </div>
                      )}

                      {sectionType === 'stitch_pattern' && section.content != null && (
                        <div className="mt-4 space-y-2">
                          {(section.content as StitchPatternContent).stitch_name && (
                            <p className="font-medium text-foreground">
                              {(section.content as StitchPatternContent).stitch_name}
                            </p>
                          )}
                          {(section.content as StitchPatternContent).instructions?.map(
                            (row, i) => (
                              <div key={i} className="flex gap-4 p-2 bg-foreground/5 rounded text-sm">
                                <span className="font-mono text-foreground/50 w-10 text-right">R{row.row}</span>
                                <span className="text-foreground">{row.text}</span>
                              </div>
                            )
                          )}
                        </div>
                      )}

                      {sectionType === 'schematic' && section.content != null && (
                        <div className="mt-4 text-sm text-foreground/70">
                          <p>{(section.content as SchematicContent).description}</p>
                        </div>
                      )}

                      {sectionType === 'written_instructions' && section.instructions.length === 0 && (
                        <p className="mt-4 text-sm text-foreground/50 italic">No instructions extracted for this section.</p>
                      )}
                    </div>
                  )}
                </Card>
              )
            })}
          </section>
        )}

        {/* PDF link */}
        {(pattern.storage_path || pattern.pdf_url) && (
          <Card className="p-6 mt-8">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-foreground">Original PDF</h3>
                <p className="text-sm text-foreground/60">{pattern.pdf_filename || 'pattern.pdf'}</p>
              </div>
              <a
                href={`/api/patterns/${pattern.id}/pdf`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 bg-terracotta text-white rounded-lg hover:bg-terracotta-deep transition-colors text-sm font-medium"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                View PDF
              </a>
            </div>
          </Card>
        )}
      </main>
    </div>
  )
}

/** Keeps an element's own height in `--panel-height`, for its sticky offset. */
function trackHeight(element: HTMLElement | null) {
  if (!element) return

  const observer = new ResizeObserver(() => {
    element.style.setProperty('--panel-height', `${element.offsetHeight}px`)
  })
  observer.observe(element)
  return () => observer.disconnect()
}

/**
 * Fades a scrolling element's top and bottom edges while there is more to see
 * past them, through the `--fade-top` / `--fade-bottom` its mask reads.
 */
function trackOverflow(element: HTMLElement) {
  const fade = 56
  const update = () => {
    const above = element.scrollTop
    const below = element.scrollHeight - element.clientHeight - above
    element.style.setProperty('--fade-top', `${Math.max(0, Math.min(fade, above))}px`)
    element.style.setProperty('--fade-bottom', `${Math.max(0, Math.min(fade, below))}px`)
  }
  const observer = new ResizeObserver(update)
  observer.observe(element)
  if (element.firstElementChild) observer.observe(element.firstElementChild)
  element.addEventListener('scroll', update, { passive: true })
  return () => {
    observer.disconnect()
    element.removeEventListener('scroll', update)
  }
}

/** "Row 3", "Rows 3–8", or "Step 2" when the pattern gives no row number. */
function stepLabel(instr: Instruction): string {
  if (!instr.row_start) return `Step ${instr.step_number}`
  return instr.row_start === instr.row_end || !instr.row_end
    ? `Row ${instr.row_start}`
    : `Rows ${instr.row_start}–${instr.row_end}`
}

/**
 * The step before or after the one in focus, faded, so you can see what's
 * coming without leaving your place. Plain text, so the card between the two
 * is what stands out. Tapping it goes there. With no such step
 * it holds the space, so the focused card doesn't jump at either end.
 */
function StepPreview({
  side,
  step,
  text,
  currentSection,
  onClick,
}: {
  side: 'previous' | 'next'
  step?: FlatStep
  text?: string
  currentSection: string
  onClick: () => void
}) {
  const box =
    'block w-full h-14 shrink-0 overflow-hidden rounded-2xl px-5 py-1.5 text-left sm:px-8 [@media(max-height:560px)]:hidden'
  if (!step) {
    return (
      <div className={`${box} flex items-center text-sm text-foreground/50`}>
        {side === 'previous' ? 'Start of the pattern' : 'That’s the last step'}
      </div>
    )
  }
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${side === 'previous' ? 'Previous' : 'Next'}: ${step.sectionName}, ${stepLabel(step.instruction)}`}
      className={`${box} opacity-55 transition-opacity hover:opacity-100 focus:outline-none focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-terracotta`}
    >
      <span className="block truncate font-mono text-xs font-bold text-terracotta">
        {step.sectionName !== currentSection && `${step.sectionName} · `}
        {stepLabel(step.instruction)}
      </span>
      <span className="mt-0.5 block truncate text-base leading-snug text-foreground">{text}</span>
    </button>
  )
}

/** DOM id of a part's note on the overview, for the notes panel's jump links. */
function noteAnchorId(partKey: string): string {
  return `note-${partKey.replace(/[^a-z0-9_-]+/gi, '-')}`
}

export default function PatternDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return <PatternDetailPageInner params={params} />
}
