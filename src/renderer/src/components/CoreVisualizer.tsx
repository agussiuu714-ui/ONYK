import { useEffect, useRef } from 'react'
import type { Accent } from '@shared/settings'

interface CoreVisualizerProps {
  active: boolean
  reducedMotion: boolean
  accent: Accent
}

interface Palette {
  r: number
  g: number
  b: number
}

const PALETTES: Record<Accent, Palette> = {
  cyan: { r: 52, g: 231, b: 255 },
  azure: { r: 43, g: 127, b: 255 },
  violet: { r: 157, g: 110, b: 255 }
}

interface Star {
  x: number
  y: number
  radius: number
  phase: number
  speed: number
  alpha: number
}

export function CoreVisualizer({ active, reducedMotion, accent }: CoreVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const context = canvas.getContext('2d', { alpha: true })
    if (!context) return

    const palette = PALETTES[accent]
    let frame = 0
    let width = 1
    let height = 1
    let dpr = 1
    let lastTime = 0
    let stars: Star[] = []

    const resize = (): void => {
      const rect = canvas.getBoundingClientRect()
      width = Math.max(1, rect.width)
      height = Math.max(1, rect.height)
      dpr = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
      stars = makeStars(width, height)
      render(reducedMotion ? 0 : lastTime / 1000)
    }

    const loop = (time: number): void => {
      lastTime = time
      render(time / 1000)
      frame = window.requestAnimationFrame(loop)
    }

    const render = (seconds: number): void => {
      context.clearRect(0, 0, width, height)
      drawScene(context, width, height, seconds, palette, active, reducedMotion, stars)
    }

    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()

    if (!reducedMotion) {
      frame = window.requestAnimationFrame(loop)
    }

    return () => {
      window.cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [accent, active, reducedMotion])

  return (
    <section className="core-stage" aria-label="ONYK AI core">
      <div className="core-stage__header">
        <div className="core-stage__title">
          <span className="eyebrow">AI CORE</span>
          <span className={`core-stage__state${active ? ' is-online' : ''}`}>
            {active ? 'LOCAL RUNTIME LINKED' : 'CORE STANDBY'}
          </span>
        </div>
        <div className="core-stage__badges">
          <span className="hud-chip">
            <span className={`status-dot ${active ? 'status-dot--ok' : 'status-dot--idle'}`} />
            {active ? 'LINKED' : 'IDLE'}
          </span>
          <span className="hud-chip hud-chip--muted">NO CLOUD UPLINK</span>
        </div>
      </div>

      <div className="core-stage__canvas-wrap">
        <canvas ref={canvasRef} className="core-canvas" data-core-canvas aria-hidden="true" />
        <span className="hud-corner hud-corner--tl" aria-hidden="true" />
        <span className="hud-corner hud-corner--tr" aria-hidden="true" />
        <span className="hud-corner hud-corner--bl" aria-hidden="true" />
        <span className="hud-corner hud-corner--br" aria-hidden="true" />

        <div className="core-id" aria-hidden="true">
          <span className="core-id__name">ONYK</span>
          <span className="core-id__state">{active ? 'LINKED' : 'STANDBY'}</span>
        </div>

        <div className="core-label core-label--tl" aria-hidden="true">
          <span>NEURAL LATTICE</span>
          <strong>LOCAL</strong>
        </div>
        <div className="core-label core-label--tr" aria-hidden="true">
          <span>SECURE CHANNEL</span>
          <strong>ENCRYPTED</strong>
        </div>
        <div className="core-label core-label--bl" aria-hidden="true">
          <span>SESSION</span>
          <strong>PHASE 01</strong>
        </div>
        <div className="core-label core-label--br" aria-hidden="true">
          <span>RESONANCE</span>
          <strong>{active ? 'LISTENING' : 'IDLE'}</strong>
        </div>

        <div className="resonance">
          <span className="resonance__label">RESONANCE MONITOR</span>
          <span className="resonance__line" />
          <span className="resonance__value">NO AUDIO INPUT</span>
        </div>
      </div>
    </section>
  )
}

function makeStars(width: number, height: number): Star[] {
  const count = Math.min(110, Math.max(36, Math.round((width * height) / 16_000)))
  return Array.from({ length: count }, (_, index) => ({
    x: (hash(index * 12.9898) * 0.94 + 0.03) * width,
    y: (hash(index * 78.233 + 4.1) * 0.9 + 0.04) * height,
    radius: 0.45 + hash(index * 37.719 + 8.3) * 1.1,
    phase: hash(index * 19.19 + 1.7) * Math.PI * 2,
    speed: 0.15 + hash(index * 4.77 + 2.2) * 0.5,
    alpha: 0.12 + hash(index * 9.31 + 5.5) * 0.4
  }))
}

function hash(seed: number): number {
  const value = Math.sin(seed) * 43758.5453123
  return value - Math.floor(value)
}

function rgba(palette: Palette, alpha: number): string {
  return `rgba(${palette.r}, ${palette.g}, ${palette.b}, ${alpha})`
}

function drawScene(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  seconds: number,
  palette: Palette,
  active: boolean,
  reducedMotion: boolean,
  stars: Star[]
): void {
  const centerX = width / 2
  const centerY = height * 0.46
  const unit = Math.min(width, height)
  const radius = Math.max(64, unit * 0.235)
  const intensity = active ? 1 : 0.68
  const drift = reducedMotion ? 0 : seconds

  context.save()
  context.translate(centerX, centerY)

  drawStars(context, stars, drift, width, height, centerX, centerY, palette)
  drawAmbientGlow(context, radius, palette, intensity, active)

  context.save()
  context.rotate(drift * 0.045)
  context.beginPath()
  context.arc(0, 0, radius * 1.66, 0, Math.PI * 2)
  context.setLineDash([1.5, 7])
  context.lineWidth = 1
  context.strokeStyle = rgba(palette, 0.32 * intensity)
  context.stroke()
  context.setLineDash([])
  context.restore()

  context.save()
  context.rotate(-drift * 0.11)
  for (let index = 0; index < 3; index += 1) {
    const start = index * ((Math.PI * 2) / 3) + 0.18
    context.beginPath()
    context.arc(0, 0, radius * 1.46, start, start + 0.9)
    context.lineWidth = 2.1
    context.lineCap = 'round'
    context.strokeStyle = rgba(palette, 0.55 * intensity)
    context.shadowColor = rgba(palette, 0.55)
    context.shadowBlur = 14
    context.stroke()
  }
  context.shadowBlur = 0
  context.restore()

  drawTicks(context, radius, drift, palette, intensity)

  context.save()
  context.rotate(drift * 0.16)
  const sweep = context.createConicGradient(drift * 0.8, 0, 0)
  sweep.addColorStop(0, rgba(palette, 0))
  sweep.addColorStop(0.08, rgba(palette, 0.5 * intensity))
  sweep.addColorStop(0.16, rgba(palette, 0))
  sweep.addColorStop(1, rgba(palette, 0))
  context.beginPath()
  context.arc(0, 0, radius * 1.24, 0, Math.PI * 2)
  context.lineWidth = 5
  context.strokeStyle = sweep
  context.stroke()
  context.restore()

  drawRing(context, radius * 1.02, 0.9, 1.4, rgba(palette, 0.38 * intensity), drift * 0.1, [4, 10])
  drawRing(context, radius * 0.82, 0.9, 1, rgba(palette, 0.28 * intensity), -drift * 0.2, [2, 6])
  drawRing(context, radius * 0.64, 0.7, 0.9, rgba(palette, 0.18 * intensity), drift * 0.3, [1, 4])

  const ringGradient = context.createLinearGradient(-radius, -radius, radius, radius)
  ringGradient.addColorStop(0, rgba(palette, 0.85 * intensity))
  ringGradient.addColorStop(0.5, 'rgba(43, 127, 255, 0.35)')
  ringGradient.addColorStop(1, rgba(palette, 0.08))
  context.beginPath()
  context.arc(0, 0, radius * 0.9, -0.4, Math.PI * 1.42)
  context.lineWidth = 1.4
  context.strokeStyle = ringGradient
  context.stroke()

  drawOrb(context, radius, drift, palette, intensity, active)
  drawOrbiters(context, radius, drift, palette, intensity)
  drawCrosshair(context, radius, width, height, palette)

  context.restore()

  drawWaveform(context, width, height, drift, palette, intensity, reducedMotion)
}

function drawStars(
  context: CanvasRenderingContext2D,
  stars: Star[],
  seconds: number,
  width: number,
  height: number,
  centerX: number,
  centerY: number,
  palette: Palette
): void {
  context.save()
  context.translate(-centerX, -centerY)
  for (const star of stars) {
    const twinkle = 0.6 + Math.sin(seconds * star.speed + star.phase) * 0.4
    context.beginPath()
    context.arc(star.x, star.y, star.radius, 0, Math.PI * 2)
    context.fillStyle = rgba(palette, star.alpha * twinkle * 0.5)
    context.fill()
  }

  const vignette = context.createRadialGradient(
    width / 2,
    height / 2,
    Math.min(width, height) * 0.2,
    width / 2,
    height / 2,
    Math.max(width, height) * 0.62
  )
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)')
  vignette.addColorStop(1, 'rgba(1, 3, 7, 0.55)')
  context.fillStyle = vignette
  context.fillRect(0, 0, width, height)
  context.restore()
}

function drawAmbientGlow(
  context: CanvasRenderingContext2D,
  radius: number,
  palette: Palette,
  intensity: number,
  active: boolean
): void {
  context.save()
  context.globalCompositeOperation = 'lighter'

  const glow = context.createRadialGradient(0, 0, 0, 0, 0, radius * 2.5)
  glow.addColorStop(0, rgba(palette, 0.16 * intensity))
  glow.addColorStop(0.34, rgba(palette, 0.06 * intensity))
  glow.addColorStop(1, rgba(palette, 0))
  context.fillStyle = glow
  context.beginPath()
  context.arc(0, 0, radius * 2.5, 0, Math.PI * 2)
  context.fill()

  const offset = context.createRadialGradient(
    radius * 0.7,
    -radius * 0.55,
    0,
    radius * 0.7,
    -radius * 0.55,
    radius * 1.15
  )
  offset.addColorStop(0, `rgba(43, 127, 255, ${0.12 * (active ? 1.2 : 0.7)})`)
  offset.addColorStop(1, 'rgba(43, 127, 255, 0)')
  context.fillStyle = offset
  context.beginPath()
  context.arc(radius * 0.7, -radius * 0.55, radius * 1.15, 0, Math.PI * 2)
  context.fill()

  context.restore()
}

function drawTicks(
  context: CanvasRenderingContext2D,
  radius: number,
  seconds: number,
  palette: Palette,
  intensity: number
): void {
  context.save()
  context.rotate(seconds * 0.028)

  const ticks = 84
  for (let index = 0; index < ticks; index += 1) {
    const angle = (index / ticks) * Math.PI * 2
    const major = index % 7 === 0
    const inner = radius * (major ? 1.14 : 1.18)
    const outer = radius * (major ? 1.24 : 1.215)
    context.beginPath()
    context.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner)
    context.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer)
    context.lineWidth = major ? 1.35 : 0.8
    context.strokeStyle = rgba(palette, (major ? 0.58 : 0.22) * intensity)
    context.stroke()
  }

  context.restore()
}

function drawRing(
  context: CanvasRenderingContext2D,
  radius: number,
  alpha: number,
  lineWidth: number,
  color: string,
  rotation: number,
  dash: number[]
): void {
  context.save()
  context.rotate(rotation)
  context.beginPath()
  context.arc(0, 0, radius, 0, Math.PI * 2)
  context.setLineDash(dash)
  context.lineWidth = lineWidth
  context.strokeStyle = color
  context.globalAlpha = alpha
  context.stroke()
  context.restore()
}

function drawOrb(
  context: CanvasRenderingContext2D,
  radius: number,
  seconds: number,
  palette: Palette,
  intensity: number,
  active: boolean
): void {
  const pulse = 1 + Math.sin(seconds * (active ? 1.8 : 1.1)) * 0.035
  const orbRadius = radius * 0.36 * pulse

  context.save()
  context.globalCompositeOperation = 'lighter'

  const outer = context.createRadialGradient(0, 0, 0, 0, 0, orbRadius * 2.45)
  outer.addColorStop(0, rgba(palette, 0.34 * intensity))
  outer.addColorStop(0.45, rgba(palette, 0.08 * intensity))
  outer.addColorStop(1, rgba(palette, 0))
  context.fillStyle = outer
  context.beginPath()
  context.arc(0, 0, orbRadius * 2.45, 0, Math.PI * 2)
  context.fill()

  const core = context.createRadialGradient(0, 0, 0, 0, 0, orbRadius)
  core.addColorStop(0, 'rgba(255, 255, 255, 0.98)')
  core.addColorStop(0.18, rgba(palette, 0.95))
  core.addColorStop(0.58, rgba(palette, 0.28))
  core.addColorStop(1, rgba(palette, 0))
  context.fillStyle = core
  context.beginPath()
  context.arc(0, 0, orbRadius, 0, Math.PI * 2)
  context.fill()
  context.restore()

  context.beginPath()
  context.arc(0, 0, orbRadius * 0.66, 0, Math.PI * 2)
  context.lineWidth = 1.2
  context.strokeStyle = rgba(palette, 0.72)
  context.stroke()

  context.beginPath()
  context.arc(0, 0, orbRadius * 0.44, 0, Math.PI * 2)
  context.lineWidth = 0.8
  context.strokeStyle = 'rgba(255, 255, 255, 0.55)'
  context.stroke()
}

function drawOrbiters(
  context: CanvasRenderingContext2D,
  radius: number,
  seconds: number,
  palette: Palette,
  intensity: number
): void {
  const orbiters = [
    { orbit: 1.08, speed: 0.35, phase: 1.2, size: 2.2 },
    { orbit: 1.3, speed: -0.22, phase: 3.8, size: 1.7 },
    { orbit: 0.72, speed: 0.52, phase: 0.4, size: 1.3 }
  ]

  context.save()
  context.globalCompositeOperation = 'lighter'

  for (const item of orbiters) {
    const angle = seconds * item.speed + item.phase
    const x = Math.cos(angle) * radius * item.orbit
    const y = Math.sin(angle) * radius * item.orbit

    context.beginPath()
    context.arc(x, y, item.size, 0, Math.PI * 2)
    context.fillStyle = rgba(palette, 0.85 * intensity)
    context.shadowColor = rgba(palette, 0.9)
    context.shadowBlur = 12
    context.fill()
    context.shadowBlur = 0

    context.beginPath()
    context.arc(x, y, item.size * 3.2, 0, Math.PI * 2)
    context.fillStyle = rgba(palette, 0.08 * intensity)
    context.fill()
  }

  context.restore()
}

function drawCrosshair(
  context: CanvasRenderingContext2D,
  radius: number,
  width: number,
  height: number,
  palette: Palette
): void {
  const gap = radius * 1.86
  const length = Math.min(width, height) * 0.12

  context.save()
  context.strokeStyle = rgba(palette, 0.18)
  context.lineWidth = 0.8

  for (const direction of [-1, 1]) {
    context.beginPath()
    context.moveTo(direction * gap, 0)
    context.lineTo(direction * (gap + length), 0)
    context.stroke()

    context.beginPath()
    context.moveTo(0, direction * gap)
    context.lineTo(0, direction * (gap + length))
    context.stroke()
  }

  context.restore()
}

function drawWaveform(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  seconds: number,
  palette: Palette,
  intensity: number,
  reducedMotion: boolean
): void {
  const bars = Math.min(96, Math.max(36, Math.floor(width / 8)))
  const span = Math.min(width * 0.56, 760)
  const startX = (width - span) / 2
  const step = span / bars
  const baseline = height - 42
  const maxAmplitude = Math.min(30, height * 0.06)

  const gradient = context.createLinearGradient(startX, 0, startX + span, 0)
  gradient.addColorStop(0, rgba(palette, 0))
  gradient.addColorStop(0.18, rgba(palette, 0.45))
  gradient.addColorStop(0.5, rgba(palette, 0.85 * intensity))
  gradient.addColorStop(0.82, rgba(palette, 0.45))
  gradient.addColorStop(1, rgba(palette, 0))

  context.save()
  context.lineCap = 'round'
  context.lineWidth = 1.7
  context.strokeStyle = gradient

  for (let index = 0; index < bars; index += 1) {
    const normalized = index / (bars - 1)
    const envelope = Math.sin(Math.PI * normalized) ** 0.8
    const wave = reducedMotion
      ? 0.24
      : Math.abs(
          Math.sin(seconds * 2.1 + index * 0.44) * 0.52 +
            Math.sin(seconds * 3.7 + index * 0.21) * 0.3 +
            Math.sin(seconds * 1.3 + index * 0.73) * 0.18
        )

    const amplitude = (2.5 + wave * maxAmplitude * intensity) * envelope
    const x = startX + index * step + step / 2

    context.beginPath()
    context.moveTo(x, baseline - amplitude)
    context.lineTo(x, baseline + amplitude * 0.6)
    context.stroke()
  }

  context.restore()
}
