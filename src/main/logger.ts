import fs from 'node:fs'
import path from 'node:path'
import { ensureDir } from './json-file'

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

const MAX_LOG_BYTES = 2 * 1024 * 1024
const MAX_ARCHIVES = 3

const SECRET_PATTERNS: RegExp[] = [
  /sk-[A-Za-z0-9_-]{12,}/g,
  /Bearer\s+[A-Za-z0-9._~+/=-]{12,}/gi,
  /(api[_-]?key["']?\s*[:=]\s*["']?)[^"'\s,}]+/gi
]

export function redactSecrets(value: string): string {
  return SECRET_PATTERNS.reduce((text, pattern) => text.replace(pattern, (match, prefix?: string) => {
    if (typeof prefix === 'string' && prefix.length > 0) {
      return `${prefix}[REDACTED]`
    }
    return '[REDACTED]'
  }), value)
}

export class Logger {
  private initialized = false
  private readonly file: string

  constructor(
    private readonly dir: string,
    private readonly scope = 'main'
  ) {
    this.file = path.join(dir, 'main.log')
  }

  get logFile(): string {
    return this.file
  }

  init(): void {
    if (this.initialized) return
    ensureDir(this.dir)
    this.rotateIfNeeded()
    this.initialized = true
  }

  child(scope: string): Logger {
    return new Logger(this.dir, scope)
  }

  debug(message: string, meta?: unknown): void {
    this.write('debug', message, meta)
  }

  info(message: string, meta?: unknown): void {
    this.write('info', message, meta)
  }

  warn(message: string, meta?: unknown): void {
    this.write('warn', message, meta)
  }

  error(message: string, meta?: unknown): void {
    this.write('error', message, meta)
  }

  private write(level: LogLevel, message: string, meta?: unknown): void {
    const details = meta === undefined ? '' : ` ${safeStringify(meta)}`
    const line = `${new Date().toISOString()} [${level.toUpperCase()}] [${this.scope}] ${redactSecrets(message)}${redactSecrets(details)}`

    if (level === 'error') {
      console.error(line)
    } else if (level === 'warn') {
      console.warn(line)
    } else {
      console.log(line)
    }

    try {
      this.init()
      fs.appendFileSync(this.file, `${line}\n`, 'utf8')
    } catch {
      // Logging must never take the app down.
    }
  }

  private rotateIfNeeded(): void {
    try {
      const stat = fs.statSync(this.file)
      if (stat.size < MAX_LOG_BYTES) return

      for (let index = MAX_ARCHIVES - 1; index >= 1; index -= 1) {
        const from = `${this.file}.${index}`
        const to = `${this.file}.${index + 1}`
        if (fs.existsSync(from)) {
          fs.renameSync(from, to)
        }
      }
      fs.renameSync(this.file, `${this.file}.1`)
    } catch {
      // No existing log or the file is locked; either way, continue.
    }
  }
}

function safeStringify(value: unknown): string {
  if (value instanceof Error) {
    return JSON.stringify({ name: value.name, message: value.message, stack: value.stack })
  }

  try {
    return JSON.stringify(value)
  } catch {
    return '"[unserializable]"'
  }
}
