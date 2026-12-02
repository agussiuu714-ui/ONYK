import type { BrowserWindow } from 'electron'
import { readJsonFile, writeJsonAtomic } from './json-file'
import type { Logger } from './logger'
import { resolveWindowBounds, type Bounds, type WorkArea } from './window-geometry'

interface PersistedWindowState {
  bounds?: Bounds
  maximized?: boolean
}

export class WindowStateStore {
  private bounds: Bounds | undefined
  private maximized = false
  private window: BrowserWindow | undefined
  private saveTimer: NodeJS.Timeout | undefined

  constructor(
    private readonly filePath: string,
    private readonly logger: Logger
  ) {
    this.load()
  }

  private load(): void {
    try {
      const raw = readJsonFile(this.filePath)
      if (typeof raw !== 'object' || raw === null) return
      const record = raw as Record<string, unknown>
      if (typeof record.bounds === 'object' && record.bounds !== null) {
        const bounds = record.bounds as Record<string, unknown>
        this.bounds = {
          x: Number(bounds.x),
          y: Number(bounds.y),
          width: Number(bounds.width),
          height: Number(bounds.height)
        }
      }
      this.maximized = record.maximized === true
    } catch (error) {
      this.logger.warn('Window state could not be read; using defaults', error)
    }
  }

  resolve(workAreas: WorkArea[]): Bounds {
    return resolveWindowBounds(this.bounds, workAreas)
  }

  shouldMaximize(): boolean {
    return this.maximized
  }

  attach(window: BrowserWindow): void {
    this.window = window

    const schedule = (): void => {
      if (this.saveTimer) clearTimeout(this.saveTimer)
      this.saveTimer = setTimeout(() => {
        this.saveTimer = undefined
        this.capture()
      }, 450)
    }

    window.on('resize', schedule)
    window.on('move', schedule)
    window.on('maximize', () => {
      this.maximized = true
      this.capture()
    })
    window.on('unmaximize', () => {
      this.maximized = false
      this.capture()
    })
    window.on('close', () => {
      this.flush()
    })
  }

  flush(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = undefined
    }
    this.capture()
  }

  private capture(): void {
    if (!this.window || this.window.isDestroyed()) return

    try {
      const bounds = this.window.getNormalBounds()
      this.bounds = {
        x: Math.round(bounds.x),
        y: Math.round(bounds.y),
        width: Math.round(bounds.width),
        height: Math.round(bounds.height)
      }
      this.maximized = this.window.isMaximized()
      writeJsonAtomic(this.filePath, {
        bounds: this.bounds,
        maximized: this.maximized
      } satisfies PersistedWindowState)
    } catch (error) {
      this.logger.warn('Window state could not be saved', error)
    }
  }
}
