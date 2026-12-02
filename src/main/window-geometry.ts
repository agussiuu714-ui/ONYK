export interface Bounds {
  x: number
  y: number
  width: number
  height: number
}

export interface WorkArea {
  x: number
  y: number
  width: number
  height: number
}

export const MIN_WINDOW_WIDTH = 1080
export const MIN_WINDOW_HEIGHT = 680
export const DEFAULT_WINDOW_WIDTH = 1440
export const DEFAULT_WINDOW_HEIGHT = 900

const MIN_VISIBLE_WIDTH = 160
const MIN_VISIBLE_HEIGHT = 96

function finite(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function intersection(a: Bounds, b: WorkArea): { width: number; height: number } {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  return {
    width: Math.max(0, width),
    height: Math.max(0, height)
  }
}

function clamp(value: number, minimum: number, maximum: number): number {
  if (maximum < minimum) return minimum
  return Math.min(Math.max(value, minimum), maximum)
}

/**
 * Restore a window inside a display that still exists. A saved window that is
 * fully off-screen after a monitor change is centered on the primary display.
 */
export function resolveWindowBounds(
  raw: unknown,
  workAreas: WorkArea[],
  fallbackSize: { width: number; height: number } = {
    width: DEFAULT_WINDOW_WIDTH,
    height: DEFAULT_WINDOW_HEIGHT
  }
): Bounds {
  const primary = workAreas[0] ?? { x: 0, y: 0, width: 1920, height: 1080 }

  const fallbackWidth = clamp(
    Math.round(fallbackSize.width),
    MIN_WINDOW_WIDTH,
    primary.width
  )
  const fallbackHeight = clamp(
    Math.round(fallbackSize.height),
    MIN_WINDOW_HEIGHT,
    primary.height
  )
  const fallback: Bounds = {
    x: Math.round(primary.x + (primary.width - fallbackWidth) / 2),
    y: Math.round(primary.y + (primary.height - fallbackHeight) / 2),
    width: fallbackWidth,
    height: fallbackHeight
  }

  if (typeof raw !== 'object' || raw === null) {
    return fallback
  }

  const record = raw as Record<string, unknown>
  const x = finite(record.x)
  const y = finite(record.y)
  const width = finite(record.width)
  const height = finite(record.height)

  if (x === undefined || y === undefined || width === undefined || height === undefined) {
    return fallback
  }

  const candidate: Bounds = {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(Math.max(width, MIN_WINDOW_WIDTH)),
    height: Math.round(Math.max(height, MIN_WINDOW_HEIGHT))
  }

  const target = workAreas.reduce<{ area: WorkArea; visible: number } | undefined>(
    (best, area) => {
      const visible = intersection(candidate, area)
      const score = visible.width * visible.height
      if (visible.width < MIN_VISIBLE_WIDTH || visible.height < MIN_VISIBLE_HEIGHT) {
        return best
      }
      if (!best || score > best.visible) {
        return { area, visible: score }
      }
      return best
    },
    undefined
  )

  if (!target) {
    return fallback
  }

  const area = target.area
  const nextWidth = Math.min(candidate.width, area.width)
  const nextHeight = Math.min(candidate.height, area.height)

  return {
    x: clamp(candidate.x, area.x, area.x + area.width - nextWidth),
    y: clamp(candidate.y, area.y, area.y + area.height - nextHeight),
    width: nextWidth,
    height: nextHeight
  }
}
