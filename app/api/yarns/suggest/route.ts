import { NextRequest, NextResponse } from 'next/server'
import { getRequestUser } from '@/lib/auth/require-user'
import { peekBrandIndex, searchBrands, warmBrandIndex } from '@/lib/yarns/brand-index'
import { toPrefixTsQuery } from '@/lib/yarns/search-query'
import { mapWeightName, type YarnSuggestion } from '@/lib/types'

const MIN_QUERY_LENGTH = 2
const MAX_BRANDS = 4
const MAX_YARNS = 6
/** With `scope=all`: a picker for yarn already used, so a longer list. */
const MAX_YARNS_ALL = 25

interface SuggestionRow {
  ravelry_id: number
  name: string
  yarn_company_name: string | null
  yarn_weight_name: string | null
  first_photo_url: string | null
}

export async function GET(request: NextRequest) {
  const query = (request.nextUrl.searchParams.get('q') || '').trim()

  // The catalog search only suggests yarn you can still buy. `scope=all` also
  // includes discontinued yarn, for recording what a project was knit with.
  const all = request.nextUrl.searchParams.get('scope') === 'all'

  const empty = { brands: [], yarns: [] }

  if (query.length < MIN_QUERY_LENGTH) {
    return NextResponse.json(empty)
  }

  const tsQuery = toPrefixTsQuery(query)
  if (!tsQuery) {
    return NextResponse.json(empty)
  }

  try {
    const { supabase, userId } = await getRequestUser()

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    let dbQuery = supabase
      .from('yarns')
      .select('ravelry_id, name, yarn_company_name, yarn_weight_name, first_photo_url')
      .textSearch('search_vector', tsQuery, { config: 'english' })
    if (!all) dbQuery = dbQuery.eq('discontinued', false)

    const { data, error } = await dbQuery
      .order('rating_average', { ascending: false, nullsFirst: false })
      .limit(all ? MAX_YARNS_ALL : MAX_YARNS)

    if (error) {
      console.error('Error fetching yarn suggestions:', error)
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    const yarns: YarnSuggestion[] = ((data || []) as SuggestionRow[]).map((row) => ({
      id: row.ravelry_id.toString(),
      name: row.name,
      // Left empty rather than a placeholder: the client builds a search query
      // from brand + name, and a fake brand would match nothing.
      brand: row.yarn_company_name || '',
      weight: mapWeightName(row.yarn_weight_name),
      imageUrl: row.first_photo_url || undefined,
    }))

    // Only use the brand index if it is already warm — a keystroke must never
    // block on the catalog sweep. Otherwise start it so later keystrokes have it.
    const index = peekBrandIndex()
    if (!index) {
      warmBrandIndex(supabase)
    }

    return NextResponse.json({
      brands: index ? searchBrands(index, query, MAX_BRANDS) : [],
      yarns,
    })
  } catch (error) {
    console.error('Error in GET /api/yarns/suggest:', error)
    return NextResponse.json({ error: 'Failed to load suggestions' }, { status: 500 })
  }
}
