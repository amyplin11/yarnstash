import type { ReactNode } from 'react'

type Doodle =
  | 'cardigan' | 'sweater' | 'vest' | 'dress' | 'socks' | 'mittens' | 'hat'
  | 'cowl' | 'shawl' | 'scarf' | 'blanket' | 'bag' | 'toy' | 'yarn'

/**
 * First match wins, so the specific sit above the general: "cardigan sweater"
 * is a cardigan, and "top" only counts once "top-down sweater" is ruled out.
 */
const KINDS: [RegExp, Doodle][] = [
  [/cardigan|jacket|\bcoat/, 'cardigan'],
  [/sweater|pullover|jumper|raglan/, 'sweater'],
  [/\bvest|slipover|camisole|\btank|\btee\b|t-shirt|\btops?\b(?!-)/, 'vest'],
  [/dress|skirt|romper/, 'dress'],
  [/\bsock|stocking|slipper|bootie/, 'socks'],
  [/mitten|\bmitts?\b|glove|wrist/, 'mittens'],
  [/\bhats?\b|beanie|bonnet|beret|\bcaps?\b|balaclava|headband/, 'hat'],
  [/cowl|snood|neck ?warmer/, 'cowl'],
  [/shawl|\bwrap|stole|poncho|\bcape/, 'shawl'],
  [/scar(f|ves)/, 'scarf'],
  [/blanket|afghan|\bthrow\b|cushion|pillow/, 'blanket'],
  [/\bbag|tote|purse|pouch/, 'bag'],
  [/\btoy|amigurumi|\bdoll|stuffed/, 'toy'],
]

/** The type is free text off the PDF; the name is the next best clue. */
function doodleFor(type?: string, name?: string): Doodle {
  for (const text of [type, name]) {
    const found = text && KINDS.find(([re]) => re.test(text.toLowerCase()))
    if (found) return found[1]
  }
  return 'yarn'
}

/** Accent lines: ribbing, stitches and stripes, in the thread color. */
const Thread = ({ d }: { d: string }) => <path d={d} fill="none" className="stroke-terracotta" strokeWidth={1.5} />

/** Drawn on a 120 × 90 page: bodies filled like paper, details in thread. */
const DRAWINGS: Record<Doodle, ReactNode> = {
  sweater: (
    <>
      <path d="M48 17c-6 1-11 3-15 6-5 9-9 23-12 38l11 3c2-9 4-16 7-22 1 11 1 21 0 32 14 2 29 2 42 0-1-11-1-21 0-32 3 6 5 13 7 22l11-3c-3-15-7-29-12-38-4-3-9-5-15-6-6 6-18 6-24 0z" />
      <path d="M48 17c5 9 19 9 24 0l-3-5c-4 6-14 6-18 0z" />
      <Thread d="M23 57l10 3M87 60l10-3M40 68c13 2 27 2 40 0M44 69v5M50 70v5M56 70v5M62 70v5M68 70v5M74 69v5" />
      <Thread d="M47 38l3 4 3-4 3 4 3-4 3 4 3-4 3 4 3-4" />
    </>
  ),
  cardigan: (
    <>
      <path d="M48 16c-6 1-11 3-15 6-5 9-9 23-12 38l11 3c2-9 4-16 7-22 1 11 1 21 0 32 7 1 14 1.5 21 1.5s14-.5 21-1.5c-1-11-1-21 0-32 3 6 5 13 7 22l11-3c-3-15-7-29-12-38-4-3-9-5-15-6L60 40z" />
      <path d="M60 40c.5 11 .5 23 0 34.5M48 16c7-3 17-3 24 0" fill="none" />
      <Thread d="M23 56l10 3M87 59l10-3M40 68c6 1 11 1.3 17 1.3M63 69.3c6 0 11-.3 17-1.3M52 17l8 15 8-15" />
      <g className="fill-terracotta" stroke="none"><circle cx="64" cy="46" r="1.7" /><circle cx="64" cy="54" r="1.7" /><circle cx="64" cy="62" r="1.7" /></g>
    </>
  ),
  vest: (
    <>
      <path d="M44 14c0 10-2 17-7 23 2 12 2 25 1 38 14 2 30 2 44 0-1-13-1-26 1-38-5-6-7-13-7-23l-8-1c-1 11-4 17-8 17s-7-6-8-17z" />
      <Thread d="M38 68c14 2 30 2 44 0M43 69v6M49 70v6M55 70v6M61 70v6M67 70v6M73 69v6M48 14c1 13 5 20 12 20s11-7 12-20" />
      <Thread d="M44 50l4-4 4 4 4-4 4 4 4-4 4 4 4-4 4 4" />
    </>
  ),
  dress: (
    <>
      <path d="M46 13c-1 9-4 14-7 17 5 5 7 9 7 14-5 11-11 22-16 32 19 4 41 4 60 0-5-10-11-21-16-32 0-5 2-9 7-14-3-3-6-8-7-17l-7-1c-3 7-11 7-14 0z" />
      <Thread d="M46 44c9 2 19 2 28 0M34 69c17 3 35 3 52 0M38 61l4 4 5-3 5 4 5-3 5 3 5-3 5 3 5-4 4 3" />
    </>
  ),
  socks: (
    <>
      <path d="M64 12c6-1 13-1 19 0 0 12 0 22 2 31 2 8 11 11 16 16 5 6 0 14-8 13-10-1-21-6-26-14-4-7-2-14-2-22 0-8 0-16-1-24z" />
      <path d="M30 15c6-1 13-1 19 0 0 12 0 22 2 31 2 8 11 11 16 16 5 6 0 14-8 13-10-1-21-6-26-14-4-7-2-14-2-22 0-8 0-16-1-24z" />
      <Thread d="M30 22c7 1 13 1 19 0M35 15v7M40 15v7M45 15v7M64 19c7 1 13 1 19 0M69 12v7M74 12v7M79 12v7M34 60c7 0 13-4 16-12M61 74c-1-6 2-11 7-12M68 57c7 0 13-4 16-12M95 71c-1-6 2-11 7-12" />
    </>
  ),
  mittens: (
    <>
      <path d="M33 75c-1-7-1-12-2-17-5-4-10-9-13-14-2-5 4-8 8-5l6 6c-1-9 0-19 3-24 5-8 16-7 20 1 4 9 4 26 1 53-8 1-16 1-23 0z" />
      <path d="M87 75c1-7 1-12 2-17 5-4 10-9 13-14 2-5-4-8-8-5l-6 6c1-9 0-19-3-24-5-8-16-7-20 1-4 9-4 26-1 53 8 1 16 1 23 0z" />
      <Thread d="M31 63c8 1.5 17 1.5 26 0M37 64v11M43 64.5v11M49 64.5v11M63 63c9 1.5 18 1.5 26 0M71 64.5v11M77 64.5v11M83 64v11" />
      <Thread d="M45 31v14M39 34.5l12 7M51 34.5l-12 7M75 31v14M69 34.5l12 7M81 34.5l-12 7" />
    </>
  ),
  hat: (
    <>
      <circle cx="60" cy="16" r="8" />
      <path d="M31 60c-1-22 10-37 29-37s30 15 29 37z" />
      <path d="M28 59c21-3 43-3 64 0 2 5 2 10 0 15-21 3-43 3-64 0-2-5-2-10 0-15z" />
      <Thread d="M36 59v15M44 58v16M52 57.5v17M60 57.5v17M68 57.5v17M76 58v16M84 59v15M54 12l5 4M60 10v6M66 12l-5 4" />
      <Thread d="M38 47l5-5 5 5 6-5 6 5 6-5 6 5 5-5 5 5" />
    </>
  ),
  cowl: (
    <>
      <path d="M31 27c-6 13-7 28-3 42 18 9 46 9 64 0 4-14 3-29-3-42z" />
      <ellipse cx="60" cy="27" rx="29" ry="10" />
      <ellipse cx="60" cy="28" rx="22" ry="5.5" className="fill-parchment-deep" />
      <Thread d="M28 44c18 9 46 9 64 0M27 56c18 9 48 9 66 0M40 40c-1 4-1 7-1 9M60 43v8M80 40c1 4 1 7 1 9" />
    </>
  ),
  shawl: (
    <>
      <path d="M12 22c31 7 65 7 96 0-11 22-29 41-48 53-19-12-37-31-48-53z" />
      <Thread d="M23 31c25 5 49 5 74 0M32 43c19 4 37 4 56 0M44 56c11 2 21 2 32 0M60 27v43" />
      <Thread d="M12 22l-3 8M20 35l-4 7M30 48l-5 6M42 61l-5 6M60 75v8M78 61l5 6M90 48l5 6M100 35l4 7M108 22l3 8" />
    </>
  ),
  scarf: (
    <>
      <path d="M66 36c6 9 9 20 10 35 5 1 11 0 16-1-2-17-6-28-13-38z" />
      <path d="M41 37c-1 13-4 26-9 37 5 2 11 4 17 4 5-13 8-26 9-40z" />
      <path d="M34 23c14-9 38-9 52 0 5 5 4 12-1 16-15 7-35 7-50 0-5-4-6-11-1-16z" />
      <path d="M43 24c10-5 24-5 34 0-9 5-25 5-34 0z" className="fill-parchment-deep" />
      <Thread d="M38 57l17 4M36 64l17 4M74 54l14-3M75 61l15-3M32 74l-2 7M38 76l-2 7M44 78l-1 6M49 78l-1 6M77 71v7M82 71l1 7M87 71l1 7M92 70l2 7" />
    </>
  ),
  blanket: (
    <>
      <path d="M24 31c-5 1-7 6-6 11v23c0 6 4 9 9 9h66c6 0 9-4 9-9V40c0-6-3-9-9-9z" />
      <path d="M24 31c-3-8 1-15 9-15h60c7 0 10 5 9 12 0 7-3 11-9 11H31c-5 0-8-3-7-8z" />
      <Thread d="M33 24h58M33 31h58M19 50c28 1 55 1 83 0M19 61c28 1 55 1 83 0" />
      <Thread d="M30 74v7M39 74v7M48 74v7M57 74v7M66 74v7M75 74v7M84 74v7M93 74v7" />
    </>
  ),
  bag: (
    <>
      <path d="M42 36c-1-31 37-31 36 0" fill="none" strokeWidth={4.5} />
      <path d="M30 35c20 3 40 3 60 0 4 12 5 25 3 36-21 5-45 5-66 0-2-11-1-24 3-36z" />
      <Thread d="M30 42c20 3 40 3 60 0M36 52l6 6 6-6 6 6 6-6 6 6 6-6 6 6 6-6M36 61l6 6 6-6 6 6 6-6 6 6 6-6 6 6 6-6" />
    </>
  ),
  toy: (
    <>
      <circle cx="44" cy="18" r="7" /><circle cx="76" cy="18" r="7" />
      <path d="M41 50c-9 1-14 8-11 13s10 2 14-3M79 50c9 1 14 8 11 13s-10 2-14-3" />
      <path d="M44 48c-5 9-5 21 1 28 9 4 21 4 30 0 6-7 6-19 1-28z" />
      <path d="M60 13c-14 0-23 8-23 19s9 18 23 18 23-7 23-18-9-19-23-19z" />
      <g className="fill-ink" stroke="none"><circle cx="51" cy="29" r="2" /><circle cx="69" cy="29" r="2" /></g>
      <Thread d="M57 35h6l-3 3.5zM60 38.5c-1 4-5 4-6 1.5M60 38.5c1 4 5 4 6 1.5M52 60c5 2 11 2 16 0M51 67c6 2 12 2 18 0" />
    </>
  ),
  yarn: (
    <>
      <path d="M22 12l52 54M98 12L46 66" fill="none" strokeWidth={3} />
      <circle cx="21" cy="11" r="3.5" className="fill-terracotta" /><circle cx="99" cy="11" r="3.5" className="fill-terracotta" />
      <circle cx="60" cy="49" r="26" />
      <Thread d="M39 35c13-8 30-6 43 5M35 45c15-9 36-6 50 8M35 55c14-8 31-5 44 11M41 66c8-4 17-3 24 7M69 25c-8 13-10 30-5 48M78 31c-7 12-9 26-6 40" />
      <path d="M78 67c8 9 17 9 24 4 5-4 9-2 10 2" fill="none" className="stroke-terracotta" />
    </>
  ),
}

/**
 * Stands in for a pattern's photo on its card: a little line drawing of what
 * the pattern makes, in the photo's 4:3 frame. A ball of yarn when neither the
 * type nor the name says.
 */
export function PatternDoodle({ type, name }: { type?: string; name?: string }) {
  return (
    <div aria-hidden="true" className="texture-dots flex aspect-[4/3] w-full items-center justify-center bg-parchment-deep">
      <svg
        viewBox="0 0 120 90"
        className="h-3/4 w-3/4 -rotate-2 fill-surface stroke-ink"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {DRAWINGS[doodleFor(type, name)]}
      </svg>
    </div>
  )
}
