import { describe, expect, it } from 'vitest'
import { normalizeBaseUrl } from './ollama'
import {
  DEFAULT_WINDOW_HEIGHT,
  DEFAULT_WINDOW_WIDTH,
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  resolveWindowBounds,
  type WorkArea
} from './window-geometry'

const primary: WorkArea = { x: 0, y: 0, width: 1920, height: 1080 }
const secondary: WorkArea = { x: 1920, y: 0, width: 1920, height: 1080 }

describe('resolveWindowBounds', () => {
  it('centers the default window on the primary display', () => {
    expect(resolveWindowBounds(undefined, [primary])).toEqual({
      x: (1920 - DEFAULT_WINDOW_WIDTH) / 2,
      y: (1080 - DEFAULT_WINDOW_HEIGHT) / 2,
      width: DEFAULT_WINDOW_WIDTH,
      height: DEFAULT_WINDOW_HEIGHT
    })
  })

  it('restores a saved window on the display that still exists', () => {
    expect(
      resolveWindowBounds({ x: 2000, y: 100, width: 1400, height: 900 }, [primary, secondary])
    ).toEqual({ x: 2000, y: 100, width: 1400, height: 900 })
  })

  it('recenters when the saved display is gone', () => {
    const bounds = resolveWindowBounds(
      { x: 3000, y: 300, width: 1400, height: 900 },
      [primary]
    )

    expect(bounds.x).toBe((1920 - DEFAULT_WINDOW_WIDTH) / 2)
    expect(bounds.y).toBe((1080 - DEFAULT_WINDOW_HEIGHT) / 2)
    expect(bounds.width).toBe(DEFAULT_WINDOW_WIDTH)
    expect(bounds.height).toBe(DEFAULT_WINDOW_HEIGHT)
  })

  it('clamps a partially off-screen window back into the work area', () => {
    const bounds = resolveWindowBounds(
      { x: -140, y: -40, width: 1400, height: 900 },
      [primary]
    )

    expect(bounds).toEqual({ x: 0, y: 0, width: 1400, height: 900 })
  })

  it('enforces the minimum size and never exceeds the work area', () => {
    const minimum = resolveWindowBounds(
      { x: 0, y: 0, width: 300, height: 200 },
      [{ x: 0, y: 0, width: 1200, height: 800 }]
    )

    expect(minimum.width).toBe(MIN_WINDOW_WIDTH)
    expect(minimum.height).toBe(MIN_WINDOW_HEIGHT)

    const oversized = resolveWindowBounds(
      { x: 0, y: 0, width: 2400, height: 1600 },
      [{ x: 0, y: 0, width: 1200, height: 800 }]
    )

    expect(oversized.width).toBe(1200)
    expect(oversized.height).toBe(800)
  })
})

describe('normalizeBaseUrl', () => {
  it('accepts http and https endpoints without a trailing slash', () => {
    expect(normalizeBaseUrl(' http://127.0.0.1:11434/ ')).toBe('http://127.0.0.1:11434')
    expect(normalizeBaseUrl('https://example.com/ollama/')).toBe('https://example.com/ollama')
  })

  it('rejects unsupported protocols and malformed values', () => {
    expect(() => normalizeBaseUrl('ftp://example.com')).toThrow()
    expect(() => normalizeBaseUrl('not a url')).toThrow()
  })
})
