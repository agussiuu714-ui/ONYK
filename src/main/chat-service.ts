import { randomUUID } from 'node:crypto'
import type {
  ChatConversation,
  ChatConversationSummary,
  ChatEvent,
  ChatMessage,
  ChatRetryInput,
  ChatSendInput,
  ChatStartResult,
  ProviderId
} from '../shared/ai'
import type { ConversationStore } from './conversation-store'
import type { CredentialVault } from './credential-vault'
import type { Logger } from './logger'
import { isProviderId } from './provider-service'
import { providerBaseUrl, providerModel, streamChat, type ChatTurn } from './providers'
import type { SettingsStore } from './settings-store'

const MAX_MESSAGE_CHARS = 16_000
const MAX_CONTEXT_MESSAGES = 40
const MAX_RESPONSE_CHARS = 150_000
const REQUEST_TIMEOUT_MS = 180_000
const PERSIST_INTERVAL_MS = 900
const SYSTEM_PROMPT =
  'You are ONYK, a concise and capable desktop AI assistant running inside a secure Windows application. ' +
  'Answer in the same language the user writes in. Be direct, practical and technically accurate. ' +
  'Never claim to have performed an action you did not perform.'

interface ActiveRequest {
  requestId: string
  conversationId: string
  assistantMessageId: string
  controller: AbortController
  timer: NodeJS.Timeout
  timedOut: boolean
  overflowed: boolean
  deleted: boolean
}

interface ChatServiceOptions {
  settings: SettingsStore
  vault: CredentialVault
  conversations: ConversationStore
  logger: Logger
  emit: (event: ChatEvent) => void
}

export class ChatService {
  private readonly requests = new Map<string, ActiveRequest>()

  constructor(private readonly options: ChatServiceOptions) {}

  list(): ChatConversationSummary[] {
    return this.options.conversations.list()
  }

  get(id: string): ChatConversation | null {
    return this.options.conversations.get(id)
  }

  delete(id: string): boolean {
    for (const request of this.requests.values()) {
      if (request.conversationId === id) {
        // Mark first so the aborted generation cannot persist the conversation
        // again after it has been deleted.
        request.deleted = true
        request.controller.abort()
        this.requests.delete(request.requestId)
      }
    }
    return this.options.conversations.delete(id)
  }

  send(input: ChatSendInput): ChatStartResult {
    const content = validateContent(input?.content)
    const conversationId = optionalId(input?.conversationId)
    const providerId = this.resolveProviderId(input?.providerId)
    const model = this.resolveModel(providerId, input?.model)

    this.assertProviderReady(providerId)

    let conversation: ChatConversation
    if (conversationId) {
      const existing = this.options.conversations.get(conversationId)
      if (!existing) throw new Error('That conversation no longer exists')
      conversation = existing
      this.assertNotStreaming(conversation.id)
    } else {
      const now = Date.now()
      conversation = {
        id: `conv_${randomUUID()}`,
        title: deriveTitle(content),
        createdAt: now,
        updatedAt: now,
        providerId,
        model,
        messages: []
      }
    }

    const userMessage: ChatMessage = {
      id: `msg_${randomUUID()}`,
      role: 'user',
      content,
      createdAt: Date.now(),
      status: 'complete'
    }

    conversation.messages.push(userMessage)
    conversation.providerId = providerId
    conversation.model = model
    conversation.updatedAt = Date.now()

    return this.begin(conversation, providerId, model)
  }

  retry(input: ChatRetryInput): ChatStartResult {
    const conversationId = optionalId(input?.conversationId)
    if (!conversationId) throw new Error('A conversation is required')

    const conversation = this.options.conversations.get(conversationId)
    if (!conversation) throw new Error('That conversation no longer exists')
    this.assertNotStreaming(conversation.id)

    const lastUserIndex = findLastUserIndex(conversation.messages)
    if (lastUserIndex < 0) throw new Error('There is no message to retry')

    const providerId = this.resolveProviderId(input?.providerId ?? conversation.providerId)
    const model = this.resolveModel(providerId, input?.model ?? conversation.model)
    this.assertProviderReady(providerId)

    // Regeneration replaces everything after the last user turn.
    conversation.messages = conversation.messages.slice(0, lastUserIndex + 1)
    conversation.providerId = providerId
    conversation.model = model
    conversation.updatedAt = Date.now()

    return this.begin(conversation, providerId, model)
  }

  cancel(requestId: string): boolean {
    const request = this.requests.get(requestId)
    if (!request) return false
    request.controller.abort()
    return true
  }

  cancelAll(): void {
    for (const request of this.requests.values()) {
      request.controller.abort()
    }
  }

  private begin(
    conversation: ChatConversation,
    providerId: ProviderId,
    model: string
  ): ChatStartResult {
    const assistantMessage: ChatMessage = {
      id: `msg_${randomUUID()}`,
      role: 'assistant',
      content: '',
      createdAt: Date.now(),
      status: 'streaming',
      providerId,
      model
    }

    conversation.messages.push(assistantMessage)
    conversation.updatedAt = Date.now()
    this.options.conversations.upsert(conversation)

    const requestId = `req_${randomUUID()}`
    const controller = new AbortController()
    const request: ActiveRequest = {
      requestId,
      conversationId: conversation.id,
      assistantMessageId: assistantMessage.id,
      controller,
      timedOut: false,
      overflowed: false,
      deleted: false,
      timer: setTimeout(() => {
        request.timedOut = true
        controller.abort()
      }, REQUEST_TIMEOUT_MS)
    }

    this.requests.set(requestId, request)

    // Let the IPC reply reach the renderer before the first delta can arrive.
    setTimeout(() => {
      void this.generate(request)
    }, 0)

    return {
      requestId,
      conversation: cloneConversation(conversation),
      assistantMessageId: assistantMessage.id
    }
  }

  private async generate(request: ActiveRequest): Promise<void> {
    const conversation = this.options.conversations.get(request.conversationId)
    const assistant = conversation?.messages.find((message) => message.id === request.assistantMessageId)

    if (!conversation || !assistant || request.deleted) {
      this.requests.delete(request.requestId)
      clearTimeout(request.timer)
      return
    }

    const providerId = conversation.providerId ?? this.options.settings.get().ai.activeProviderId
    const model = assistant.model ?? providerModel(this.options.settings.get(), providerId)
    const settings = this.options.settings.get()
    const context = buildContext(conversation, assistant.id)

    let lastPersist = Date.now()

    try {
      await streamChat({
        providerId,
        baseUrl: providerBaseUrl(settings, providerId),
        apiKey: this.options.vault.get(providerId),
        model,
        messages: context,
        temperature: settings.ai.temperature,
        maxTokens: settings.ai.maxTokens,
        signal: request.controller.signal,
        onDelta: (delta) => {
          if (request.deleted || request.controller.signal.aborted) return
          if (assistant.content.length >= MAX_RESPONSE_CHARS) {
            request.overflowed = true
            request.controller.abort()
            return
          }

          assistant.content += delta
          conversation.updatedAt = Date.now()
          this.options.emit({
            type: 'delta',
            requestId: request.requestId,
            conversationId: conversation.id,
            messageId: assistant.id,
            delta
          })

          const now = Date.now()
          if (now - lastPersist >= PERSIST_INTERVAL_MS) {
            lastPersist = now
            this.options.conversations.upsert(conversation)
          }
        }
      })

      if (request.deleted) return
      if (request.controller.signal.aborted) {
        throw new Error('aborted')
      }

      assistant.status = 'complete'
      assistant.error = undefined
      conversation.updatedAt = Date.now()
      this.options.conversations.upsert(conversation)
      this.options.emit({ type: 'done', requestId: request.requestId, conversation: cloneConversation(conversation) })
    } catch (error) {
      if (request.deleted) return

      const aborted = request.controller.signal.aborted
      conversation.updatedAt = Date.now()

      if (aborted) {
        if (request.overflowed) {
          assistant.status = 'error'
          assistant.error = 'The response exceeded the maximum length ONYK can store.'
          assistant.content = `${assistant.content}\n\n[Response truncated]`
          this.options.conversations.upsert(conversation)
          this.options.emit({
            type: 'error',
            requestId: request.requestId,
            conversation: cloneConversation(conversation),
            error: assistant.error
          })
        } else if (request.timedOut) {
          assistant.status = 'error'
          assistant.error = 'The provider did not finish responding within three minutes.'
          this.options.conversations.upsert(conversation)
          this.options.emit({
            type: 'error',
            requestId: request.requestId,
            conversation: cloneConversation(conversation),
            error: assistant.error
          })
        } else {
          assistant.status = 'cancelled'
          assistant.error = undefined
          this.options.conversations.upsert(conversation)
          this.options.emit({
            type: 'cancelled',
            requestId: request.requestId,
            conversation: cloneConversation(conversation)
          })
        }
      } else {
        const message = error instanceof Error ? error.message : 'The provider request failed.'
        this.options.logger.warn('Chat generation failed', {
          provider: providerId,
          model,
          reason: message
        })
        assistant.status = 'error'
        assistant.error = message
        this.options.conversations.upsert(conversation)
        this.options.emit({
          type: 'error',
          requestId: request.requestId,
          conversation: cloneConversation(conversation),
          error: message
        })
      }
    } finally {
      clearTimeout(request.timer)
      this.requests.delete(request.requestId)
    }
  }

  private assertProviderReady(providerId: ProviderId): void {
    if (providerId === 'deepseek' && !this.options.vault.has(providerId)) {
      throw new Error(
        'DeepSeek needs an API key. Add one in System Config → AI Providers before sending.'
      )
    }
  }

  private assertNotStreaming(conversationId: string): void {
    for (const request of this.requests.values()) {
      if (request.conversationId === conversationId) {
        throw new Error('A response is already streaming in this conversation. Stop it first.')
      }
    }
  }

  private resolveProviderId(value: unknown): ProviderId {
    if (value === undefined || value === null) {
      return this.options.settings.get().ai.activeProviderId
    }
    if (!isProviderId(value)) throw new Error('Unknown AI provider')
    return value
  }

  private resolveModel(providerId: ProviderId, value: unknown): string {
    if (value === undefined || value === null || value === '') {
      return providerModel(this.options.settings.get(), providerId)
    }
    if (typeof value !== 'string') throw new Error('Model name must be text')
    const model = value.trim()
    if (model.length === 0) return providerModel(this.options.settings.get(), providerId)
    if (model.length > 160) throw new Error('Model name is too long')
    return model
  }
}

function buildContext(conversation: ChatConversation, assistantId: string): ChatTurn[] {
  const history: ChatTurn[] = []

  for (const message of conversation.messages) {
    if (message.id === assistantId) continue
    if (message.role === 'assistant') {
      if (message.status !== 'complete' || message.content.trim().length === 0) continue
    }
    history.push({
      role: message.role,
      content: message.content.slice(0, MAX_MESSAGE_CHARS)
    })
  }

  return [
    { role: 'system', content: SYSTEM_PROMPT },
    ...history.slice(-MAX_CONTEXT_MESSAGES)
  ]
}

function findLastUserIndex(messages: ChatMessage[]): number {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index]?.role === 'user') return index
  }
  return -1
}

function validateContent(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Message must be text')
  const content = value.trim()
  if (content.length === 0) throw new Error('Message is empty')
  if (content.length > MAX_MESSAGE_CHARS) {
    throw new Error(`Messages are limited to ${MAX_MESSAGE_CHARS.toLocaleString()} characters`)
  }
  return content
}

function optionalId(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value !== 'string') throw new Error('Conversation identifier must be text')
  if (value.length > 120) throw new Error('Conversation identifier is invalid')
  return value
}

function deriveTitle(content: string): string {
  const collapsed = content.replace(/\s+/g, ' ').trim()
  if (collapsed.length === 0) return 'New neural link'
  return collapsed.length > 58 ? `${collapsed.slice(0, 57)}…` : collapsed
}

function cloneConversation(conversation: ChatConversation): ChatConversation {
  return {
    ...conversation,
    messages: conversation.messages.map((message) => ({ ...message }))
  }
}
