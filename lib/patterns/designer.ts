/**
 * Designers are free text read off each PDF, not rows of their own, so two
 * patterns share a designer when the names match apart from case, spacing and
 * punctuation: "Okkels (PetiteKnit)" and "Okkels / PetiteKnit" are one person.
 */
const normalize = (name: string | null | undefined) => (name ?? '').toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(' ') ?? ''

export function sameDesigner(a: string | null | undefined, b: string | null | undefined): boolean {
  return normalize(a) !== '' && normalize(a) === normalize(b)
}

export function designerPath(designer: string): string {
  return `/patterns/designer/${encodeURIComponent(designer.trim())}`
}
