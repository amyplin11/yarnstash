import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * The "Gauge swatch" section: three steps at the very start of a pattern
 * (knit a swatch, wash and block it, measure it), written from the gauge the
 * pattern gives. Patterns state their gauge but go straight to casting on;
 * this puts checking it first, in the overview and in step-by-step.
 *
 * It is stored as an ordinary section with section_order 0 (extracted
 * sections start at 1), so notes, the bookmark and the saved place work on it
 * like any other step. The text is ours, not the designer's; the section's
 * description says so.
 */

export const GAUGE_SWATCH_SECTION_NAME = 'Gauge swatch'
export const GAUGE_SWATCH_DESCRIPTION = 'Added by YarnStash, before you cast on'

export interface GaugeDetails {
  gauge_stitches?: number | null
  gauge_rows?: number | null
  gauge_needle_size?: string | null
  gauge_notes?: string | null
}

/** True when a pattern already covers swatching in a section of its own. */
export function hasSwatchSection(sectionNames: string[]): boolean {
  return sectionNames.some((n) => /swatch|gauge|tension/i.test(n))
}

/** The stitch the gauge is measured in, as "in stockinette stitch", if stated. */
function swatchStitch(notes: string): string {
  const n = notes.toLowerCase()
  if (/stockinette|stocking ?stitch/.test(n)) return 'in stockinette stitch'
  if (/moss stitch/.test(n)) return 'in moss stitch'
  if (/garter/.test(n)) return 'in garter stitch'
  if (/seed stitch/.test(n)) return 'in seed stitch'
  return 'in the stitch the gauge is given in'
}

/** The swatch steps for a pattern, or null if it gives no gauge to check. */
export function gaugeSwatchSteps(details: GaugeDetails | null | undefined): string[] | null {
  if (!details) return null
  const sts = details.gauge_stitches ?? null
  const rows = details.gauge_rows ?? null
  const needle = details.gauge_needle_size?.trim() || null
  const notes = details.gauge_notes?.trim() || ''
  if (!sts && !rows && !/\d/.test(notes)) return null

  // The pattern's own words when they state the numbers; otherwise ours.
  const target = /\d+\s*(sts|stitches)/i.test(notes)
    ? notes
    : [
        [sts && `${sts} sts`, rows && `${rows} rows`].filter(Boolean).join(' x '),
        '= 10 x 10 cm [4 x 4 inches]',
        notes ? `(${notes})` : needle ? `on a ${needle} needle` : '',
      ]
        .filter(Boolean)
        .join(' ')

  const castOn = sts
    ? `cast on ${sts + 10} sts (10 cm [4 inches] of stitches plus a few extra, so you can measure away from the edges)`
    : 'cast on enough stitches for about 15 cm [6 inches]'

  return [
    `Before you cast on, knit a gauge swatch to check that your stitches come out the size the pattern expects.\n` +
      `Using the needle the gauge calls for${needle ? ` (${needle})` : ''}, ${castOn}. ` +
      `Work ${swatchStitch(notes)} until the piece measures about 12 cm [5 inches], then bind off loosely.`,
    `Wash and block the swatch the way you will treat the finished piece, and let it dry completely before you measure it.`,
    `Lay the swatch flat without stretching it. Count the stitches and rows over 10 cm [4 inches] in the middle of the swatch, away from the edges.\n` +
      `The pattern's gauge: ${target}\n` +
      `More stitches than that over 10 cm: your knitting is tighter, so try a larger needle. ` +
      `Fewer stitches: it is looser, so try a smaller needle. Swatch again until the stitch count matches; it matters more than the row count.`,
  ]
}

/**
 * Adds the Gauge swatch section to a saved pattern, unless it has no gauge
 * or already covers swatching. Returns whether it was added.
 */
export async function addGaugeSwatchSection(
  supabase: SupabaseClient,
  patternId: string,
  details: GaugeDetails | null | undefined,
  existingSectionNames: string[]
): Promise<boolean> {
  if (hasSwatchSection(existingSectionNames)) return false
  const steps = gaugeSwatchSteps(details)
  if (!steps) return false

  const { data: section, error } = await supabase
    .from('pattern_sections')
    .insert({
      pattern_id: patternId,
      section_name: GAUGE_SWATCH_SECTION_NAME,
      section_order: 0,
      description: GAUGE_SWATCH_DESCRIPTION,
      section_type: 'written_instructions',
    })
    .select('id')
    .single()
  if (error || !section) throw new Error(`Gauge swatch section failed to save: ${error?.message ?? 'unknown error'}`)

  const { error: stepsError } = await supabase.from('pattern_instructions').insert(
    steps.map((text, i) => ({
      section_id: section.id,
      step_number: i + 1,
      instruction_text: text,
      measurement_target: i === 0 ? '12 cm [5 inches]' : null,
    }))
  )
  if (stepsError) {
    await supabase.from('pattern_sections').delete().eq('id', section.id)
    throw new Error(`Gauge swatch steps failed to save: ${stepsError.message}`)
  }
  return true
}
