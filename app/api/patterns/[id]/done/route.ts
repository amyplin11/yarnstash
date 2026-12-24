import { NextRequest, NextResponse } from 'next/server'
import { getRequestUser } from '@/lib/auth/require-user'

type Context = { params: Promise<{ id: string }> }

/**
 * Whether a pattern is finished. PUT marks it done now, DELETE marks it not
 * done; both answer `{ wip }`, the progress row. Everything else on the row
 * (step, size, bookmark) is left alone, so un-finishing picks up where it was.
 */
export async function PUT(_request: NextRequest, context: Context) {
  return setCompletedAt(context, new Date().toISOString())
}

export async function DELETE(_request: NextRequest, context: Context) {
  return setCompletedAt(context, null)
}

async function setCompletedAt({ params }: Context, completedAt: string | null) {
  try {
    const { id } = await params
    const { supabase, userId } = await getRequestUser()
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { data: pattern } = await supabase
      .from('patterns')
      .select('id')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle()
    if (!pattern) {
      return NextResponse.json({ error: 'Pattern not found' }, { status: 404 })
    }

    // No unique key on (user_id, pattern_id): find the row, then write it.
    const { data: existing, error: findError } = await supabase
      .from('user_pattern_progress')
      .select('id')
      .eq('pattern_id', id)
      .eq('user_id', userId)
      .limit(1)
      .maybeSingle()
    if (findError) throw findError
    if (!existing && completedAt === null) return NextResponse.json({ wip: null })

    const table = supabase.from('user_pattern_progress')
    const { data: wip, error } = await (existing
      ? table.update({ completed_at: completedAt }).eq('id', existing.id)
      : table.insert({ user_id: userId, pattern_id: id, completed_at: completedAt })
    )
      .select()
      .single()
    if (error) throw error

    return NextResponse.json({ wip })
  } catch (error) {
    console.error('Error saving whether the pattern is done:', error)
    // Unknown column: the migration that guarantees completed_at hasn't run.
    const code = (error as { code?: string } | null)?.code
    if (code === '42703' || code === 'PGRST204') {
      return NextResponse.json(
        { error: 'This needs a database update first: run npm run db:push, then try again.' },
        { status: 503 }
      )
    }
    return NextResponse.json({ error: 'Could not save that. Please try again.' }, { status: 500 })
  }
}
