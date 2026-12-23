'use client'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

export interface ComboOption {
  key: string
  /** What the field shows once this is picked. */
  label: string
  detail?: string
  /** Leading picture or swatch. */
  leading?: ReactNode
}

export interface ComboGroup {
  title: string
  options: ComboOption[]
}

/**
 * A text field with a dropdown of suggestions. The suggestions are a shortcut,
 * never a constraint: whatever is typed is the value, picked or not.
 *
 * The caller supplies the groups already filtered for the current value, since
 * some come from a server search and some from a local list.
 */
export function ComboField({
  id,
  value,
  onChange,
  onPick,
  groups,
  loading = false,
  placeholder,
  maxLength,
  autoFocus,
  inputClassName = '',
}: {
  id: string
  value: string
  onChange: (value: string) => void
  onPick: (option: ComboOption) => void
  groups: ComboGroup[]
  loading?: boolean
  placeholder?: string
  maxLength?: number
  autoFocus?: boolean
  inputClassName?: string
}) {
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(-1)
  const listRef = useRef<HTMLUListElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const listId = useId()

  const shown = groups.filter((g) => g.options.length > 0)
  const options = shown.flatMap((g) => g.options)
  const active = open && highlight >= 0 ? options[highlight] : undefined
  const typed = value.trim()

  // Near the bottom of the window the list would open out of sight.
  useEffect(() => {
    if (open) panelRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [open, options.length])

  const close = () => {
    setOpen(false)
    setHighlight(-1)
  }

  const pick = (option: ComboOption) => {
    onPick(option)
    close()
  }

  const move = (to: number) => {
    setHighlight(to)
    listRef.current?.querySelector(`[data-index="${to}"]`)?.scrollIntoView({ block: 'nearest' })
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) return setOpen(true)
      if (options.length === 0) return
      const delta = e.key === 'ArrowDown' ? 1 : -1
      move(highlight < 0 && delta < 0 ? options.length - 1 : (highlight + delta + options.length) % options.length)
    } else if (e.key === 'Enter' && active) {
      e.preventDefault()
      pick(active)
    } else if (e.key === 'Escape' && open) {
      // Close the list only; the form around it also listens for Escape.
      e.stopPropagation()
      close()
    }
  }

  return (
    <div className="relative" onBlur={close}>
      <input
        id={id}
        type="text"
        role="combobox"
        autoComplete="off"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active ? `${listId}-${highlight}` : undefined}
        autoFocus={autoFocus}
        maxLength={maxLength}
        value={value}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value)
          setHighlight(-1)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onKeyDown={onKeyDown}
        className={`${inputClassName} pr-8`}
      />
      <svg
        className={`pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground/40 transition-transform ${open ? 'rotate-180' : ''}`}
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
      </svg>

      {open && (options.length > 0 || loading || typed) && (
        <div
          ref={panelRef}
          // Keep focus in the input, so a click (or a scrollbar drag) doesn't
          // blur the field and close the list first.
          onMouseDown={(e) => e.preventDefault()}
          className="absolute left-0 top-full z-30 mt-1 scroll-mb-4 w-full min-w-56 overflow-hidden rounded-xl border border-line bg-surface shadow-[0_24px_60px_-30px_rgba(28,26,23,0.55)]"
        >
          <ul ref={listRef} id={listId} role="listbox" className="max-h-72 overflow-y-auto py-1">
            {shown.map((group, g) => {
              const start = shown.slice(0, g).reduce((n, x) => n + x.options.length, 0)
              return (
                <li key={group.title} role="presentation">
                  <p className="px-3 pb-1 pt-2 text-[0.6875rem] font-semibold uppercase tracking-wide text-ink-muted">
                    {group.title}
                  </p>
                  <ul role="group" aria-label={group.title}>
                    {group.options.map((option, i) => {
                      const index = start + i
                      return (
                        <li
                          key={option.key}
                          id={`${listId}-${index}`}
                          data-index={index}
                          role="option"
                          aria-selected={index === highlight}
                          // Move, not enter: a list opening under a resting mouse must not
                          // highlight a row, or Enter would replace what was typed.
                          onMouseMove={() => setHighlight(index)}
                          onClick={() => pick(option)}
                          className={`flex cursor-pointer items-center gap-2.5 px-3 py-1.5 ${index === highlight ? 'bg-parchment-deep' : ''}`}
                        >
                          {option.leading}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm text-ink">{option.label}</span>
                            {option.detail && (
                              <span className="block truncate text-xs text-ink-muted">{option.detail}</span>
                            )}
                          </span>
                        </li>
                      )
                    })}
                  </ul>
                </li>
              )
            })}
          </ul>
          {options.length === 0 && (
            <p className="px-3 pb-2.5 pt-1 text-sm text-ink-muted">
              {loading ? 'Searching…' : `No match. “${typed}” will be saved as you typed it.`}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
