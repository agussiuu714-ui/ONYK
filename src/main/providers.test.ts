import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '../shared/settings'
import { buildProviderInfo, listProviderInfo, probeProvider, streamChat } from './providers'

const encoder = new TextEncoder()

function streamBody(chunks: string[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    }
  })
}

function ndjsonResponse(chunks: string[]): Response {
  return new Response(streamBody(chunks), {
    status: 200,
    headers: { 'content-type': 'application/x-ndjson' }
  })
}

function sseResponse(chunks: string[]): Response {
  return new Response(streamBody(chunks), {
    status: 200,
    headers: { 'content-type': 'text/event-stream' }
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('provider metadata', () => {
  it('marks cloud providers without a key as needing configuration', () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      ai: { ...DEFAULT_SETTINGS.ai, activeProviderId: 'deepseek' as const }
    }
    const info = buildProviderInfo(settings, 'deepseek', false)

    expect(info.status).toBe('needs-key')
    expect(info.requiresKey).toBe(true)
    expect(info.active).toBe(true)
    expect(info.model).toBe('deepseek-chat')
  })

  it('does not require a key for a local-compatible endpoint', () => {
    const all = listProviderInfo(DEFAULT_SETTINGS, {
      ollama: false,
      deepseek: false,
      compatible: false
    })
    const compatible = all.find((provider) => provider.id === 'compatible')

    expect(compatible?.requiresKey).toBe(false)
    expect(compatible?.status).toBe('unknown')
    expect(all.map((provider) => provider.id)).toEqual(['ollama', 'deepseek', 'compatible'])
  })

  it('skips network probing when DeepSeek has no key', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const result = await probeProvider(DEFAULT_SETTINGS, 'deepseek', undefined)

    expect(result.status).toBe('needs-key')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('provider streaming adapters', () => {
  it('collects Ollama NDJSON deltas in order', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      ndjsonResponse([
        '{"model":"llama3.2","message":{"role":"assistant","content":"Hel"},"done":false}\n',
        '{"model":"llama3.2","message":{"role":"assistant","content":"lo"},"done":false}\n',
        '{"message":{"content":" ONYK"},"done":false}\n',
        '{"done":true}\n'
      ])
    )
    vi.stubGlobal('fetch', fetchMock)
    const deltas: string[] = []

    await streamChat({
      providerId: 'ollama',
      baseUrl: 'http://127.0.0.1:11434/',
      model: 'llama3.2',
      messages: [{ role: 'user', content: 'Hai' }],
      temperature: 0.7,
      maxTokens: 1024,
      signal: new AbortController().signal,
      onDelta: (delta) => deltas.push(delta)
    })

    expect(deltas.join('')).toBe('Hello ONYK')
    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:11434/api/chat',
      expect.objectContaining({ method: 'POST' })
    )
  })

  it('parses OpenAI-compatible SSE and sends the stored key only to main-process fetch', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      sseResponse([
        'data: {"choices":[{"delta":{"content":"Halo"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":" dunia"}}]}\n\n',
        'data: [DONE]\n\n'
      ])
    )
    vi.stubGlobal('fetch', fetchMock)
    const deltas: string[] = []

    await streamChat({
      providerId: 'compatible',
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'sk-private-123456789',
      model: 'custom-model',
      messages: [{ role: 'user', content: 'Hai' }],
      temperature: 0.4,
      maxTokens: 512,
      signal: new AbortController().signal,
      onDelta: (delta) => deltas.push(delta)
    })

    expect(deltas.join('')).toBe('Halo dunia')
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://api.example.com/v1/chat/completions')
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer sk-private-123456789')
  })

  it('accepts a single JSON completion from a compatible endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ choices: [{ message: { content: ' jawaban cepat' } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    )
    vi.stubGlobal('fetch', fetchMock)
    const deltas: string[] = []

    await streamChat({
      providerId: 'compatible',
      baseUrl: 'https://api.example.com/v1',
      model: 'custom-model',
      messages: [{ role: 'user', content: 'Hai' }],
      temperature: 0.7,
      maxTokens: 512,
      signal: new AbortController().signal,
      onDelta: (delta) => deltas.push(delta)
    })

    expect(deltas.join('')).toBe(' jawaban cepat')
  })

  it('turns a rejected key into a readable error', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { message: 'invalid key' } }), {
        status: 401,
        headers: { 'content-type': 'application/json' }
      })
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      streamChat({
        providerId: 'deepseek',
        baseUrl: 'https://api.deepseek.com',
        apiKey: 'bad-key',
        model: 'deepseek-chat',
        messages: [{ role: 'user', content: 'Hai' }],
        temperature: 0.7,
        maxTokens: 512,
        signal: new AbortController().signal,
        onDelta: () => undefined
      })
    ).rejects.toThrow(/API key was rejected/i)
  })

  it('propagates an aborted request without emitting deltas', async () => {
    const controller = new AbortController()
    const fetchMock = vi.fn().mockRejectedValue(new DOMException('Aborted', 'AbortError'))
    vi.stubGlobal('fetch', fetchMock)
    controller.abort()
    const onDelta = vi.fn()

    await expect(
      streamChat({
        providerId: 'ollama',
        baseUrl: 'http://127.0.0.1:11434',
        model: 'llama3.2',
        messages: [{ role: 'user', content: 'Hai' }],
        temperature: 0.7,
        maxTokens: 512,
        signal: controller.signal,
        onDelta
      })
    ).rejects.toThrow()
    expect(onDelta).not.toHaveBeenCalled()
  })
})
