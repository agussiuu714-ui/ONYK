import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CredentialVault, type SecretCipher } from './credential-vault'
import type { Logger } from './logger'

vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, 'utf8'),
    decryptString: (value: Buffer) => value.toString('utf8')
  }
}))

function makeLogger(): Logger {
  return {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  } as unknown as Logger
}

function reverse(value: string): string {
  return value.split('').reverse().join('')
}

function makeCipher(available = true): SecretCipher {
  return {
    isAvailable: () => available,
    encrypt: (value) => Buffer.from(reverse(value), 'utf8').toString('base64'),
    decrypt: (value) => reverse(Buffer.from(value, 'base64').toString('utf8'))
  }
}

let root: string

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'onyk-vault-'))
})

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

describe('CredentialVault', () => {
  it('stores encrypted credentials that never appear in the file', () => {
    const file = path.join(root, 'credentials.json')
    const vault = new CredentialVault(file, makeCipher(), makeLogger())
    const secret = 'sk-private-987654321'

    vault.set('deepseek', secret)

    const raw = fs.readFileSync(file, 'utf8')
    expect(raw).not.toContain(secret)
    expect(vault.has('deepseek')).toBe(true)
    expect(vault.get('deepseek')).toBe(secret)
    expect(vault.getStatus()).toEqual({ ollama: false, deepseek: true, compatible: false })

    vault.clear('deepseek')
    expect(vault.has('deepseek')).toBe(false)
    expect(vault.get('deepseek')).toBeUndefined()
    expect(fs.readFileSync(file, 'utf8')).not.toContain(secret)
  })

  it('refuses to store a key when encryption is unavailable', () => {
    const vault = new CredentialVault(path.join(root, 'credentials.json'), makeCipher(false), makeLogger())

    expect(vault.isAvailable()).toBe(false)
    expect(() => vault.set('deepseek', 'sk-private-987654321')).toThrow(/secure credential storage/i)
  })

  it('quarantines a malformed credential file', () => {
    const file = path.join(root, 'credentials.json')
    fs.writeFileSync(file, JSON.stringify({ version: 1, entries: [] }), 'utf8')
    const logger = makeLogger()
    const vault = new CredentialVault(file, makeCipher(), logger)

    expect(vault.has('deepseek')).toBe(false)
    expect(logger.warn).toHaveBeenCalled()
    expect(fs.readdirSync(root).some((name) => name.includes('.corrupt-'))).toBe(true)
  })
})
