import type { OllamaModelInfo, OllamaStatus } from '../shared/types'

const PROBE_TIMEOUT_MS = 1800
const MAX_MODELS = 100

interface FetchOutcome {
  response?: Response
  error?: unknown
}

export async function probeOllama(baseUrl: string): Promise<OllamaStatus> {
  const started = performance.now()
  let normalized: string

  try {
    normalized = normalizeBaseUrl(baseUrl)
  } catch {
    return {
      available: false,
      baseUrl,
      models: [],
      checkedAt: Date.now(),
      error: 'The Ollama endpoint is not a valid URL'
    }
  }

  const [versionOutcome, tagsOutcome] = await Promise.all([
    request(`${normalized}/api/version`),
    request(`${normalized}/api/tags`)
  ])

  const version = await readVersion(versionOutcome)
  const models = await readModels(tagsOutcome)
  const available = Boolean(versionOutcome.response?.ok || tagsOutcome.response?.ok)

  return {
    available,
    baseUrl: displayUrl(normalized),
    version,
    models,
    latencyMs: Math.max(1, Math.round(performance.now() - started)),
    checkedAt: Date.now(),
    error: available ? undefined : describeFailure(versionOutcome, tagsOutcome)
  }
}

async function request(url: string): Promise<FetchOutcome> {
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS)
    })
    return { response }
  } catch (error) {
    return { error }
  }
}

async function readVersion(outcome: FetchOutcome): Promise<string | undefined> {
  if (!outcome.response?.ok) return undefined
  try {
    const payload = (await outcome.response.json()) as unknown
    const record = asRecord(payload)
    return typeof record?.version === 'string' ? record.version : undefined
  } catch {
    return undefined
  }
}

async function readModels(outcome: FetchOutcome): Promise<OllamaModelInfo[]> {
  if (!outcome.response?.ok) return []
  try {
    const payload = (await outcome.response.json()) as unknown
    const record = asRecord(payload)
    if (!Array.isArray(record?.models)) return []

    const models: OllamaModelInfo[] = []
    for (const item of record.models.slice(0, MAX_MODELS)) {
      const model = asRecord(item)
      if (!model || typeof model.name !== 'string') continue
      models.push({
        name: model.name,
        sizeBytes: typeof model.size === 'number' ? model.size : 0,
        modifiedAt: typeof model.modified_at === 'string' ? model.modified_at : ''
      })
    }
    return models
  } catch {
    return []
  }
}

function describeFailure(version: FetchOutcome, tags: FetchOutcome): string {
  const error = version.error ?? tags.error
  if (error instanceof Error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      return 'Ollama did not respond in time'
    }
    if (error.message.includes('ECONNREFUSED') || error.message.includes('fetch failed')) {
      return 'Ollama is not running on this machine'
    }
    return 'Ollama could not be reached'
  }
  return 'Ollama is not running on this machine'
}

export function normalizeBaseUrl(value: string): string {
  const url = new URL(value.trim())
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Unsupported protocol')
  }
  return url.toString().replace(/\/+$/, '')
}

function displayUrl(value: string): string {
  try {
    const url = new URL(value)
    url.username = ''
    url.password = ''
    return url.toString().replace(/\/+$/, '')
  } catch {
    return value
  }
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return undefined
  }
  return value as Record<string, unknown>
}
