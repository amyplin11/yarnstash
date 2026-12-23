'use client'

import { useEffect, useMemo, useState } from 'react'
import type { YarnSuggestion } from '@/lib/types'
import { MAX_USED_FIELD_LENGTH } from '@/lib/patterns/note-used'
import { COMMON_COLORS } from '@/lib/yarns/common-colors'
import { ComboField, type ComboGroup, type ComboOption } from '@/app/components/ui/ComboField'

const DEBOUNCE_MS = 200
const MIN_QUERY_LENGTH = 2

interface StashRow {
  brand: string | null
  name: string | null
  colorway: string | null
  image_url: string | null
}

const fullName = (brand: string | null | undefined, name: string | null | undefined) =>
  [brand, name].filter(Boolean).join(' ')
const norm = (s: string) => s.trim().toLowerCase()
/** Every typed word appears somewhere in the text, in any order. */
const matches = (text: string, query: string) => {
  const t = norm(text)
  return norm(query).split(/\s+/).every((w) => t.includes(w))
}

/**
 * The yarn and colorway fields of the "yarn you used" form. Yarn suggests from
 * the knitter's stash, then the whole catalog; colorway from the stash colors
 * of that yarn, then other stash colors and everyday ones. Either takes
 * anything typed.
 */
export function YarnUsedFields({
  idPrefix,
  yarn,
  colorway,
  onChange,
  patternYarn,
  labelClassName,
  inputClassName,
  children,
}: {
  idPrefix: string
  yarn: string
  colorway: string
  onChange: (patch: { yarn?: string; colorway?: string }) => void
  /** The yarn the pattern calls for, offered first. */
  patternYarn?: string | null
  labelClassName: string
  inputClassName: string
  /** Sits beside the colorway field. */
  children?: React.ReactNode
}) {
  const [stash, setStash] = useState<StashRow[]>([])
  // Tagged with its query, so results are never shown against other text.
  const [catalog, setCatalog] = useState<{ query: string; yarns: YarnSuggestion[] }>({ query: '', yarns: [] })
  // Set once the field is typed in, so opening a saved note doesn't search.
  const [searching, setSearching] = useState(false)
  // Right after a pick, or on a saved value, show the full list rather than
  // only the thing already chosen.
  const [yarnTyped, setYarnTyped] = useState(false)
  const [colorTyped, setColorTyped] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetch('/api/stash')
      .then((res) => (res.ok ? res.json() : { yarns: [] }))
      .then((data) => {
        if (!cancelled) setStash(data.yarns ?? [])
      })
      .catch(() => {}) // Suggestions only; typing still works.
    return () => {
      cancelled = true
    }
  }, [])

  const query = yarnTyped ? yarn.trim() : ''
  useEffect(() => {
    if (query.length < MIN_QUERY_LENGTH) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      let yarns: YarnSuggestion[] = []
      try {
        const res = await fetch(`/api/yarns/suggest?scope=all&q=${encodeURIComponent(query)}`, {
          signal: controller.signal,
        })
        if (res.ok) yarns = (await res.json()).yarns ?? []
      } catch {
        if (controller.signal.aborted) return
      }
      setCatalog({ query, yarns })
      setSearching(false)
    }, DEBOUNCE_MS)
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [query])

  const stashYarns = useMemo(() => {
    const byName = new Map<string, { name: string; image: string | null; colors: string[] }>()
    for (const row of stash) {
      const name = fullName(row.brand, row.name)
      if (!name) continue
      const entry = byName.get(norm(name)) ?? { name, image: null, colors: [] }
      entry.image ??= row.image_url
      if (row.colorway && !entry.colors.some((c) => norm(c) === norm(row.colorway!))) entry.colors.push(row.colorway)
      byName.set(norm(name), entry)
    }
    return byName
  }, [stash])

  const yarnGroups: ComboGroup[] = []
  if (patternYarn && (!query || matches(patternYarn, query))) {
    yarnGroups.push({
      title: 'Pattern calls for',
      options: [{ key: `pattern:${patternYarn}`, label: patternYarn, leading: <Thumb /> }],
    })
  }
  yarnGroups.push({
    title: 'Your stash',
    options: [...stashYarns.values()]
      .filter((y) => !query || matches(y.name, query))
      .map((y) => ({
        key: `stash:${y.name}`,
        label: y.name,
        detail: y.colors.join(', ') || undefined,
        leading: <Thumb src={y.image} />,
      })),
  })
  if (query.length >= MIN_QUERY_LENGTH && catalog.query === query) {
    yarnGroups.push({
      title: 'Yarn catalog',
      options: catalog.yarns
        .filter((y) => !stashYarns.has(norm(fullName(y.brand, y.name))))
        .map((y) => ({
          key: `catalog:${y.id}`,
          label: fullName(y.brand, y.name),
          detail: y.weight === 'no-weight' ? undefined : y.weight.replace('-', ' '),
          leading: <Thumb src={y.imageUrl} />,
        })),
    })
  }

  const colorQuery = colorTyped ? colorway.trim() : ''
  const ofThisYarn = stashYarns.get(norm(yarn))?.colors ?? []
  const taken = new Set(ofThisYarn.map(norm))
  const otherStash: string[] = []
  for (const row of stash) {
    if (!row.colorway || taken.has(norm(row.colorway))) continue
    taken.add(norm(row.colorway))
    otherStash.push(row.colorway)
  }
  const colorOptions = (prefix: string, names: string[]): ComboOption[] =>
    names.filter((c) => !colorQuery || matches(c, colorQuery)).map((c) => ({ key: `${prefix}:${c}`, label: c }))
  const colorGroups: ComboGroup[] = [
    { title: 'In your stash, this yarn', options: colorOptions('this', ofThisYarn) },
    { title: 'Common colors', options: COMMON_COLORS
        .filter((c) => !taken.has(norm(c.name)) && (!colorQuery || matches(c.name, colorQuery)))
        .map((c) => ({
          key: `common:${c.name}`,
          label: c.name,
          leading: (
            <span
              aria-hidden="true"
              className="h-4 w-4 shrink-0 rounded-full border border-foreground/15"
              style={{ backgroundColor: c.hex }}
            />
          ),
        })) },
    { title: 'Other colors in your stash', options: colorOptions('other', otherStash) },
  ]

  return (
    <>
      <div>
        <label className={labelClassName} htmlFor={`${idPrefix}-yarn`}>Yarn</label>
        <ComboField
          id={`${idPrefix}-yarn`}
          autoFocus
          maxLength={MAX_USED_FIELD_LENGTH}
          value={yarn}
          onChange={(value) => {
            setYarnTyped(true)
            setSearching(value.trim().length >= MIN_QUERY_LENGTH && value.trim() !== catalog.query)
            onChange({ yarn: value })
          }}
          onPick={(option) => {
            setYarnTyped(false)
            setSearching(false)
            // A stash yarn you own in one color: fill that in too.
            const colors = stashYarns.get(norm(option.label))?.colors ?? []
            onChange({
              yarn: option.label.slice(0, MAX_USED_FIELD_LENGTH),
              ...(colors.length === 1 && !colorway.trim() ? { colorway: colors[0] } : {}),
            })
          }}
          groups={yarnGroups}
          loading={searching}
          placeholder="Search yarns, or type your own"
          inputClassName={inputClassName}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelClassName} htmlFor={`${idPrefix}-color`}>Colorway</label>
          <ComboField
            id={`${idPrefix}-color`}
            maxLength={MAX_USED_FIELD_LENGTH}
            value={colorway}
            onChange={(value) => {
              setColorTyped(true)
              onChange({ colorway: value })
            }}
            onPick={(option) => {
              setColorTyped(false)
              onChange({ colorway: option.label })
            }}
            groups={colorGroups}
            placeholder="Pick or type"
            inputClassName={inputClassName}
          />
        </div>
        {children}
      </div>
    </>
  )
}

function Thumb({ src }: { src?: string | null }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- small remote thumbnails, as in SearchAutocomplete
    <img src={src} alt="" className="h-8 w-8 shrink-0 rounded-md object-cover" />
  ) : (
    <span aria-hidden="true" className="h-8 w-8 shrink-0 rounded-md bg-parchment-deep" />
  )
}
