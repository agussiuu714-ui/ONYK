import fs from 'node:fs'
import { safeStorage } from 'electron'
import type { ProviderId } from '../shared/ai'
import { PROVIDER_IDS } from '../shared/ai'
import { quarantineFile, readJsonFile, writeJsonAtomic } from './json-file'
import type { Logger } from './logger'

export interface SecretCipher {
  isAvailable: () => boolean
  encrypt: (value: string) => string
  decrypt: (value: string) => string
}

/** Electron safeStorage backed cipher. Ciphertext is stored base64 encoded. */
export function createSafeStorageCipher(): SecretCipher {
  return {
    isAvailable: () => safeStorage.isEncryptionAvailable(),
    encrypt: (value) => safeStorage.encryptString(value).toString('base64'),
    decrypt: (value) => safeStorage.decryptString(Buffer.from(value, 'base64'))
  }
}

interface VaultFile {
  version: 1
  entries: Record<string, string>
}

const VAULT_VERSION = 1

/**
 * Provider credentials live only in the main process. They are encrypted with
 * the operating system key store and never returned across the IPC bridge.
 */
export class CredentialVault {
  private readonly entries = new Map<ProviderId, string>()
  private loaded = false

  constructor(
    private readonly filePath: string,
    private readonly cipher: SecretCipher,
    private readonly logger: Logger
  ) {}

  init(): void {
    if (this.loaded) return
    this.loaded = true

    if (!this.cipher.isAvailable()) {
      this.logger.warn('Credential encryption is unavailable; provider keys are disabled')
      return
    }

    let raw: unknown
    try {
      raw = readJsonFile(this.filePath)
    } catch (error) {
      this.logger.warn('Credential file could not be read', error)
      quarantineFile(this.filePath)
      return
    }

    if (raw === undefined) return

    if (!isRecord(raw) || !isRecord(raw.entries)) {
      this.logger.warn('Credential file has an unexpected shape')
      quarantineFile(this.filePath)
      return
    }

    for (const id of PROVIDER_IDS) {
      const value = raw.entries[id]
      if (typeof value === 'string' && value.length > 0) {
        this.entries.set(id, value)
      }
    }
  }

  isAvailable(): boolean {
    return this.cipher.isAvailable()
  }

  has(id: ProviderId): boolean {
    this.init()
    return this.entries.has(id)
  }

  /** Decrypts a stored key for a single provider request. Never log the result. */
  get(id: ProviderId): string | undefined {
    this.init()
    const sealed = this.entries.get(id)
    if (!sealed) return undefined

    try {
      const value = this.cipher.decrypt(sealed)
      return value.length > 0 ? value : undefined
    } catch (error) {
      this.logger.warn('A stored provider credential could not be decrypted', {
        provider: id,
        error: error instanceof Error ? error.message : String(error)
      })
      this.entries.delete(id)
      this.persist()
      return undefined
    }
  }

  set(id: ProviderId, secret: string): void {
    this.init()
    if (!this.cipher.isAvailable()) {
      throw new Error('Secure credential storage is not available on this system')
    }
    if (secret.length === 0) {
      throw new Error('API key is empty')
    }

    this.entries.set(id, this.cipher.encrypt(secret))
    this.persist()
    this.logger.info('Provider credential stored', { provider: id })
  }

  clear(id: ProviderId): void {
    this.init()
    if (!this.entries.delete(id)) return
    this.persist()
    this.logger.info('Provider credential removed', { provider: id })
  }

  getStatus(): Record<ProviderId, boolean> {
    this.init()
    return PROVIDER_IDS.reduce(
      (status, id) => {
        status[id] = this.entries.has(id)
        return status
      },
      {} as Record<ProviderId, boolean>
    )
  }

  private persist(): void {
    const entries: Record<string, string> = {}
    for (const [id, value] of this.entries) {
      entries[id] = value
    }

    const payload: VaultFile = { version: VAULT_VERSION, entries }
    writeJsonAtomic(this.filePath, payload)

    if (process.platform !== 'win32') {
      try {
        fs.chmodSync(this.filePath, 0o600)
      } catch {
        // Best effort; a filesystem without POSIX modes is still protected by the OS.
      }
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
