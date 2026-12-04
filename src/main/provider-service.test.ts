import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, type Settings } from '../shared/settings'
import type { CredentialVault } from './credential-vault'
import type { Logger } from './logger'
import { ProviderService } from './provider-service'
import type { SettingsStore } from './settings-store'

function makeLogger(): Logger {
  return {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  } as unknown as Logger
}

function makeVault(): CredentialVault {
  return {
    get: vi.fn().mockReturnValue(undefined),
    getStatus: vi.fn().mockReturnValue({ ollama: false, deepseek: false, compatible: false }),
    has: vi.fn().mockReturnValue(false)
  } as unknown as CredentialVault
}

function makeSettings(initial: Settings = DEFAULT_SETTINGS): SettingsStore {
  let current = initial
  return {
    get: () => current,
    update: (patch: unknown) => {
      const typed = patch as { ai?: Partial<Settings['ai']> }
      current = { ...current, ai: { ...current.ai, ...(typed.ai ?? {}) } }
      return current
    }
  } as unknown as SettingsStore
}

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

function stubOllama(models: string[]): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/api/version')) return json({ version: '0.40.21' })
      if (url.endsWith('/api/tags')) {
        return json({ models: models.map((name) => ({ name })) })
      }
      if (url.endsWith('/models')) return json({ data: [] })
      return new Response('not found', { status: 404 })
    })
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('ProviderService Ollama model adoption', () => {
  it('selects an installed chat model when the configured model is missing', async () => {
    stubOllama(['nomic-embed-text:latest', 'qwen2.5:1.5b'])
    const settings = makeSettings({
      ...DEFAULT_SETTINGS,
      ai: { ...DEFAULT_SETTINGS.ai, activeProviderId: 'ollama', ollamaModel: 'llama3.2' }
    })
    const service = new ProviderService(settings, makeVault(), makeLogger())

    const providers = await service.refresh()
    const ollama = providers.find((provider) => provider.id === 'ollama')

    expect(ollama?.status).toBe('ready')
    expect(ollama?.model).toBe('qwen2.5:1.5b')
    expect(settings.get().ai.ollamaModel).toBe('qwen2.5:1.5b')

    const listed = service.list().find((provider) => provider.id === 'ollama')
    expect(listed?.status).toBe('ready')
    expect(listed?.model).toBe('qwen2.5:1.5b')
    expect(listed?.models).toContain('qwen2.5:1.5b')
  })

  it('keeps a configured model that is already installed', async () => {
    stubOllama(['qwen2.5:1.5b', 'llama3.2:latest'])
    const settings = makeSettings({
      ...DEFAULT_SETTINGS,
      ai: { ...DEFAULT_SETTINGS.ai, activeProviderId: 'ollama', ollamaModel: 'llama3.2:latest' }
    })
    const update = vi.spyOn(settings, 'update')
    const service = new ProviderService(settings, makeVault(), makeLogger())

    const ollama = await service.refreshOne('ollama')

    expect(ollama.model).toBe('llama3.2:latest')
    expect(update).not.toHaveBeenCalled()
  })
})
