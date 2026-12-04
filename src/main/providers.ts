import type { AiProviderInfo, AiProviderStatus, ProviderId } from '../shared/ai'
import {
  COMPATIBLE_FALLBACK_MODELS,
  DEEPSEEK_MODELS,
  PROVIDER_IDS,
  PROVIDER_KINDS,
  PROVIDER_LABELS,
  PROVIDER_REQUIRES_KEY
} from '../shared/ai'
import type { Settings } from '../shared/settings'
import { normalizeBaseUrl, probeOllama } from './ollama'

const PROBE_TIMEOUT_MS = 6500
const MAX_MODELS = 100

export interface ChatTurn {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface StreamChatOptions {
  providerId: ProviderId
  baseUrl: string
  apiKey?: string
  model: string
  messages: ChatTurn[]
  temperature: number
  maxTokens: number
  signal: AbortSignal
  onDelta: (delta: string) => void
}

export function providerBaseUrl(settings: Settings, id: ProviderId): string {
  switch (id) {
    case 'ollama':
      return settings.ai.ollamaBaseUrl
    case 'deepseek':
      return settings.ai.deepseekBaseUrl
    case 'compatible':
      return settings.ai.compatibleBaseUrl
  }
}

export function providerModel(settings: Settings, id: ProviderId): string {
  switch (id) {
    case 'ollama':
      return settings.ai.ollamaModel
    case 'deepseek':
      return settings.ai.deepseekModel
    case 'compatible':
      return settings.ai.compatibleModel
  }
}

export function providerDisplayName(settings: Settings, id: ProviderId): string {
  return id === 'compatible' ? settings.ai.compatibleName : PROVIDER_LABELS[id]
}

export function buildProviderInfo(
  settings: Settings,
  id: ProviderId,
  keyConfigured: boolean
): AiProviderInfo {
  const requiresKey = PROVIDER_REQUIRES_KEY[id]
  return {
    id,
    label: providerDisplayName(settings, id),
    kind: PROVIDER_KINDS[id],
    requiresKey,
    keyConfigured,
    status: requiresKey && !keyConfigured ? 'needs-key' : 'unknown',
    baseUrl: providerBaseUrl(settings, id),
    model: providerModel(settings, id),
    models: fallbackModels(settings, id),
    active: settings.ai.activeProviderId === id
  }
}

export function listProviderInfo(
  settings: Settings,
  keyStatus: Record<ProviderId, boolean>
): AiProviderInfo[] {
  return PROVIDER_IDS.map((id) => buildProviderInfo(settings, id, keyStatus[id]))
}

export async function probeProvider(
  settings: Settings,
  id: ProviderId,
  apiKey: string | undefined
): Promise<AiProviderInfo> {
  const base = buildProviderInfo(settings, id, Boolean(apiKey))

  if (id === 'ollama') {
    const status = await probeOllama(base.baseUrl)
    return {
      ...base,
      status: status.available ? 'ready' : 'offline',
      baseUrl: status.baseUrl,
      models: status.models.length > 0 ? status.models.map((model) => model.name) : base.models,
      latencyMs: status.latencyMs,
      checkedAt: status.checkedAt,
      ...(status.available ? {} : { error: status.error ?? 'Ollama is not reachable' })
    }
  }

  if (!apiKey && id === 'deepseek') {
    return { ...base, status: 'needs-key', checkedAt: Date.now() }
  }

  return probeCloud(base, apiKey)
}

/** Streams a chat completion, calling onDelta for every text fragment. */
export async function streamChat(options: StreamChatOptions): Promise<void> {
  try {
    if (options.providerId === 'ollama') {
      await streamOllama(options)
      return
    }
    await streamOpenAi(options)
  } catch (error) {
    if (options.signal.aborted) throw error
    throw normalizeRequestError(error, options)
  }
}

async function probeCloud(base: AiProviderInfo, apiKey: string | undefined): Promise<AiProviderInfo> {
  const started = performance.now()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS)

  try {
    const headers: Record<string, string> = { accept: 'application/json' }
    if (apiKey) headers.authorization = `Bearer ${apiKey}`

    const response = await fetch(modelsUrl(base.baseUrl), {
      method: 'GET',
      headers,
      signal: controller.signal
    })

    const latencyMs = Math.max(1, Math.round(performance.now() - started))

    if (!response.ok) {
      const status: AiProviderStatus = response.status === 401 || response.status === 403 ? 'needs-key' : 'offline'
      return {
        ...base,
        status,
        checkedAt: Date.now(),
        latencyMs,
        error: await friendlyHttpError(response)
      }
    }

    const models = await readCloudModels(response)
    return {
      ...base,
      status: 'ready',
      models: models.length > 0 ? models : base.models,
      checkedAt: Date.now(),
      latencyMs
    }
  } catch (error) {
    return {
      ...base,
      status: 'offline',
      checkedAt: Date.now(),
      error:
        error instanceof Error && error.name === 'AbortError'
          ? `${base.label} did not respond in time`
          : `Could not reach ${base.label}`
    }
  } finally {
    clearTimeout(timer)
  }
}

async function readCloudModels(response: Response): Promise<string[]> {
  try {
    const payload = (await response.json()) as unknown
    const record = asRecord(payload)
    const data = record?.data
    if (!Array.isArray(data)) return []

    const models: string[] = []
    for (const item of data.slice(0, MAX_MODELS)) {
      const model = asRecord(item)
      if (model && typeof model.id === 'string' && model.id.length > 0) {
        models.push(model.id)
      }
    }
    return [...new Set(models)]
  } catch {
    return []
  }
}

async function streamOllama(options: StreamChatOptions): Promise<void> {
  const endpoint = `${normalizeBaseUrl(options.baseUrl)}/api/chat`
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      accept: 'application/x-ndjson',
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      model: options.model,
      messages: options.messages,
      stream: true,
      options: {
        temperature: options.temperature,
        num_predict: options.maxTokens
      }
    }),
    signal: options.signal
  })

  if (!response.ok) {
    throw new Error(await friendlyHttpError(response, 'Ollama'))
  }

  const reader = response.body?.getReader()
  if (!reader) throw new Error('Ollama returned an empty response stream')

  const decoder = new TextDecoder()
  let buffer = ''

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      let newline = buffer.indexOf('\n')
      while (newline >= 0) {
        const line = buffer.slice(0, newline).trim()
        buffer = buffer.slice(newline + 1)
        if (line.length > 0) {
          const finished = consumeOllamaLine(line, options.onDelta)
          if (finished) return
        }
        newline = buffer.indexOf('\n')
      }
    }

    const tail = buffer.trim()
    if (tail.length > 0) consumeOllamaLine(tail, options.onDelta)
  } finally {
    reader.releaseLock()
  }
}

function consumeOllamaLine(line: string, onDelta: (delta: string) => void): boolean {
  let payload: unknown
  try {
    payload = JSON.parse(line) as unknown
  } catch {
    return false
  }

  const record = asRecord(payload)
  if (!record) return false

  if (typeof record.error === 'string' && record.error.length > 0) {
    throw new Error(record.error)
  }

  const message = asRecord(record.message)
  if (message && typeof message.content === 'string' && message.content.length > 0) {
    onDelta(message.content)
  }

  return record.done === true
}

async function streamOpenAi(options: StreamChatOptions): Promise<void> {
  const endpoint = chatCompletionsUrl(options.baseUrl)
  const headers: Record<string, string> = {
    accept: 'text/event-stream',
    'content-type': 'application/json'
  }
  if (options.apiKey) headers.authorization = `Bearer ${options.apiKey}`

  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: options.model,
      messages: options.messages,
      stream: true,
      temperature: options.temperature,
      max_tokens: options.maxTokens
    }),
    signal: options.signal
  })

  if (!response.ok) {
    throw new Error(await friendlyHttpError(response))
  }

  const contentType = response.headers.get('content-type') ?? ''

  if (contentType.includes('application/json')) {
    const payload = (await response.json()) as unknown
    const content = readCompletionContent(payload)
    if (content.length > 0) options.onDelta(content)
    return
  }

  const reader = response.body?.getReader()
  if (!reader) throw new Error('The provider returned an empty response stream')

  const decoder = new TextDecoder()
  let buffer = ''
  let finished = false

  try {
    while (!finished) {
      const { value, done } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      let newline = buffer.indexOf('\n')
      while (newline >= 0) {
        const line = buffer.slice(0, newline).trim()
        buffer = buffer.slice(newline + 1)
        finished = consumeSseLine(line, options.onDelta)
        if (finished) break
        newline = buffer.indexOf('\n')
      }
    }

    if (!finished && buffer.trim().length > 0) {
      consumeSseLine(buffer.trim(), options.onDelta)
    }
  } finally {
    reader.releaseLock()
  }
}

/** Returns true when the stream signalled completion. */
function consumeSseLine(line: string, onDelta: (delta: string) => void): boolean {
  if (line.length === 0 || line.startsWith(':')) return false
  if (!line.startsWith('data:')) return false

  const data = line.slice(5).trim()
  if (data === '[DONE]') return true
  if (data.length === 0) return false

  let payload: unknown
  try {
    payload = JSON.parse(data) as unknown
  } catch {
    return false
  }

  const record = asRecord(payload)
  if (!record) return false

  if (record.error !== undefined) {
    throw new Error(describeProviderError(record.error))
  }

  const delta = readStreamDelta(record)
  if (delta.length > 0) onDelta(delta)
  return false
}

function readStreamDelta(record: Record<string, unknown>): string {
  const choices = record.choices
  if (!Array.isArray(choices) || choices.length === 0) return ''
  const choice = asRecord(choices[0])
  if (!choice) return ''

  const delta = asRecord(choice.delta)
  if (delta && typeof delta.content === 'string') return delta.content

  const message = asRecord(choice.message)
  if (message && typeof message.content === 'string') return message.content

  return typeof choice.text === 'string' ? choice.text : ''
}

function readCompletionContent(payload: unknown): string {
  const record = asRecord(payload)
  if (!record) return ''
  if (record.error !== undefined) throw new Error(describeProviderError(record.error))

  const choices = record.choices
  if (!Array.isArray(choices) || choices.length === 0) return ''
  const choice = asRecord(choices[0])
  if (!choice) return ''

  const message = asRecord(choice.message)
  if (message && typeof message.content === 'string') return message.content
  return typeof choice.text === 'string' ? choice.text : ''
}

async function friendlyHttpError(response: Response, label?: string): Promise<string> {
  const detail = await readErrorDetail(response)
  const provider = label ?? 'Provider'

  if (response.status === 401 || response.status === 403) {
    return 'API key was rejected. Check the credential in System Config.'
  }
  if (response.status === 404) {
    return detail
      ? `Model or endpoint not found: ${detail}`
      : 'Model or endpoint was not found. Check the provider configuration.'
  }
  if (response.status === 429) {
    return 'Provider rate limit or quota reached. Try again shortly.'
  }
  if (response.status >= 500) {
    return `${provider} is temporarily unavailable (HTTP ${response.status}).`
  }
  return detail
    ? `Request failed (HTTP ${response.status}): ${detail}`
    : `Request failed with HTTP ${response.status}.`
}

async function readErrorDetail(response: Response): Promise<string> {
  try {
    const text = (await response.text()).trim()
    if (text.length === 0) return ''

    try {
      const payload = JSON.parse(text) as unknown
      const record = asRecord(payload)
      if (record?.error !== undefined) return describeProviderError(record.error)
      if (typeof record?.message === 'string') return truncate(record.message)
    } catch {
      // Plain text error body.
    }

    return truncate(text)
  } catch {
    return ''
  }
}

function describeProviderError(error: unknown): string {
  if (typeof error === 'string') return truncate(error)
  const record = asRecord(error)
  if (record && typeof record.message === 'string') return truncate(record.message)
  return 'The provider returned an error.'
}

function normalizeRequestError(error: unknown, options: StreamChatOptions): Error {
  if (error instanceof Error) {
    const message = error.message
    if (
      message.includes('ECONNREFUSED') ||
      message.includes('fetch failed') ||
      message.includes('ENOTFOUND')
    ) {
      return new Error(`Could not reach ${providerLabel(options)} at ${options.baseUrl}`)
    }
    return error
  }
  return new Error('The provider request failed.')
}

function providerLabel(options: StreamChatOptions): string {
  return PROVIDER_LABELS[options.providerId]
}

function chatCompletionsUrl(baseUrl: string): string {
  const base = normalizeBaseUrl(baseUrl)
  if (/\/chat\/completions$/i.test(base)) return base
  return `${base}/chat/completions`
}

function modelsUrl(baseUrl: string): string {
  const base = normalizeBaseUrl(baseUrl)
  if (/\/chat\/completions$/i.test(base)) return base.replace(/\/chat\/completions$/i, '/models')
  return `${base}/models`
}

function fallbackModels(settings: Settings, id: ProviderId): string[] {
  const current = providerModel(settings, id)
  const presets =
    id === 'deepseek' ? [...DEEPSEEK_MODELS] : id === 'compatible' ? [...COMPATIBLE_FALLBACK_MODELS] : []
  return [...new Set([current, ...presets].filter((model) => model.length > 0))]
}

function truncate(value: string): string {
  const collapsed = value.replace(/\s+/g, ' ').trim()
  return collapsed.length > 300 ? `${collapsed.slice(0, 297)}…` : collapsed
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  return value as Record<string, unknown>
}
