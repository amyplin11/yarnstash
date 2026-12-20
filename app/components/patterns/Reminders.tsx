'use client'

import type { PatternReminder } from '@/lib/patterns/reminders'

/**
 * A "Remember" card repeating the pattern's own notes where they apply: at
 * the top of a section on the overview, and above each step in step-by-step
 * that uses the note's trigger word ("turn").
 */
export function ReminderCallout({
  reminders,
  className = '',
}: {
  reminders: PatternReminder[]
  className?: string
}) {
  if (reminders.length === 0) return null
  return (
    <aside
      className={`rounded-xl border border-honey/30 bg-honey-soft/70 px-4 py-3 dark:bg-honey/15 ${className}`}
      aria-label="Remember"
    >
      <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-honey">
        <ReminderIcon className="h-3.5 w-3.5" />
        Remember
      </p>
      <ul className="space-y-1.5">
        {reminders.map((r, i) => (
          <li key={i} className="text-sm leading-relaxed text-foreground/85">
            {r.text}
          </li>
        ))}
      </ul>
    </aside>
  )
}

export function ReminderIcon({ className = '' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.1V17h6v-.2c0-.8.4-1.6 1-2.1A7 7 0 0 0 12 2z" />
    </svg>
  )
}
