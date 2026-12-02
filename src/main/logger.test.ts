import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Logger, redactSecrets } from './logger'

const temporaryDirectories: string[] = []

function makeTemporaryDirectory(): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'onyk-log-'))
  temporaryDirectories.push(directory)
  return directory
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true })
  }
})

describe('redactSecrets', () => {
  it('removes API keys and bearer tokens', () => {
    const value = redactSecrets(
      'key sk-abcdefghijklmnop authorization: Bearer abcdefghijklmnop api_key="super-secret-value"'
    )

    expect(value).not.toContain('sk-abcdefghijklmnop')
    expect(value).not.toContain('abcdefghijklmnop')
    expect(value).not.toContain('super-secret-value')
    expect(value).toContain('[REDACTED]')
  })

  it('leaves ordinary text untouched', () => {
    expect(redactSecrets('Ollama is offline at 127.0.0.1:11434')).toBe(
      'Ollama is offline at 127.0.0.1:11434'
    )
  })
})

describe('Logger', () => {
  it('writes redacted entries to a rotating log file', () => {
    const directory = makeTemporaryDirectory()
    const logger = new Logger(directory)
    logger.info('provider key sk-abcdefghijklmnop', { url: 'http://127.0.0.1:11434' })

    const contents = fs.readFileSync(path.join(directory, 'main.log'), 'utf8')
    expect(contents).toContain('[INFO] [main] provider key [REDACTED]')
    expect(contents).toContain('http://127.0.0.1:11434')
    expect(contents).not.toContain('sk-abcdefghijklmnop')
  })
})
