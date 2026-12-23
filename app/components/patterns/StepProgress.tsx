'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { BookmarkIcon } from './BookmarkableText'

export interface ProgressStep {
  section: string
}

/** Past this many steps only every few get a mark, so the marks stay apart. */
const MAX_MARKS = 160
/** How many marks either side of your place, or the pointer, swell with it. */
const SPREAD = 2.5

/**
 * Where you are in the pattern, down the left edge of step-by-step like the
 * fore-edge of a book: one mark per step, all alike except that they widen
 * toward your place, with the count beside it. Pointing elsewhere widens the
 * marks there too and names the step; clicking goes to it.
 *
 * On a touch screen a tap only names the step, and tapping the name goes: the
 * edge of a phone is easy to brush, and moving also moves the saved place.
 */
export function StepProgress({
  steps,
  index,
  onGo,
  bookmarkIndex = null,
  actions,
  className = '',
}: {
  steps: ProgressStep[]
  index: number
  onGo: (index: number) => void
  /** The bookmarked step, which gets a ribbon on its mark. */
  bookmarkIndex?: number | null
  /** Controls under the count. Wide screens only: a phone has no room. */
  actions?: ReactNode
  className?: string
}) {
  const [pointer, setPointer] = useState<{ y: number; height: number; touch: boolean } | null>(null)
  const total = steps.length
  const percent = Math.round(((index + 1) / total) * 100)
  const every = Math.ceil(total / MAX_MARKS)

  const pointed = pointer
    ? Math.min(total - 1, Math.max(0, Math.floor((pointer.y / pointer.height) * total)))
    : null

  // A touch has no "leave", so an untapped preview puts itself away.
  useEffect(() => {
    if (!pointer?.touch) return
    const timer = setTimeout(() => setPointer(null), 4000)
    return () => clearTimeout(timer)
  }, [pointer])

  const track = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    setPointer({ y: e.clientY - box.top, height: box.height, touch: e.pointerType !== 'mouse' })
  }

  const place = (i: number) => `${((i + 0.5) / total) * 100}%`

  const describe = (i: number) => {
    const { section } = steps[i]
    let first = i
    while (first > 0 && steps[first - 1].section === section) first--
    let last = i
    while (last < total - 1 && steps[last + 1].section === section) last++
    return { section, position: `${i - first + 1} of ${last - first + 1}` }
  }

  // 1 at your place or the pointer, fading to 0 a few marks away.
  const nearness = (i: number) => {
    const swell = (from: number) => Math.exp(-(((i - from) / every / SPREAD) ** 2))
    return Math.max(swell(index), pointed === null ? 0 : swell(pointed))
  }
  const widen = (i: number) => 1 + nearness(i) * 1.3

  const here = describe(index)
  const preview = pointed === null ? null : describe(pointed)

  return (
    <div className={`relative select-none ${className}`}>
      <div
        role="slider"
        tabIndex={0}
        aria-label="Place in the pattern"
        aria-orientation="vertical"
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={index + 1}
        aria-valuetext={`${here.section}, step ${here.position}. Step ${index + 1} of ${total}, ${percent}%`}
        onPointerMove={track}
        onPointerDown={track}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') setPointer(null)
        }}
        onClick={() => {
          if (pointed !== null && !pointer?.touch) onGo(pointed)
        }}
        onKeyDown={(e) => {
          const delta = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0
          if (!delta) return
          e.preventDefault()
          onGo(index + delta)
        }}
        className="absolute inset-y-0 left-0 w-9 cursor-pointer touch-none rounded-r-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-terracotta"
      >
        {steps.map((_, i) => {
          if (i % every !== 0 && i !== index && i !== pointed) return null
          return (
            <span
              key={i}
              aria-hidden="true"
              className={`absolute left-0 h-0.5 w-2 origin-left rounded-r-full transition-transform duration-150 ease-out motion-reduce:transition-none lg:w-3 ${
                i === pointed ? 'bg-bookmark' : i <= index ? 'bg-terracotta' : 'bg-ink/25'
              }`}
              style={{
                top: place(i),
                transform: `translateY(-50%) scale(${widen(i)}, ${i === index || i === pointed ? 1.75 : 1})`,
              }}
            />
          )
        })}
        {bookmarkIndex !== null && (
          <span
            aria-hidden="true"
            // A phone's count sits where the ribbon would be this close to it.
            className={`absolute left-0 -translate-y-1/2 text-bookmark transition-[padding] duration-150 [--mark:0.5rem] lg:[--mark:0.75rem] ${Math.abs(bookmarkIndex - index) <= 2 * every ? 'max-lg:hidden' : ''}`}
            // Just past the tip of its mark, however wide that is right now.
            style={{ top: place(bookmarkIndex), paddingLeft: `calc(var(--mark) * ${widen(bookmarkIndex)})` }}
          >
            <BookmarkIcon className="h-3 w-3" />
          </span>
        )}
      </div>

      <div
        className={`pointer-events-none absolute left-5.5 -translate-y-1/2 leading-tight tabular-nums transition-opacity [--above:1.25rem] [--below:1.25rem] lg:left-11 lg:-translate-y-[1.05rem] lg:whitespace-nowrap lg:[--above:1.05rem] lg:[--below:5rem] ${pointer ? 'opacity-0' : ''}`}
        // Held off both ends so nothing here runs out of the column.
        style={{ top: `clamp(var(--above), ${place(index)}, calc(100% - var(--below)))` }}
      >
        {/* A phone has room only for the bare numbers. */}
        <p aria-hidden="true" className="text-xs font-semibold text-terracotta lg:text-sm">
          <span className="lg:hidden">{index + 1}/{total}</span>
          <span className="hidden lg:inline">Step {index + 1}</span>
        </p>
        <p aria-hidden="true" className="text-[0.6875rem] text-ink-muted lg:text-xs">
          <span className="hidden lg:inline">of {total} · </span>
          {percent}%
        </p>
        {actions && <div className="pointer-events-auto mt-2 hidden flex-col items-start gap-1.5 lg:flex">{actions}</div>}
      </div>

      {preview && pointed !== null && (
        <button
          type="button"
          tabIndex={-1}
          onClick={() => {
            onGo(pointed)
            setPointer(null)
          }}
          className={`absolute left-6 z-30 flex max-w-[16rem] -translate-y-1/2 items-baseline gap-2 whitespace-nowrap rounded-full border border-line bg-surface px-3.5 py-1.5 text-sm shadow-[0_12px_30px_-14px_rgba(28,26,23,0.55)] lg:left-11 lg:max-w-sm ${pointer?.touch ? '' : 'pointer-events-none'}`}
          style={{ top: `clamp(1.25rem, ${place(pointed)}, calc(100% - 1.25rem))` }}
        >
          <span className="min-w-0 truncate font-semibold text-ink">{preview.section}</span>
          <span className="shrink-0 text-ink-muted">Step {preview.position}</span>
        </button>
      )}
    </div>
  )
}
