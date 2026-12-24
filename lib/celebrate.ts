/** The app's palette: terracotta, sage, honey, blush and ink. */
const COLORS = ['#a8462c', '#8b9a7b', '#d1a02a', '#e8b4a2', '#5f6e51', '#1c1a17']
const PIECES = 150
const LIFE_MS = 3600
const GRAVITY = 1100 // px per second²

type Shape = 'ball' | 'strand' | 'scrap'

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
}

/**
 * Confetti for finishing a project: balls of yarn, snipped strands and paper
 * scraps, thrown up from both bottom corners. Draws on its own canvas over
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
  const pieces: Piece[] = Array.from({ length: PIECES }, (_, i) => {
    const fromLeft = i % 2 === 0
    const roll = Math.random()
    const shape: Shape = roll < 0.2 ? 'ball' : roll < 0.45 ? 'strand' : 'scrap'
    return {
      x: fromLeft ? -10 : width + 10,
      y: height + 10,
      vx: (fromLeft ? 1 : -1) * between(0.08, 0.6) * width,
      vy: -throwSpeed * between(0.6, 1),
      size: shape === 'ball' ? between(9, 15) : between(5, 9),
      angle: between(0, Math.PI * 2),
      spin: between(-7, 7),
      sway: between(0, Math.PI * 2),
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      shape,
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
      draw(ctx, p)
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

function draw(ctx: CanvasRenderingContext2D, { x, y, size, angle, color, shape }: Piece) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.fillStyle = color
  ctx.strokeStyle = color
  ctx.lineCap = 'round'
  if (shape === 'ball') {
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
