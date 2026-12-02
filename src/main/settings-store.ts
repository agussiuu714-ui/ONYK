import {
  DEFAULT_SETTINGS,
  mergeSettings,
  parseSettings,
  type Settings,
  type SettingsPatch
} from '../shared/settings'
import { quarantineFile, readJsonFile, writeJsonAtomic } from './json-file'
import type { Logger } from './logger'

type Listener = (settings: Settings) => void

export class SettingsStore {
  private current: Settings = DEFAULT_SETTINGS
  private recovered = false
  private readonly listeners = new Set<Listener>()

  constructor(
    private readonly filePath: string,
    private readonly logger: Logger
  ) {}

  init(): void {
    let raw: unknown

    try {
      raw = readJsonFile(this.filePath)
    } catch (error) {
      this.logger.warn('Settings file could not be read; using defaults', error)
      this.recovered = true
      this.current = DEFAULT_SETTINGS
      this.persist()
      return
    }

    if (raw === undefined) {
      this.current = DEFAULT_SETTINGS
      this.persist()
      this.logger.info('Created default settings', { path: this.filePath })
      return
    }

    const parsed = parseSettings(raw)
    this.current = parsed.settings
    this.recovered = parsed.recovered

    if (parsed.recovered) {
      const quarantined = quarantineFile(this.filePath)
      this.logger.warn('Settings were invalid and have been reset', { quarantined })
      this.persist()
    } else {
      this.logger.info('Settings loaded', { path: this.filePath })
    }
  }

  get(): Settings {
    return this.current
  }

  getDiagnostics(): { path: string; recovered: boolean } {
    return { path: this.filePath, recovered: this.recovered }
  }

  update(patch: unknown): Settings {
    const next = mergeSettings(this.current, patch)

    if (JSON.stringify(next) === JSON.stringify(this.current)) {
      return this.current
    }

    this.current = next
    this.persist()
    this.emit()
    return this.current
  }

  reset(): Settings {
    this.current = DEFAULT_SETTINGS
    this.recovered = false
    this.persist()
    this.emit()
    return this.current
  }

  onChange(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private persist(): void {
    try {
      writeJsonAtomic(this.filePath, this.current)
    } catch (error) {
      this.logger.error('Failed to save settings', error)
      throw new Error('ONYK could not save settings to disk')
    }
  }

  private emit(): void {
    for (const listener of this.listeners) {
      try {
        listener(this.current)
      } catch (error) {
        this.logger.warn('A settings listener failed', error)
      }
    }
  }
}
