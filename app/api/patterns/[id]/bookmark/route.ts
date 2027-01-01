import { NextRequest, NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getRequestUser } from '@/lib/auth/require-user'

/** Longest instruction text we'd expect; an offset past it is bad input. */
const MAX_OFFSET = 100_000

/**
 * The knitter's one bookmark in a pattern: a word in a step's text.
 *
 * PUT `{ instruction_id, offset }` places it (moving any earlier one) and also
 * moves the saved place to that step, so Continue opens step-by-step there.
 * With `keep_place: true` the saved place stays put, for undoing a removal.
 * DELETE removes it. Both answer `{ wip }`, the updated progress row.
 *
 * Stored on `user_pattern_progress`, which has no unique key on
 * (user_id, pattern_id), so this finds the row first and inserts only when
 * there is none, as the /wip route does.
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const { supabase, userId } = await getRequestUser()
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    let body: { instruction_id?: unknown; offset?: unknown; keep_place?: unknown }
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }
    const instructionId = typeof body.instruction_id === 'string' ? body.instruction_id : null
    const offset = typeof body.offset === 'number' ? body.offset : NaN
    if (!instructionId || !Number.isInteger(offset) || offset < 0 || offset > MAX_OFFSET) {
      return NextResponse.json(
        { error: 'instruction_id and a whole-number offset are required' },
        { status: 400 }
      )
    }

    // The step must belong to this pattern (RLS already limits it to the
    // caller's own patterns).
    const { data: instruction } = await supabase
      .from('pattern_instructions')
      .select('id, section_id, pattern_sections!inner(pattern_id)')
      .eq('id', instructionId)
      .eq('pattern_sections.pattern_id', id)
      .maybeSingle()
    if (!instruction) {
      return NextResponse.json({ error: 'Step not found in this pattern' }, { status: 404 })
    }

    const now = new Date().toISOString()
    const fields = {
      bookmark_instruction_id: instructionId,
      bookmark_offset: offset,
      bookmark_set_at: now,
      ...(body.keep_place === true
        ? {}
        : {
            current_instruction_id: instructionId,
            current_section_id: instruction.section_id,
            last_worked_at: now,
          }),
    }
    return await writeProgress(supabase, userId, id, fields)
  } catch (error) {
    console.error('Error in PUT /api/patterns/[id]/bookmark:', error)
    return NextResponse.json({ error: 'Failed to save bookmark' }, { status: 500 })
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
    return await writeProgress(supabase, userId, id, {
      bookmark_instruction_id: null,
      bookmark_offset: null,
      bookmark_set_at: null,
    }, { insertIfMissing: false })
  } catch (error) {
    console.error('Error in DELETE /api/patterns/[id]/bookmark:', error)
    return NextResponse.json({ error: 'Failed to remove bookmark' }, { status: 500 })
  }
}

async function writeProgress(
  supabase: SupabaseClient,
  userId: string,
  patternId: string,
  fields: Record<string, unknown>,
  { insertIfMissing = true }: { insertIfMissing?: boolean } = {}
) {
  const { data: existing, error: findError } = await supabase
    .from('user_pattern_progress')
    .select('id')
    .eq('pattern_id', patternId)
    .eq('user_id', userId)
    .limit(1)
    .maybeSingle()
  if (findError) {
    console.error('Error finding progress row:', findError)
    return NextResponse.json({ error: 'Failed to save bookmark' }, { status: 500 })
  }

  if (!existing && !insertIfMissing) {
    return NextResponse.json({ wip: null })
  }

  const { data: wip, error } = existing
    ? await supabase
        .from('user_pattern_progress')
        .update(fields)
        .eq('id', existing.id)
        .select()
        .single()
    : await supabase
        .from('user_pattern_progress')
        .insert({ user_id: userId, pattern_id: patternId, ...fields })
        .select()
        .single()

  if (error) {
    console.error('Error writing bookmark:', error)
    return NextResponse.json({ error: 'Failed to save bookmark' }, { status: 500 })
  }
  return NextResponse.json({ wip })
}
