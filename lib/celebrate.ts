/** The app's palette: terracotta, sage, honey, blush and ink. */
const COLORS = ['#a8462c', '#8b9a7b', '#d1a02a', '#e8b4a2', '#5f6e51', '#1c1a17']
const PIECES = 150
const LIFE_MS = 3600
const GRAVITY = 1100 // px per second²

type Shape = 'ball' | 'strand' | 'scrap' | 'object'

/**
 * Little knitted things and tools, drawn in a 24 × 24 box around the origin:
 * a silhouette in the piece's color, then its details in pale thread.
 * `line` marks one drawn with strokes rather than filled.
 */
interface KnitObject {
  body: string
  detail: string
  line?: boolean
}

const OBJECTS: KnitObject[] = [
  // Sweater
  {
    body: 'M-4-9Q0-5 4-9L8-7L12 3L8 5L6 0V9H-6V0L-8 5L-12 3L-8-7Z',
    detail: 'M-6 6H6M-4-1L-2 1L0-1L2 1L4-1',
  },
  // Sock
  {
    body: 'M-6-11H2V0Q3 3 8 4Q12 6 10 9Q8 11 2 10Q-6 9-6 2Z',
    detail: 'M-6-7H2M-6 3Q-1 4 0-1M6 10Q5 6 8 4',
  },
  // Mitten
  {
    body: 'M-5 11V3L-10-2Q-11-6-7-5L-5-3Q-6-11 1-11Q8-11 7-2L6 11Z',
    detail: 'M-5 6H6M1-7V-1M-2-5.5L4-2.5M4-5.5L-2-2.5',
  },
  // Hat with a pompom
  {
    body: 'M-9 5Q-9-7 0-7Q9-7 9 5H10V10H-10V5ZM3-9A3 3 0 1 1-3-9A3 3 0 1 1 3-9Z',
    detail: 'M-9 5H9M-6 5V10M-2 5V10M2 5V10M6 5V10',
  },
  // Crossed needles
  { body: 'M-9-9L8 10M9-9L-8 10', detail: '', line: true },
  // Button
  {
    body: 'M8 0A8 8 0 1 1-8 0A8 8 0 1 1 8 0Z',
    detail: 'M5.5 0A5.5 5.5 0 1 1-5.5 0A5.5 5.5 0 1 1 5.5 0M-1.5-1.5L1.5 1.5M1.5-1.5L-1.5 1.5',
  },
]

interface Piece {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  angle: number
  spin: number
  sway: number
  color: string
  shape: Shape
  /** Which of OBJECTS, when `shape` is 'object'. */
  object: number
}

/**
 * Confetti for finishing a project: little sweaters, socks, needles and other
 * knitting things, balls of yarn, snipped strands and paper scraps, thrown up from both bottom corners. Draws on its own canvas over
 * the page and cleans up after itself, so it carries on through a change of
 * view. Does nothing for people who ask for reduced motion.
 */
export function celebrate() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const width = window.innerWidth
  const height = window.innerHeight
  const scale = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = width * scale
  canvas.height = height * scale
  canvas.setAttribute('aria-hidden', 'true')
  canvas.dataset.celebration = ''
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:60'
  document.body.appendChild(canvas)
  ctx.scale(scale, scale)

  const between = (a: number, b: number) => a + Math.random() * (b - a)
  // Enough speed to reach most of the way up, whatever the window's height.
  const throwSpeed = Math.sqrt(2 * GRAVITY * height)
  const paths = OBJECTS.map((o) => ({ body: new Path2D(o.body), detail: new Path2D(o.detail), line: o.line }))
  const pieces: Piece[] = Array.from({ length: PIECES }, (_, i) => {
    const fromLeft = i % 2 === 0
    const roll = Math.random()
    const shape: Shape = roll < 0.3 ? 'object' : roll < 0.45 ? 'ball' : roll < 0.65 ? 'strand' : 'scrap'
    return {
      x: fromLeft ? -10 : width + 10,
      y: height + 10,
      vx: (fromLeft ? 1 : -1) * between(0.08, 0.6) * width,
      vy: -throwSpeed * between(0.6, 1),
      size: shape === 'object' ? between(15, 22) : shape === 'ball' ? between(9, 15) : between(5, 9),
      // Objects stay roughly upright and turn slowly, so you can tell what they are.
      angle: shape === 'object' ? between(-0.6, 0.6) : between(0, Math.PI * 2),
      spin: shape === 'object' ? between(-1.2, 1.2) : between(-7, 7),
      sway: between(0, Math.PI * 2),
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      shape,
      object: Math.floor(Math.random() * OBJECTS.length),
    }
  })

  let start: number | null = null
  let last = 0
  const frame = (now: number) => {
    start ??= last = now
    const age = now - start
    // Capped, so a background tab doesn't come back to one giant leap.
    const dt = Math.min(now - last, 50) / 1000
    last = now
    if (age > LIFE_MS) {
      canvas.remove()
      return
    }

    ctx.clearRect(0, 0, width, height)
    ctx.globalAlpha = Math.min(1, (LIFE_MS - age) / 700)
    for (const p of pieces) {
      p.vy += GRAVITY * dt
      // Paper and yarn are light: they flutter down rather than drop.
      p.vy = Math.min(p.vy, p.shape === 'ball' ? 620 : 330)
      p.vx *= 1 - 0.7 * dt
      p.x += (p.vx + Math.sin(age / 260 + p.sway) * 35) * dt
      p.y += p.vy * dt
      p.angle += p.spin * dt
      draw(ctx, p, paths[p.object])
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

function draw(
  ctx: CanvasRenderingContext2D,
  { x, y, size, angle, color, shape }: Piece,
  object: { body: Path2D; detail: Path2D; line?: boolean }
) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.fillStyle = color
  ctx.strokeStyle = color
  ctx.lineCap = 'round'
  if (shape === 'object') {
    ctx.scale(size / 12, size / 12)
    ctx.lineJoin = 'round'
    if (object.line) {
      ctx.lineWidth = 1.8
      ctx.stroke(object.body)
      // The knobs at the needles' ends.
      for (const end of [-9, 9]) {
        ctx.beginPath()
        ctx.arc(end, -9, 2.4, 0, Math.PI * 2)
        ctx.fill()
      }
    } else {
      ctx.fill(object.body)
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)'
      ctx.lineWidth = 1.1
      ctx.stroke(object.detail)
    }
  } else if (shape === 'ball') {
    ctx.beginPath()
    ctx.arc(0, 0, size, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)'
    ctx.lineWidth = 1.4
    for (const bend of [-0.5, 0, 0.5]) {
      ctx.beginPath()
      ctx.moveTo(-size * 0.8, size * bend)
      ctx.quadraticCurveTo(0, size * (bend - 0.55), size * 0.8, size * bend)
      ctx.stroke()
    }
  } else if (shape === 'strand') {
    ctx.lineWidth = 2.6
    ctx.beginPath()
    ctx.moveTo(-size * 1.6, 0)
    ctx.bezierCurveTo(-size * 0.6, -size * 1.4, size * 0.6, size * 1.4, size * 1.6, 0)
    ctx.stroke()
  } else {
    // Squashed as it turns, so it reads as a tumbling scrap of paper.
    ctx.scale(1, Math.abs(Math.cos(angle * 1.7)) * 0.8 + 0.2)
    ctx.fillRect(-size, -size * 0.6, size * 2, size * 1.2)
  }
  ctx.restore()
}
