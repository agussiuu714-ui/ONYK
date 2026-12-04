import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { ChatConversation } from '../shared/ai'
import { DEFAULT_SETTINGS } from '../shared/settings'
import { ChatService } from './chat-service'
import { ConversationStore } from './conversation-store'
import type { CredentialVault } from './credential-vault'
import type { Logger } from './logger'
import { ProviderService } from './provider-service'
import { probeProvider, streamChat } from './providers'
import { SettingsStore } from './settings-store'

const baseUrl = process.env.ONYK_LIVE_OLLAMA_URL ?? 'http://127.0.0.1:11434'
const live = process.env.ONYK_LIVE_OLLAMA === '1'

function makeLogger(): Logger {
  return {
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined
  } as unknown as Logger
}

function makeVault(): CredentialVault {
  return {
    get: () => undefined,
    getStatus: () => ({ ollama: false, deepseek: false, compatible: false }),
    has: () => false
  } as unknown as CredentialVault
}

/**
 * Opt-in check against a real Ollama runtime. Run with:
 *   $env:ONYK_LIVE_OLLAMA='1'; npm test
 * Set ONYK_LIVE_OLLAMA_MODEL to pin a model; otherwise the first installed
 * model is used.
 */
describe.skipIf(!live)('live Ollama integration', () => {
  it('adopts an installed model when the configured one is missing', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'onyk-live-settings-'))
    try {
      const store = new SettingsStore(path.join(root, 'settings.json'), makeLogger())
      store.init()
      store.update({ ai: { ollamaBaseUrl: baseUrl, ollamaModel: 'model-that-is-not-installed' } })

      const service = new ProviderService(store, makeVault(), makeLogger())
      const info = await service.refreshOne('ollama')

      expect(info.status).toBe('ready')
      expect(info.models.length).toBeGreaterThan(0)
      expect(info.model).not.toBe('model-that-is-not-installed')
      expect(info.models).toContain(info.model)
      expect(store.get().ai.ollamaModel).toBe(info.model)
      expect(JSON.parse(fs.readFileSync(path.join(root, 'settings.json'), 'utf8')).ai.ollamaModel).toBe(
        info.model
      )
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  }, 30_000)

  it('probes the runtime and streams a real reply', async () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      ai: {
        ...DEFAULT_SETTINGS.ai,
        activeProviderId: 'ollama' as const,
        ollamaBaseUrl: baseUrl
      }
    }

    const info = await probeProvider(settings, 'ollama', undefined)
    expect(info.status).toBe('ready')
    expect(info.models.length).toBeGreaterThan(0)

    const model = process.env.ONYK_LIVE_OLLAMA_MODEL ?? info.models[0]
    let text = ''

    await streamChat({
      providerId: 'ollama',
      baseUrl,
      model,
      messages: [{ role: 'user', content: 'Reply with exactly: ONYK ONLINE' }],
      temperature: 0.1,
      maxTokens: 32,
      signal: new AbortController().signal,
      onDelta: (delta) => {
        text += delta
      }
    })

    expect(text.trim().length).toBeGreaterThan(0)
  }, 180_000)

  it('completes a real chat turn through ChatService', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'onyk-live-chat-'))
    try {
      const settings = new SettingsStore(path.join(root, 'settings.json'), makeLogger())
      settings.init()
      settings.update({ ai: { activeProviderId: 'ollama', ollamaBaseUrl: baseUrl } })

      // Mirror app startup: refresh adopts an installed model before chat.
      const providers = new ProviderService(settings, makeVault(), makeLogger())
      const info = await providers.refreshOne('ollama')
      expect(info.status).toBe('ready')
      expect(settings.get().ai.ollamaModel).toBe(info.model)

      const conversations = new ConversationStore(
        path.join(root, 'conversations.json'),
        makeLogger()
      )
      conversations.init()

      let settle: (conversation: ChatConversation) => void = () => undefined
      let fail: (error: Error) => void = () => undefined
      const finished = new Promise<ChatConversation>((resolve, reject) => {
        settle = resolve
        fail = reject
      })

      const service = new ChatService({
        settings,
        vault: makeVault(),
        conversations,
        logger: makeLogger(),
        emit: (event) => {
          if (event.type === 'done') settle(event.conversation)
          if (event.type === 'error') fail(new Error(event.error))
        }
      })

      const start = service.send({ content: 'Reply with exactly: ONYK ONLINE' })
      const conversation = await Promise.race([
        finished,
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('live chat timed out')), 180_000)
        )
      ])

      const assistant = conversation.messages.find(
        (message) => message.id === start.assistantMessageId
      )
      expect(assistant?.status).toBe('complete')
      expect(assistant?.content.trim().length).toBeGreaterThan(0)

      const reloaded = new ConversationStore(path.join(root, 'conversations.json'), makeLogger())
      reloaded.init()
      const persisted = reloaded.get(conversation.id)
      expect(persisted?.messages.at(-1)?.status).toBe('complete')
      expect(persisted?.messages.at(-1)?.content.trim().length).toBeGreaterThan(0)
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  }, 200_000)
})
