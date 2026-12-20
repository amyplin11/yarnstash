/**
 * Adds the "Gauge swatch" section (lib/patterns/gauge-swatch.ts) to patterns
 * extracted before it existed. New uploads get it from the extraction worker.
 *
 * Skips patterns with no gauge and patterns that already have a swatch or
 * gauge section of their own, so it is safe to re-run.
 *
 * Usage:
 *   tsx scripts/backfill-gauge-swatch.ts
 */

import { config } from 'dotenv'
import path from 'path'
import { createClient } from '@supabase/supabase-js'
import { addGaugeSwatchSection } from '../lib/patterns/gauge-swatch'

config({ path: path.resolve(__dirname, '..', '.env.local') })

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env.local')
  }
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

  const { data: patterns, error } = await supabase
    .from('patterns')
    .select(
      'id, name, pattern_details(gauge_stitches, gauge_rows, gauge_needle_size, gauge_notes), pattern_sections(section_name)'
    )
    .order('created_at')
  if (error) throw new Error(`Could not list patterns: ${error.message}`)

  let added = 0
  let failed = 0
  for (const p of patterns ?? []) {
    const label = `${p.name} (${p.id.slice(0, 8)})`
    const details = Array.isArray(p.pattern_details) ? p.pattern_details[0] : p.pattern_details
    try {
      const ok = await addGaugeSwatchSection(
        supabase,
        p.id,
        details,
        (p.pattern_sections ?? []).map((s: { section_name: string }) => s.section_name)
      )
      console.log(ok ? `  ✓ ${label}` : `  – ${label}: no gauge, or already has a swatch section`)
      if (ok) added++
    } catch (err) {
      console.error(`  ✗ ${label}:`, err instanceof Error ? err.message : err)
      failed++
    }
  }
  console.log(`\nDone: added to ${added} pattern(s), ${failed} failed.`)
  if (failed > 0) process.exitCode = 1
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
