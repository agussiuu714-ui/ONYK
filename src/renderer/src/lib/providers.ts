import type { AiProviderInfo, ProviderId } from '@shared/ai'
import { PROVIDER_DEFAULT_MODELS, PROVIDER_IDS, PROVIDER_LABELS } from '@shared/ai'
import type { Settings, SettingsPatch } from '@shared/settings'

export type ModelField = 'ollamaModel' | 'deepseekModel' | 'compatibleModel'
export type EndpointField = 'ollamaBaseUrl' | 'deepseekBaseUrl' | 'compatibleBaseUrl'

export const EXPANDED_PROVIDERS = PROVIDER_IDS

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

export function providerEndpoint(settings: Settings, id: ProviderId): string {
  switch (id) {
    case 'ollama':
      return settings.ai.ollamaBaseUrl
    case 'deepseek':
      return settings.ai.deepseekBaseUrl
    case 'compatible':
      return settings.ai.compatibleBaseUrl
  }
}

export function providerLabel(settings: Settings, id: ProviderId): string {
  return id === 'compatible' ? settings.ai.compatibleName : PROVIDER_LABELS[id]
}

export function modelPatch(id: ProviderId, model: string): SettingsPatch {
  const field: ModelField =
    id === 'ollama' ? 'ollamaModel' : id === 'deepseek' ? 'deepseekModel' : 'compatibleModel'
  return { ai: { [field]: model } as Partial<Settings['ai']> }
}

export function endpointPatch(id: ProviderId, endpoint: string): SettingsPatch {
  const field: EndpointField =
    id === 'ollama'
      ? 'ollamaBaseUrl'
      : id === 'deepseek'
        ? 'deepseekBaseUrl'
        : 'compatibleBaseUrl'
  return { ai: { [field]: endpoint } as Partial<Settings['ai']> }
}

export function defaultModel(id: ProviderId): string {
  return PROVIDER_DEFAULT_MODELS[id]
}

export type StatusTone = 'ok' | 'warn' | 'off' | 'idle'

export function providerStatusTone(status: AiProviderInfo['status']): StatusTone {
  switch (status) {
    case 'ready':
      return 'ok'
    case 'needs-key':
      return 'warn'
    case 'offline':
      return 'off'
    default:
      return 'idle'
  }
}

export function providerStatusLabel(info: AiProviderInfo): string {
  switch (info.status) {
    case 'ready':
      return `ONLINE${info.latencyMs ? ` · ${info.latencyMs} MS` : ''}`
    case 'needs-key':
      return info.keyConfigured ? 'KEY REJECTED' : 'KEY REQUIRED'
    case 'offline':
      return 'OFFLINE'
    default:
      return info.keyConfigured ? 'KEY READY' : 'NOT TESTED'
  }
}
