/**
 * Finds reminders for patterns extracted before reminders existed.
 *
 * New uploads get `pattern_details.reminders` from extraction (see the
 * "Reminders" part of lib/patterns/extraction-prompt.ts). Older patterns have
 * null there. This sends each one's already-extracted text (not the PDF) to
 * Claude and asks which notes the knitter has to keep in mind across steps,
 * such as "Use the German Short Row technique ... when the pattern says to
 * 'turn'".
 *
 * A reminder is kept only if its text is found in the pattern's own text, so
 * the page can highlight it where it is written; sections are kept only if
 * the pattern has a section with that name.
 *
 * Usage:
 *   tsx scripts/backfill-reminders.ts           # patterns not yet checked
 *   tsx scripts/backfill-reminders.ts --force   # check every pattern again
 */

import { config } from 'dotenv'
import path from 'path'
import Anthropic from '@anthropic-ai/sdk'
import { createClient } from '@supabase/supabase-js'
import { findSpan, parseReminders, type PatternReminder } from '../lib/patterns/reminders'

config({ path: path.resolve(__dirname, '..', '.env.local') })

const MODEL = 'claude-opus-5-5'

interface SectionRow {
  section_name: string
  section_type: string | null
  section_order: number
  content: { text?: string; notes?: string } | null
  pattern_instructions: { step_number: number; instruction_text: string }[]
}

const PROMPT = `Below is the text of a knitting pattern, section by section.

Find the reminders: notes the knitter has to keep in mind after reading past them. Typical ones are a technique to use whenever something happens (for example "Use the German Short Row technique when working short rows, meaning when the pattern says to "turn""), a "Note:" or "Important:" remark, or guidance that applies "throughout" or "from now on".

Do NOT include a sentence that only describes the step it is in ("Now you will work short rows to shape the neck"), optional alternatives or tips, advice about washing or finished length, ordinary step text, sizing advice, yarn or gauge information, or general designer commentary. Most patterns have zero to three reminders.

Respond with ONLY a JSON array, no prose or code fences. Each item:
{"text": "<the note, copied character for character from the text below>", "sections": ["<every section name the note matters in>"], "trigger": "<optional single word in the instructions that calls for it, e.g. turn; omit when it applies to every step>"}

Return [] when there are none.`

function patternText(sections: SectionRow[]): string {
  return sections
    .map((s) => {
      const body =
        s.section_type === 'written_instructions' || !s.section_type
          ? [...s.pattern_instructions]
              .sort((a, b) => a.step_number - b.step_number)
              .map((i) => `Step ${i.step_number}: ${i.instruction_text}`)
              .join('\n')
          : [s.content?.text, s.content?.notes].filter(Boolean).join('\n')
      return `## ${s.section_name}\n${body}`
    })
    .join('\n\n')
}

async function main() {
  const force = process.argv.includes('--force')
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env.local')
  }
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY must be set in .env.local')
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const client = new Anthropic()

  let query = supabase.from('pattern_details').select('id, pattern_id, patterns!inner(name)')
  if (!force) query = query.is('reminders', null)
  const { data: rows, error } = await query
  if (error) throw new Error(`Could not list patterns: ${error.message}`)

  console.log(`${rows?.length ?? 0} pattern(s) to check${force ? ' (--force)' : ''}`)
  let found = 0
  let failed = 0

  for (const row of rows ?? []) {
    const name = (row.patterns as unknown as { name: string }).name
    const label = `${name} (${row.pattern_id.slice(0, 8)})`
    try {
      const { data: sections, error: sectionsError } = await supabase
        .from('pattern_sections')
        .select('section_name, section_type, section_order, content, pattern_instructions(step_number, instruction_text)')
        .eq('pattern_id', row.pattern_id)
        .order('section_order')
        .returns<SectionRow[]>()
      if (sectionsError) throw new Error(sectionsError.message)

      const text = patternText(sections ?? [])
      const message = await client.messages.create({
        model: MODEL,
        max_tokens: 16000,
        messages: [{ role: 'user', content: `${PROMPT}\n\n<pattern>\n${text}\n</pattern>` }],
      })
      if (message.stop_reason === 'refusal') throw new Error('request was declined')
      const reply = message.content
        .filter((b): b is Anthropic.TextBlock => b.type === 'text')
        .map((b) => b.text)
        .join('')
        .trim()
        .replace(/^```(?:json)?\s*|\s*```$/g, '')

      const names = new Map((sections ?? []).map((s) => [s.section_name.toLowerCase(), s.section_name]))
      const reminders: PatternReminder[] = parseReminders(JSON.parse(reply)).flatMap((r) => {
        if (!findSpan(text, r.text)) {
          console.log(`    skipped (not found verbatim): ${r.text.slice(0, 60)}…`)
          return []
        }
        const sectionsKept = r.sections.flatMap((s) => names.get(s.toLowerCase()) ?? [])
        return sectionsKept.length ? [{ ...r, sections: sectionsKept }] : []
      })

      const { error: updateError } = await supabase
        .from('pattern_details')
        .update({ reminders })
        .eq('id', row.id)
      if (updateError) throw new Error(`update failed: ${updateError.message}`)

      console.log(`  ✓ ${label}: ${reminders.length} reminder(s)`)
      for (const r of reminders) {
        console.log(`      [${r.sections.join(', ')}${r.trigger ? ` · "${r.trigger}"` : ''}] ${r.text}`)
      }
      found += reminders.length
    } catch (err) {
      console.error(`  ✗ ${label}:`, err instanceof Error ? err.message : err)
      failed++
    }
  }

  console.log(`\nDone: ${found} reminder(s) found, ${failed} failed.`)
  if (failed > 0) process.exitCode = 1
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
