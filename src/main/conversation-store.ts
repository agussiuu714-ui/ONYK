import { z } from 'zod'
import { PROVIDER_IDS, type ChatConversation, type ChatConversationSummary } from '../shared/ai'
import { quarantineFile, readJsonFile, writeJsonAtomic } from './json-file'
import type { Logger } from './logger'

const MAX_CONVERSATIONS = 100
const MAX_MESSAGES_PER_CONVERSATION = 300
const PREVIEW_LENGTH = 96

const messageSchema = z.object({
  id: z.string().min(1).max(120),
  role: z.enum(['user', 'assistant']),
  content: z.string().max(200_000),
  createdAt: z.number().finite(),
  status: z.enum(['complete', 'streaming', 'error', 'cancelled']),
  providerId: z.enum(PROVIDER_IDS).optional(),
  model: z.string().max(200).optional(),
  error: z.string().max(4_000).optional()
})

const conversationSchema = z.object({
  id: z.string().min(1).max(120),
  title: z.string().max(160),
  createdAt: z.number().finite(),
  updatedAt: z.number().finite(),
  providerId: z.enum(PROVIDER_IDS).optional(),
  model: z.string().max(200).optional(),
  messages: z.array(messageSchema).max(MAX_MESSAGES_PER_CONVERSATION)
})

const fileSchema = z.object({
  version: z.literal(1),
  conversations: z.array(conversationSchema).max(MAX_CONVERSATIONS)
})

type ConversationFile = z.infer<typeof fileSchema>

export class ConversationStore {
  private conversations = new Map<string, ChatConversation>()
  private dirty = false

  constructor(
    private readonly filePath: string,
    private readonly logger: Logger
  ) {}

  init(): void {
    let raw: unknown
    try {
      raw = readJsonFile(this.filePath)
    } catch (error) {
      this.logger.warn('Conversation file could not be read', error)
      quarantineFile(this.filePath)
      return
    }

    if (raw === undefined) return

    const result = fileSchema.safeParse(raw)
    if (!result.success) {
      this.logger.warn('Conversation file was invalid and has been quarantined')
      quarantineFile(this.filePath)
      return
    }

    // A crash mid-stream can leave a message marked as streaming. Treat it as
    // interrupted rather than spinning forever in the UI.
    for (const conversation of result.data.conversations) {
      for (const message of conversation.messages) {
        if (message.status === 'streaming') {
          message.status = 'error'
          message.error = 'Generation was interrupted when ONYK closed.'
        }
      }
      this.conversations.set(conversation.id, conversation)
    }

    this.logger.info('Conversations loaded', { count: this.conversations.size })
  }

  list(): ChatConversationSummary[] {
    return [...this.conversations.values()]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((conversation) => {
        const last = [...conversation.messages]
          .reverse()
          .find((message) => message.content.trim().length > 0)
        return {
          id: conversation.id,
          title: conversation.title,
          updatedAt: conversation.updatedAt,
          messageCount: conversation.messages.length,
          preview: last ? collapse(last.content).slice(0, PREVIEW_LENGTH) : ''
        }
      })
  }

  get(id: string): ChatConversation | null {
    const conversation = this.conversations.get(id)
    return conversation ? clone(conversation) : null
  }

  upsert(conversation: ChatConversation, persist = true): void {
    const parsed = conversationSchema.safeParse(conversation)
    if (!parsed.success) {
      this.logger.warn('Rejected an invalid conversation write')
      return
    }

    const next = parsed.data
    if (next.messages.length > MAX_MESSAGES_PER_CONVERSATION) {
      next.messages = next.messages.slice(-MAX_MESSAGES_PER_CONVERSATION)
    }

    this.conversations.set(next.id, next)
    this.trimConversations()
    this.dirty = true
    if (persist) this.flush()
  }

  delete(id: string): boolean {
    const removed = this.conversations.delete(id)
    if (removed) {
      this.dirty = true
      this.flush()
    }
    return removed
  }

  flush(): void {
    if (!this.dirty) return

    const payload: ConversationFile = {
      version: 1,
      conversations: [...this.conversations.values()].sort((a, b) => b.updatedAt - a.updatedAt)
    }

    try {
      writeJsonAtomic(this.filePath, payload)
      this.dirty = false
    } catch (error) {
      this.logger.error('Failed to save conversations', error)
    }
  }

  private trimConversations(): void {
    if (this.conversations.size <= MAX_CONVERSATIONS) return

    const ordered = [...this.conversations.values()].sort((a, b) => b.updatedAt - a.updatedAt)
    for (const conversation of ordered.slice(MAX_CONVERSATIONS)) {
      this.conversations.delete(conversation.id)
    }
  }
}

function clone(conversation: ChatConversation): ChatConversation {
  return {
    ...conversation,
    messages: conversation.messages.map((message) => ({ ...message }))
  }
}

function collapse(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}
