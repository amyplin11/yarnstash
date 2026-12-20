/**
 * Gives patterns uploaded before covers existed their card photo.
 *
 * New uploads get a cover from the extraction worker. This runs the same
 * step (lib/patterns/cover-image.ts) over every pattern whose
 * `cover_image_path` is still null: download its PDF, find the main photo,
 * store it in `pattern-images`, and record the path.
 *
 * Safe to re-run. Covers are keyed by the PDF's hash, so copies of one PDF
 * share a single image and a second run overwrites rather than duplicates.
 * PDFs with no photo are left null and simply retried next time.
 *
 * Usage:
 *   tsx scripts/backfill-cover-images.ts           # patterns with no cover yet
 *   tsx scripts/backfill-cover-images.ts --force   # regenerate every cover
 */

import { config } from 'dotenv'
import { createHash } from 'crypto'
import path from 'path'
import { createClient } from '@supabase/supabase-js'
import { saveCoverImage } from '../lib/patterns/cover-image'
import { storagePathForPattern } from '../lib/patterns/storage-path'

config({ path: path.resolve(__dirname, '..', '.env.local') })

interface PatternRow {
  id: string
  user_id: string
  name: string
  storage_path: string | null
  pdf_url: string | null
  pdf_sha256: string | null
  cover_image_path: string | null
}

async function main() {
  const force = process.argv.includes('--force')
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env.local')
  }
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

  let query = supabase
    .from('patterns')
    .select('id, user_id, name, storage_path, pdf_url, pdf_sha256, cover_image_path')
    .order('created_at')
  if (!force) query = query.is('cover_image_path', null)
  const { data, error } = await query.returns<PatternRow[]>()
  if (error) throw new Error(`Could not list patterns: ${error.message}`)

  const patterns = data ?? []
  console.log(`${patterns.length} pattern(s) to process${force ? ' (--force)' : ''}`)

  // One PDF can back several patterns (one per size). Make its cover once.
  const done = new Map<string, string | null>()
  let made = 0
  let none = 0
  let failed = 0

  for (const pattern of patterns) {
    const label = `${pattern.name} (${pattern.id.slice(0, 8)})`
    try {
      const storagePath = storagePathForPattern(pattern)
      if (!storagePath) {
        console.log(`  – ${label}: no stored PDF`)
        none++
        continue
      }

      const cacheKey = `${pattern.user_id}:${storagePath}`
      let coverPath = done.get(cacheKey)
      if (coverPath === undefined) {
        const { data: file, error: downloadError } = await supabase.storage
          .from('pattern-pdfs')
          .download(storagePath)
        if (downloadError || !file) throw new Error(`download failed: ${downloadError?.message ?? 'not found'}`)

        const pdfBytes = new Uint8Array(await file.arrayBuffer())
        const pdfSha256 = pattern.pdf_sha256 ?? createHash('sha256').update(pdfBytes).digest('hex')
        coverPath = await saveCoverImage(supabase, { userId: pattern.user_id, pdfBytes, pdfSha256 })
        done.set(cacheKey, coverPath)
      }

      if (!coverPath) {
        console.log(`  – ${label}: no photo in the PDF`)
        none++
        continue
      }

      const { error: updateError } = await supabase
        .from('patterns')
        .update({ cover_image_path: coverPath })
        .eq('id', pattern.id)
        .eq('user_id', pattern.user_id)
      if (updateError) throw new Error(`update failed: ${updateError.message}`)

      console.log(`  ✓ ${label}`)
      made++
    } catch (err) {
      console.error(`  ✗ ${label}:`, err instanceof Error ? err.message : err)
      failed++
    }
  }

  console.log(`\nDone: ${made} with a cover, ${none} without, ${failed} failed.`)
  if (failed > 0) process.exitCode = 1
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
