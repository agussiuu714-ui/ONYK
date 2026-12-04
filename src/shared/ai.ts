export const PROVIDER_IDS = ['ollama', 'deepseek', 'compatible'] as const
export type ProviderId = (typeof PROVIDER_IDS)[number]

export const PROVIDER_LABELS: Record<ProviderId, string> = {
  ollama: 'Ollama',
  deepseek: 'DeepSeek',
  compatible: 'Custom endpoint'
}

export const PROVIDER_KINDS: Record<ProviderId, 'local' | 'cloud'> = {
  ollama: 'local',
  deepseek: 'cloud',
  compatible: 'cloud'
}

export const PROVIDER_REQUIRES_KEY: Record<ProviderId, boolean> = {
  ollama: false,
  deepseek: true,
  // Local OpenAI-compatible servers often run without a key, so the custom
  // endpoint accepts one but does not require it.
  compatible: false
}

export const PROVIDER_DEFAULT_MODELS: Record<ProviderId, string> = {
  ollama: 'llama3.2',
  deepseek: 'deepseek-chat',
  compatible: 'gpt-4o-mini'
}

export const DEEPSEEK_MODELS = ['deepseek-chat', 'deepseek-reasoner'] as const
export const COMPATIBLE_FALLBACK_MODELS = ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4.1'] as const

export type AiProviderStatus = 'unknown' | 'ready' | 'offline' | 'needs-key'

export interface AiProviderInfo {
  id: ProviderId
  label: string
  kind: 'local' | 'cloud'
  requiresKey: boolean
  keyConfigured: boolean
  status: AiProviderStatus
  baseUrl: string
  model: string
  models: string[]
  active: boolean
  checkedAt?: number
  latencyMs?: number
  error?: string
}

export type ChatMessageRole = 'user' | 'assistant'
export type ChatMessageStatus = 'complete' | 'streaming' | 'error' | 'cancelled'

export interface ChatMessage {
  id: string
  role: ChatMessageRole
  content: string
  createdAt: number
  status: ChatMessageStatus
  providerId?: ProviderId
  model?: string
  error?: string
}

export interface ChatConversation {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  providerId?: ProviderId
  model?: string
  messages: ChatMessage[]
}

export interface ChatConversationSummary {
  id: string
  title: string
  updatedAt: number
  messageCount: number
  preview: string
}

export interface ChatSendInput {
  conversationId?: string
  content: string
  providerId?: ProviderId
  model?: string
}

export interface ChatRetryInput {
  conversationId: string
  providerId?: ProviderId
  model?: string
}

export interface ChatStartResult {
  requestId: string
  conversation: ChatConversation
  assistantMessageId: string
}

export type ChatEvent =
  | {
      type: 'delta'
      requestId: string
      conversationId: string
      messageId: string
      delta: string
    }
  | {
      type: 'done'
      requestId: string
      conversation: ChatConversation
    }
  | {
      type: 'error'
      requestId: string
      conversation: ChatConversation
      error: string
    }
  | {
      type: 'cancelled'
      requestId: string
      conversation: ChatConversation
    }
