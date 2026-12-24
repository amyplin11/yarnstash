/**
 * Names knitters use for a brand that differ from the company name the catalog
 * stores. Ravelry files DROPS yarn under its maker, Garnstudio, so a search for
 * "drops" would otherwise never find the brand.
 *
 * Keys are exact `yarn_company_name` values; aliases are lowercase.
 */
export const BRAND_ALIASES: Record<string, string[]> = {
  Garnstudio: ['drops', 'drops design'],
}

/** The catalog's name for a brand, given that name or one of its aliases. */
export function resolveBrandName(input: string): string {
  const wanted = input.trim().toLowerCase()

  for (const [name, aliases] of Object.entries(BRAND_ALIASES)) {
    if (name.toLowerCase() === wanted || aliases.includes(wanted)) return name
  }

  return input.trim()
}
