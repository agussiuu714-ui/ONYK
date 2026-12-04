import type { AiProviderInfo, ProviderId } from '../shared/ai'
import { PROVIDER_IDS } from '../shared/ai'
import type { Logger } from './logger'
import type { CredentialVault } from './credential-vault'
import { listProviderInfo, probeProvider } from './providers'
import type { SettingsStore } from './settings-store'

const MAX_KEY_LENGTH = 512
const EMBEDDING_MODEL_PATTERN = /embed|bge|gte|e5-/i

/**
 * Owns provider metadata and credential operations. Only metadata is returned
 * to the renderer; raw secrets stay inside this main-process service.
 */
export class ProviderService {
  private readonly cache = new Map<ProviderId, AiProviderInfo>()

  constructor(
    private readonly settings: SettingsStore,
    private readonly vault: CredentialVault,
    private readonly logger: Logger
  ) {}

  list(): AiProviderInfo[] {
    const settings = this.settings.get()
    const base = listProviderInfo(settings, this.vault.getStatus())

    return base.map((info) => {
      const cached = this.cache.get(info.id)
      if (!cached) return info
      if (cached.baseUrl !== info.baseUrl || cached.model !== info.model) return info

      return {
        ...info,
        status: cached.status,
        models: cached.models,
        checkedAt: cached.checkedAt,
        latencyMs: cached.latencyMs,
        error: cached.error
      }
    })
  }

  async refresh(): Promise<AiProviderInfo[]> {
    const settings = this.settings.get()
    const probed = await Promise.all(
      PROVIDER_IDS.map((id) => probeProvider(settings, id, this.vault.get(id)))
    )
    const results = probed.map((result) => this.adoptOllamaModel(result))

    for (const result of results) {
      this.cache.set(result.id, result)
    }

    return results
  }

  async refreshOne(id: ProviderId): Promise<AiProviderInfo> {
    const result = this.adoptOllamaModel(
      await probeProvider(this.settings.get(), id, this.vault.get(id))
    )
    this.cache.set(id, result)
    return result
  }

  /**
   * Ollama ships with no models, and the default model may not be installed.
   * When the configured model is missing, point ONYK at an installed chat
   * model instead of letting the first message fail with "model not found".
   */
  private adoptOllamaModel(info: AiProviderInfo): AiProviderInfo {
    if (info.id !== 'ollama' || info.status !== 'ready' || info.models.length === 0) {
      return info
    }

    const configured = this.settings.get().ai.ollamaModel
    if (info.models.includes(configured)) return info

    const chatModels = info.models.filter((model) => !EMBEDDING_MODEL_PATTERN.test(model))
    const model = chatModels[0] ?? info.models[0]

    try {
      this.settings.update({ ai: { ollamaModel: model } })
      this.logger.info('Selected an installed Ollama model', { model, configured })
      return { ...info, model }
    } catch (error) {
      this.logger.warn('Could not persist the detected Ollama model', error)
      return info
    }
  }

  async test(id: ProviderId): Promise<AiProviderInfo> {
    this.logger.info('Provider connection test requested', { provider: id })
    return this.refreshOne(id)
  }

  setKey(id: ProviderId, rawKey: string): AiProviderInfo[] {
    const key = validateKey(rawKey)
    if (id === 'ollama') {
      throw new Error('Ollama does not use an API key')
    }

    this.vault.set(id, key)
    this.cache.delete(id)
    return this.list()
  }

  clearKey(id: ProviderId): AiProviderInfo[] {
    this.vault.clear(id)
    this.cache.delete(id)
    return this.list()
  }

  getInfo(id: ProviderId): AiProviderInfo {
    const info = this.list().find((provider) => provider.id === id)
    if (!info) throw new Error('Unknown provider')
    return info
  }

  getCredentialStatus(id: ProviderId): boolean {
    return this.vault.has(id)
  }

  getApiKey(id: ProviderId): string | undefined {
    return this.vault.get(id)
  }
}

export function isProviderId(value: unknown): value is ProviderId {
  return typeof value === 'string' && (PROVIDER_IDS as readonly string[]).includes(value)
}

function validateKey(rawKey: unknown): string {
  if (typeof rawKey !== 'string') throw new Error('API key must be text')
  const key = rawKey.trim()
  if (key.length < 8) throw new Error('API key is too short')
  if (key.length > MAX_KEY_LENGTH) throw new Error('API key is too long')
  if (/\s/.test(key)) throw new Error('API key must not contain spaces')
  return key
}
