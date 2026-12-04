import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChatEvent } from '../shared/ai'
import { DEFAULT_SETTINGS, type Settings } from '../shared/settings'
import { ChatService } from './chat-service'
import { ConversationStore } from './conversation-store'
import type { CredentialVault } from './credential-vault'
import type { Logger } from './logger'
import type { SettingsStore } from './settings-store'

const encoder = new TextEncoder()

function ndjson(chunks: string[], signal?: AbortSignal): Response {
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
        if (signal) {
          signal.addEventListener('abort', () => {
            controller.error(new DOMException('Aborted', 'AbortError'))
          })
        } else {
          controller.close()
        }
      }
    }),
    { status: 200, headers: { 'content-type': 'application/x-ndjson' } }
  )
}

function line(content: string, done = false): string {
  return `${JSON.stringify({ message: { content, done } })}\n`
}

function makeLogger(): Logger {
  return {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  } as unknown as Logger
}

function makeSettings(overrides: Partial<Settings['ai']> = {}): SettingsStore {
  const settings: Settings = {
    ...DEFAULT_SETTINGS,
    ai: { ...DEFAULT_SETTINGS.ai, activeProviderId: 'ollama', ollamaModel: 'test-model', ...overrides }
  }
  return { get: () => settings } as unknown as SettingsStore
}

function makeVault(): CredentialVault {
  return {
    get: vi.fn().mockReturnValue(undefined),
    has: vi.fn().mockReturnValue(false)
  } as unknown as CredentialVault
}

async function waitFor(predicate: () => boolean, timeoutMs = 3000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('Timed out waiting for a chat event')
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

function requestBody(call: unknown[]): { model: string; messages: Array<{ role: string; content: string }> } {
  const init = call[1] as RequestInit
  return JSON.parse(String(init.body)) as {
    model: string
    messages: Array<{ role: string; content: string }>
  }
}

let root: string

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'onyk-chat-'))
})

afterEach(() => {
  vi.unstubAllGlobals()
  fs.rmSync(root, { recursive: true, force: true })
})

describe('ChatService', () => {
  it('streams a response, persists it and sends the conversation as context', async () => {
    const fetchMock = vi.fn().mockResolvedValue(ndjson([line('Halo ', false), line('dari Ollama'), line('', true)]))
    vi.stubGlobal('fetch', fetchMock)

    const events: ChatEvent[] = []
    const store = new ConversationStore(path.join(root, 'conversations.json'), makeLogger())
    store.init()
    const chat = new ChatService({
      settings: makeSettings(),
      vault: makeVault(),
      conversations: store,
      logger: makeLogger(),
      emit: (event) => events.push(event)
    })

    const result = chat.send({ content: 'Halo ONYK' })
    await waitFor(() => events.some((event) => event.type === 'done'))

    const saved = store.get(result.conversation.id)
    expect(saved?.messages.map((message) => message.content)).toEqual(['Halo ONYK', 'Halo dari Ollama'])
    expect(saved?.messages[1]?.status).toBe('complete')
    expect(result.conversation.messages).toHaveLength(2)

    const body = requestBody(fetchMock.mock.calls[0] ?? [])
    expect(body.model).toBe('test-model')
    expect(body.messages[0]?.role).toBe('system')
    expect(body.messages.at(-1)).toEqual({ role: 'user', content: 'Halo ONYK' })
  })

  it('retries after the last user turn with a different model', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(ndjson([line('jawaban pertama'), line('', true)]))
      .mockResolvedValueOnce(ndjson([line('jawaban kedua'), line('', true)]))
    vi.stubGlobal('fetch', fetchMock)

    const events: ChatEvent[] = []
    const store = new ConversationStore(path.join(root, 'conversations.json'), makeLogger())
    store.init()
    const chat = new ChatService({
      settings: makeSettings(),
      vault: makeVault(),
      conversations: store,
      logger: makeLogger(),
      emit: (event) => events.push(event)
    })

    const first = chat.send({ content: 'Tolong ringkas' })
    await waitFor(() => events.filter((event) => event.type === 'done').length === 1)

    const retry = chat.retry({ conversationId: first.conversation.id, model: 'llama3.2' })
    await waitFor(() => events.filter((event) => event.type === 'done').length === 2)

    const saved = store.get(retry.conversation.id)
    expect(saved?.messages).toHaveLength(2)
    expect(saved?.messages[1]?.content).toBe('jawaban kedua')
    expect(saved?.model).toBe('llama3.2')
    const body = requestBody(fetchMock.mock.calls[1] ?? [])
    expect(body.model).toBe('llama3.2')
    expect(body.messages.filter((message) => message.role === 'assistant')).toEqual([])
  })

  it('marks a cancelled stream as stopped and keeps the partial answer', async () => {
    const fetchMock = vi.fn().mockImplementation((_url: string, init: RequestInit) =>
      Promise.resolve(ndjson([line('bagian awal', false)], init.signal ?? undefined))
    )
    vi.stubGlobal('fetch', fetchMock)

    const events: ChatEvent[] = []
    const store = new ConversationStore(path.join(root, 'conversations.json'), makeLogger())
    store.init()
    const chat = new ChatService({
      settings: makeSettings(),
      vault: makeVault(),
      conversations: store,
      logger: makeLogger(),
      emit: (event) => events.push(event)
    })

    const result = chat.send({ content: 'Tulis panjang' })
    await waitFor(() => events.some((event) => event.type === 'delta'))
    expect(chat.cancel(result.requestId)).toBe(true)
    await waitFor(() => events.some((event) => event.type === 'cancelled'))

    const assistant = store.get(result.conversation.id)?.messages[1]
    expect(assistant?.status).toBe('cancelled')
    expect(assistant?.content).toBe('bagian awal')
  })

  it('does not resurrect a conversation deleted while it is streaming', async () => {
    const fetchMock = vi.fn().mockImplementation((_url: string, init: RequestInit) =>
      Promise.resolve(ndjson([line('bagian awal', false)], init.signal ?? undefined))
    )
    vi.stubGlobal('fetch', fetchMock)

    const events: ChatEvent[] = []
    const store = new ConversationStore(path.join(root, 'conversations.json'), makeLogger())
    store.init()
    const chat = new ChatService({
      settings: makeSettings(),
      vault: makeVault(),
      conversations: store,
      logger: makeLogger(),
      emit: (event) => events.push(event)
    })

    const result = chat.send({ content: 'Hapus percakapan ini' })
    await waitFor(() => events.some((event) => event.type === 'delta'))

    expect(chat.delete(result.conversation.id)).toBe(true)
    const eventsAfterDelete = events.length
    expect(store.get(result.conversation.id)).toBeNull()

    await new Promise((resolve) => setTimeout(resolve, 80))

    expect(store.get(result.conversation.id)).toBeNull()
    expect(store.list()).toEqual([])
    expect(
      events
        .slice(eventsAfterDelete)
        .some((event) => event.type === 'done' || event.type === 'cancelled' || event.type === 'error')
    ).toBe(false)
  })

  it('reports provider failures on the assistant message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('provider sedang sibuk')))

    const events: ChatEvent[] = []
    const store = new ConversationStore(path.join(root, 'conversations.json'), makeLogger())
    store.init()
    const chat = new ChatService({
      settings: makeSettings(),
      vault: makeVault(),
      conversations: store,
      logger: makeLogger(),
      emit: (event) => events.push(event)
    })

    const result = chat.send({ content: 'Coba jawab' })
    await waitFor(() => events.some((event) => event.type === 'error'))

    const assistant = store.get(result.conversation.id)?.messages[1]
    expect(assistant?.status).toBe('error')
    expect(assistant?.error).toBe('provider sedang sibuk')
  })

  it('blocks DeepSeek chat until a key is stored', () => {
    const chat = new ChatService({
      settings: makeSettings({ activeProviderId: 'deepseek' }),
      vault: makeVault(),
      conversations: new ConversationStore(path.join(root, 'conversations.json'), makeLogger()),
      logger: makeLogger(),
      emit: () => undefined
    })

    expect(() => chat.send({ content: 'Hai' })).toThrow(/API key/i)
  })
})
