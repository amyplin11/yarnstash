/**
 * Reminders: notes a pattern expects you to remember after you've read past
 * them. The classic case is a technique note at the top of a section ("Use
 * the German Short Row technique ... when the pattern says to 'turn'") that
 * matters on every later row with a turn.
 *
 * They come from extraction (`reminders` in the prompt) or, for older
 * patterns, from scripts/backfill-reminders.ts, and are stored on
 * `pattern_details.reminders`. This file decides where each one shows:
 * which steps repeat it, which span of text is the note itself, and which
 * words are its trigger.
 */

export interface PatternReminder {
  /** The note, verbatim from the pattern. */
  text: string
  /** Names of the sections it covers (`pattern_sections.section_name`). */
  sections: string[]
  /** A word in the instructions that calls for it, e.g. "turn". */
  trigger?: string | null
}

/** Keeps only well-formed reminders from untrusted JSON. */
export function parseReminders(value: unknown): PatternReminder[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((r) => {
    if (!r || typeof r !== 'object') return []
    const { text, sections, trigger } = r as Record<string, unknown>
    if (typeof text !== 'string' || !text.trim()) return []
    return [
      {
        text: text.trim(),
        sections: Array.isArray(sections) ? sections.filter((s): s is string => typeof s === 'string') : [],
        trigger: typeof trigger === 'string' && trigger.trim() ? trigger.trim() : null,
      },
    ]
  })
}

const norm = (s: string) => s.trim().toLowerCase()

export function appliesToSection(reminder: PatternReminder, sectionName: string): boolean {
  const name = norm(sectionName)
  return reminder.sections.some((s) => norm(s) === name)
}

/** Strips surrounding punctuation and quotes: `"turn",` → `turn`. */
export function bareWord(word: string): string {
  return word.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
}

function hasTrigger(text: string, trigger: string): boolean {
  const t = bareWord(trigger)
  return text.split(/\s+/).some((w) => bareWord(w) === t)
}

/**
 * The reminders to repeat on a step: those covering its section whose trigger
 * the step uses (or that have no trigger). The step the note is written in is
 * left out; it's highlighted in place instead.
 */
export function remindersForStep(
  reminders: PatternReminder[],
  sectionName: string,
  stepText: string
): PatternReminder[] {
  return reminders.filter(
    (r) =>
      appliesToSection(r, sectionName) &&
      findSpan(stepText, r.text) === null &&
      (!r.trigger || hasTrigger(stepText, r.trigger))
  )
}

/**
 * Where `needle` appears in `text`, as [start, end) offsets into `text`.
 * Tolerant of the small differences extraction introduces: case, runs of
 * whitespace and line breaks, and curly versus straight quotes.
 */
export function findSpan(text: string, needle: string): [number, number] | null {
  const canon = (c: string) =>
    /[‘’‛′]/.test(c) ? "'" : /[“”‟″]/.test(c) ? '"' : c.toLowerCase()

  // Collapse whitespace in `text`, remembering where each kept character was.
  let flat = ''
  const at: number[] = []
  for (let i = 0; i < text.length; i++) {
    if (/\s/.test(text[i])) {
      if (flat.endsWith(' ') || flat === '') continue
      flat += ' '
    } else {
      flat += canon(text[i])
    }
    at.push(i)
  }
  const target = Array.from(needle.trim().replace(/\s+/g, ' ')).map(canon).join('')
  if (!target) return null
  const start = flat.indexOf(target)
  if (start < 0) return null
  return [at[start], at[start + target.length - 1] + 1]
}

/** Spans of `text` that are reminders written in this step. */
export function reminderSpans(text: string, reminders: PatternReminder[]): [number, number][] {
  return reminders.flatMap((r) => {
    const span = findSpan(text, r.text)
    return span ? [span] : []
  })
}
