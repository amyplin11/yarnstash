/**
 * Finds a pattern's main photo in its PDF and turns it into a card-sized image.
 *
 * Pattern PDFs nearly always open with the finished piece, so the cover is
 * the largest image on the first page or two. Rather than copying that
 * image's raw bytes out of the PDF (which can be CMYK, carry a separate
 * transparency mask, be split into tiles, or be cropped by a clip path), the
 * page is rendered and cut to the image's on-page box: what comes out is
 * exactly what a reader sees.
 *
 * Returns null when no image is big enough to be a photo of the piece. A card
 * without a cover keeps its plain look, which beats a thumbnail of a page of
 * text.
 */

import sharp from 'sharp'

/** Pages searched for the photo. Covers sit at the front. */
const PAGES_TO_SEARCH = 2
/** An image must cover this share of the page to count as the main photo. */
const MIN_PAGE_SHARE = 0.12
/** Images smaller than this (in PDF points) on either side are decoration. */
const MIN_SIDE_POINTS = 100
/** Long edge of the stored cover, in pixels. Cards are ~400px wide at 2x. */
const COVER_LONG_EDGE = 1000
export const COVER_CONTENT_TYPE = 'image/webp'

type Rect = [number, number, number, number]

interface Candidate {
  pageIndex: number
  bbox: Rect
  area: number
}

function area([x0, y0, x1, y1]: Rect): number {
  return Math.max(0, x1 - x0) * Math.max(0, y1 - y0)
}

function intersect(a: Rect, b: Rect): Rect {
  return [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]
}

/** The largest photo-sized image block on the first pages, if any. */
function findCover(doc: import('mupdf').Document): Candidate | null {
  const pageCount = Math.min(doc.countPages(), PAGES_TO_SEARCH)

  for (let pageIndex = 0; pageIndex < pageCount; pageIndex++) {
    const page = doc.loadPage(pageIndex)
    const bounds = page.getBounds() as Rect
    const pageArea = area(bounds)
    let best: Candidate | null = null

    const text = page.toStructuredText('preserve-images')
    text.walk({
      onImageBlock(bbox) {
        // An image can bleed past the page edge; only the visible part counts.
        const visible = intersect(bbox as Rect, bounds)
        const w = visible[2] - visible[0]
        const h = visible[3] - visible[1]
        if (w < MIN_SIDE_POINTS || h < MIN_SIDE_POINTS) return
        const a = area(visible)
        if (a / pageArea < MIN_PAGE_SHARE) return
        if (!best || a > best.area) best = { pageIndex, bbox: visible, area: a }
      },
    })
    text.destroy()
    page.destroy()

    // The first page with a real photo wins: a later page's bigger image is
    // more likely a chart or a schematic than the cover shot.
    if (best) return best
  }
  return null
}

/**
 * Renders the main photo of a pattern PDF as a WebP, or returns null when
 * there isn't one. Throws only if the PDF can't be opened at all.
 */
export async function extractCoverImage(pdfBytes: Uint8Array): Promise<Buffer | null> {
  // mupdf ships as an ES module with a WASM core; importing it lazily keeps
  // it out of every route that doesn't make covers.
  const mupdf = await import('mupdf')
  const doc = mupdf.Document.openDocument(pdfBytes, 'application/pdf')

  try {
    const cover = findCover(doc)
    if (!cover) return null

    const [x0, y0, x1, y1] = cover.bbox
    const longSide = Math.max(x1 - x0, y1 - y0)
    // Render so the photo's long edge lands at the cover size, with a little
    // headroom for sharp to downsample from.
    const scale = Math.min(8, Math.max(1, (COVER_LONG_EDGE * 1.25) / longSide))

    const page = doc.loadPage(cover.pageIndex)
    const pixmap = page.toPixmap(
      mupdf.Matrix.scale(scale, scale),
      mupdf.ColorSpace.DeviceRGB,
      false,
      true
    )
    const png = pixmap.asPNG()
    const pageBounds = page.getBounds() as Rect
    pixmap.destroy()
    page.destroy()

    // Page coordinates start at the page box's origin, which isn't always 0,0.
    const left = Math.round((x0 - pageBounds[0]) * scale)
    const top = Math.round((y0 - pageBounds[1]) * scale)
    const width = Math.round((x1 - x0) * scale)
    const height = Math.round((y1 - y0) * scale)

    const image = sharp(Buffer.from(png))
    const meta = await image.metadata()
    const clampedWidth = Math.min(width, (meta.width ?? width) - left)
    const clampedHeight = Math.min(height, (meta.height ?? height) - top)
    if (clampedWidth <= 0 || clampedHeight <= 0) return null

    return await image
      .extract({ left, top, width: clampedWidth, height: clampedHeight })
      .resize(COVER_LONG_EDGE, COVER_LONG_EDGE, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer()
  } finally {
    doc.destroy()
  }
}

/** Where a pattern's cover lives in the `pattern-images` bucket. */
export function coverStoragePath(userId: string, pdfSha256: string): string {
  // Keyed by the PDF's hash, so every copy of one PDF (an S and an M upload)
  // shares one cover, and regenerating overwrites instead of piling up.
  return `${userId}/covers/${pdfSha256}.webp`
}

export const COVER_BUCKET = 'pattern-images'

/**
 * Makes and stores the cover for one PDF, returning its storage path, or null
 * when the PDF has no photo. Needs a service-role client: users can't write to
 * the bucket. Upserts, so running it twice for one PDF is harmless.
 */
export async function saveCoverImage(
  supabase: import('@supabase/supabase-js').SupabaseClient,
  { userId, pdfBytes, pdfSha256 }: { userId: string; pdfBytes: Uint8Array; pdfSha256: string }
): Promise<string | null> {
  const cover = await extractCoverImage(pdfBytes)
  if (!cover) return null

  const path = coverStoragePath(userId, pdfSha256)
  const { error } = await supabase.storage
    .from(COVER_BUCKET)
    .upload(path, cover, { contentType: COVER_CONTENT_TYPE, upsert: true })
  if (error) throw new Error(`Failed to store cover image: ${error.message}`)
  return path
}
