import { NextRequest, NextResponse } from 'next/server'
import { getRequestUser } from '@/lib/auth/require-user'
import { storagePathForPattern } from '@/lib/patterns/storage-path'
import { createAdminClient } from '@/lib/supabase/admin'
import { removePatternImages } from '@/lib/patterns/pattern-images'

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const { supabase, userId } = await getRequestUser()
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Fetch pattern
    const { data: pattern, error: patternError } = await supabase
      .from('patterns')
      .select('*')
      .eq('id', id)
      .eq('user_id', userId)
      .single()

    if (patternError || !pattern) {
      return NextResponse.json({ error: 'Pattern not found' }, { status: 404 })
    }

    // Fetch related data in parallel
    const [detailsRes, materialsRes, sectionsRes, wipRes] = await Promise.all([
      supabase
        .from('pattern_details')
        // Every column except raw_extraction, which holds the full Claude
        // response. It is kept so a pattern can be re-decomposed without
        // another extraction call, but nothing renders it and it is ~17KB of
        // JSON per pattern. Same treatment as raw_data in app/api/yarns/route.ts.
        .select(
          `id, pattern_id, sizes, finished_measurements,
           gauge_stitches, gauge_rows, gauge_needle_size, gauge_notes,
           needles, notions, abbreviations, created_at,
           construction_method, stitch_techniques, reminders`
        )
        .eq('pattern_id', id)
        .single(),
      supabase
        .from('pattern_materials')
        .select('*')
        .eq('pattern_id', id)
        .order('color_order'),
      supabase
        .from('pattern_sections')
        .select('*')
        .eq('pattern_id', id)
        .order('section_order'),
      supabase
        .from('user_pattern_progress')
        .select('*')
        .eq('pattern_id', id)
        .eq('user_id', userId)
        .single(),
    ])

    // Fetch instructions for each section
    const sectionIds = (sectionsRes.data || []).map((s: { id: string }) => s.id)
    let instructions: Record<string, unknown[]> = {}

    if (sectionIds.length > 0) {
      const { data: allInstructions } = await supabase
        .from('pattern_instructions')
        .select('*')
        .in('section_id', sectionIds)
        .order('step_number')

      if (allInstructions) {
        for (const instr of allInstructions) {
          if (!instructions[instr.section_id]) {
            instructions[instr.section_id] = []
          }
          instructions[instr.section_id].push(instr)
        }
      }
    }

    // Combine sections with their instructions
    const sections = (sectionsRes.data || []).map((section: { id: string }) => ({
      ...section,
      instructions: instructions[section.id] || [],
    }))

    return NextResponse.json({
      pattern,
      details: detailsRes.data || null,
      materials: materialsRes.data || [],
      sections,
      wip: wipRes.data || null,
    })
  } catch (error) {
    console.error('Error in GET /api/patterns/[id]:', error)
    return NextResponse.json({ error: 'Failed to fetch pattern' }, { status: 500 })
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const { supabase, userId } = await getRequestUser()
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Fetch the pattern to get the PDF path for storage cleanup
    const { data: pattern, error: fetchError } = await supabase
      .from('patterns')
      .select('id, user_id, storage_path, pdf_url')
      .eq('id', id)
      .eq('user_id', userId)
      .single()

    if (fetchError || !pattern) {
      return NextResponse.json({ error: 'Pattern not found' }, { status: 404 })
    }

    // Delete the pattern (cascades to details, materials, sections, instructions, glossary)
    const { error: deleteError } = await supabase
      .from('patterns')
      .delete()
      .eq('id', id)
      .eq('user_id', userId)

    if (deleteError) {
      console.error('Error deleting pattern:', deleteError)
      return NextResponse.json({ error: 'Failed to delete pattern' }, { status: 500 })
    }

    // Then the PDF. Row first: if this step fails the cost is an orphaned file,
    // whereas removing the PDF first and then failing the row delete would
    // leave a pattern whose "View PDF" link is dead.
    //
    // Runs on the caller's client, so the owner-folder DELETE policy on
    // storage.objects applies. RLS doesn't raise on a blocked delete, it just
    // removes nothing, so an empty result is the failure signal to log.
    const storagePath = storagePathForPattern(pattern)
    if (storagePath) {
      const { data: removed, error: removeError } = await supabase.storage
        .from('pattern-pdfs')
        .remove([storagePath])
      if (removeError || !removed?.length) {
        console.error(
          `Pattern ${id} deleted but its PDF was not removed from storage:`,
          removeError ?? 'no object removed'
        )
      }
    }

    // Then the images extracted from it, also after the row for the same
    // reason. They were written with the service-role client, so remove them
    // with it too rather than depending on the bucket's delete policy. The
    // pattern is already gone, so a failure here is logged, not returned.
    try {
      await removePatternImages(createAdminClient(), userId, pattern.id)
    } catch (error) {
      console.error(`Pattern ${id} deleted but its images were not removed:`, error)
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error in DELETE /api/patterns/[id]:', error)
    return NextResponse.json({ error: 'Failed to delete pattern' }, { status: 500 })
  }
}
