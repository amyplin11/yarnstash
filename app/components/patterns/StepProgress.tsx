'use client'

import { useEffect, useState } from 'react'

export interface ProgressStep {
  section: string
  text: string
}

/** Past this many steps only every few get a mark, so the marks stay apart. */
const MAX_MARKS = 160
/** The least the magnifying reaches either side of the pointer, in pixels. */
const MIN_REACH = 26

/**
 * Where you are in the pattern, down the left edge of step-by-step like the
 * fore-edge of a book: one mark per step, a longer one where a section begins,
 * and the count beside your place. Pointing at it magnifies the nearby marks
 * and shows what step is there; clicking goes to it.
 *
 * On a touch screen a tap only opens the preview, and tapping the preview goes:
 * the edge of a phone is easy to brush, and moving also moves the saved place.
 */
export function StepProgress({
  steps,
  index,
  onGo,
  className = '',
}: {
  steps: ProgressStep[]
  index: number
  onGo: (index: number) => void
  className?: string
}) {
  const [pointer, setPointer] = useState<{ y: number; height: number; touch: boolean } | null>(null)
  const total = steps.length
  const percent = Math.round(((index + 1) / total) * 100)
  const every = Math.ceil(total / MAX_MARKS)

  // Reach a couple of marks each way however far apart they are.
  const reach = pointer ? Math.max(MIN_REACH, (pointer.height / total) * 2) : MIN_REACH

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

  const startsSection = (i: number) => i === 0 || steps[i].section !== steps[i - 1].section
  const place = (i: number) => `${((i + 0.5) / total) * 100}%`

  const describe = (i: number) => {
    const { section } = steps[i]
    let first = i
    while (first > 0 && steps[first - 1].section === section) first--
    let last = i
    while (last < total - 1 && steps[last + 1].section === section) last++
    return { section, position: `Step ${i - first + 1} of ${last - first + 1}` }
  }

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
        aria-valuetext={`${here.section}, ${here.position}. Step ${index + 1} of ${total}, ${percent}%`}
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
        className="absolute inset-0 cursor-pointer touch-none rounded-r-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-terracotta"
      >
        {steps.map((_, i) => {
          const opens = startsSection(i)
          if (i % every !== 0 && !opens && i !== index && i !== pointed) return null
          const distance = pointer ? Math.abs(((i + 0.5) / total) * pointer.height - pointer.y) : Infinity
          const near = distance < reach * 2.5 ? Math.exp(-((distance / reach) ** 2)) : 0
          return (
            <span
              key={i}
              aria-hidden="true"
              className={`absolute left-0 h-0.5 origin-left rounded-r-full transition-transform duration-100 ease-out motion-reduce:transition-none ${
                i === index ? 'w-4 sm:w-6' : opens ? 'w-3.5 sm:w-5' : 'w-2 sm:w-3'
              } ${i === pointed ? 'bg-terracotta-deep' : i <= index ? 'bg-terracotta' : 'bg-ink/25'}`}
              style={{
                top: place(i),
                // Short marks stretch more, so they all swell to about one length.
                transform: `translateY(-50%) scale(${1 + near * (i === index ? 0.4 : opens ? 0.7 : 1.8)}, ${(i === index ? 1.75 : 1) + near})`,
              }}
            />
          )
        })}
        <div
          aria-hidden="true"
          className={`absolute left-5 -translate-y-1/2 leading-tight tabular-nums transition-opacity sm:left-9 ${pointer ? 'opacity-0' : ''}`}
          // Held off both ends so the count never runs out of the column.
          style={{ top: `clamp(2.25rem, ${place(index)}, calc(100% - 2.25rem))` }}
        >
          <p className="text-[0.6875rem] text-ink-muted">Step</p>
          <p className="font-display text-2xl leading-none text-terracotta">{index + 1}</p>
          <p className="mt-0.5 whitespace-nowrap text-xs text-ink-muted">of {total}</p>
          <p className="text-xs font-medium text-ink-muted">{percent}%</p>
        </div>
      </div>

      {preview && pointed !== null && (
        <button
          type="button"
          tabIndex={-1}
          onClick={() => {
            onGo(pointed)
            setPointer(null)
          }}
          className={`absolute left-8 z-30 w-64 -translate-y-1/2 rounded-2xl border border-line bg-surface px-4 py-3 text-left shadow-[0_24px_60px_-24px_rgba(28,26,23,0.6)] sm:left-12 sm:w-72 ${pointer?.touch ? '' : 'pointer-events-none'}`}
          style={{ top: `clamp(4rem, ${place(pointed)}, calc(100% - 4rem))` }}
        >
          <span className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate font-display text-lg text-ink">{preview.section}</span>
            <span className="shrink-0 text-xs font-medium text-terracotta">
              {pointed === index ? 'You’re here' : preview.position}
            </span>
          </span>
          <span className="mt-1 line-clamp-2 text-sm leading-snug text-foreground/75">{steps[pointed].text}</span>
          <span className="mt-1.5 block text-xs text-ink-muted">
            Step {pointed + 1} of {total} · {Math.round(((pointed + 1) / total) * 100)}%
          </span>
        </button>
      )}
    </div>
  )
}
