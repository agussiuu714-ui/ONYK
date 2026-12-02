import fs from 'node:fs'
import path from 'node:path'

export function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true })
}

export function readJsonFile(file: string): unknown {
  try {
    const raw = fs.readFileSync(file, 'utf8')
    return JSON.parse(raw) as unknown
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'ENOENT') {
      return undefined
    }
    throw error
  }
}

/**
 * Write JSON through a temporary file so a crash or power loss cannot leave a
 * half-written settings file behind. A single .bak copy is kept.
 */
export function writeJsonAtomic(file: string, value: unknown): void {
  ensureDir(path.dirname(file))
  const serialized = `${JSON.stringify(value, null, 2)}\n`
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`

  fs.writeFileSync(tmp, serialized, 'utf8')

  if (fs.existsSync(file)) {
    try {
      fs.copyFileSync(file, `${file}.bak`)
    } catch {
      // A missing backup must never block the primary write.
    }
  }

  try {
    fs.renameSync(tmp, file)
  } catch {
    // Some Windows AV filters briefly lock the destination. Fall back to a
    // direct copy and clean up the temporary file.
    fs.copyFileSync(tmp, file)
    fs.rmSync(tmp, { force: true })
  }
}

export function quarantineFile(file: string): string | undefined {
  if (!fs.existsSync(file)) {
    return undefined
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const target = `${file}.corrupt-${stamp}`
  try {
    fs.renameSync(file, target)
    return target
  } catch {
    return undefined
  }
}
