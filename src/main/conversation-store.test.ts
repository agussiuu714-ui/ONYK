import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChatConversation } from '../shared/ai'
import { ConversationStore } from './conversation-store'
import type { Logger } from './logger'

function makeLogger(): Logger {
  return {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  } as unknown as Logger
}

function makeConversation(id = 'conv_1', updatedAt = 100): ChatConversation {
  return {
    id,
    title: 'Contoh percakapan',
    createdAt: 90,
    updatedAt,
    providerId: 'ollama',
    model: 'llama3.2',
    messages: [
      {
        id: 'msg_1',
        role: 'user',
        content: 'Halo ONYK',
        createdAt: 95,
        status: 'complete'
      },
      {
        id: 'msg_2',
        role: 'assistant',
        content: 'Halo. Ada yang bisa dibantu?',
        createdAt: 96,
        status: 'complete',
        providerId: 'ollama',
        model: 'llama3.2'
      }
    ]
  }
}

let root: string

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'onyk-conversations-'))
})

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

describe('ConversationStore', () => {
  it('persists conversations and exposes sorted summaries', () => {
    const file = path.join(root, 'conversations.json')
    const store = new ConversationStore(file, makeLogger())
    store.init()

    store.upsert(makeConversation('conv_old', 100))
    store.upsert(makeConversation('conv_new', 200))
    store.flush()

    const reloaded = new ConversationStore(file, makeLogger())
    reloaded.init()
    const list = reloaded.list()

    expect(list.map((item) => item.id)).toEqual(['conv_new', 'conv_old'])
    expect(list[0]?.messageCount).toBe(2)
    expect(list[0]?.preview).toContain('Ada yang bisa dibantu')
    expect(reloaded.get('conv_old')?.messages[0]?.content).toBe('Halo ONYK')
  })

  it('marks interrupted streams as errors instead of leaving them streaming', () => {
    const file = path.join(root, 'conversations.json')
    const store = new ConversationStore(file, makeLogger())
    store.init()

    const conversation = makeConversation()
    conversation.messages.push({
      id: 'msg_3',
      role: 'assistant',
      content: 'setengah',
      createdAt: 97,
      status: 'streaming'
    })
    store.upsert(conversation)
    store.flush()

    const reloaded = new ConversationStore(file, makeLogger())
    reloaded.init()
    const message = reloaded.get('conv_1')?.messages[2]

    expect(message?.status).toBe('error')
    expect(message?.error).toMatch(/interrupted/i)
  })

  it('quarantines an invalid file and starts empty', () => {
    const file = path.join(root, 'conversations.json')
    fs.writeFileSync(file, JSON.stringify({ version: 99, conversations: [] }), 'utf8')
    const logger = makeLogger()
    const store = new ConversationStore(file, logger)

    store.init()

    expect(store.list()).toEqual([])
    expect(logger.warn).toHaveBeenCalled()
    expect(fs.readdirSync(root).some((name) => name.includes('.corrupt-'))).toBe(true)
  })

  it('deletes a conversation and stops tracking it', () => {
    const store = new ConversationStore(path.join(root, 'conversations.json'), makeLogger())
    store.init()
    store.upsert(makeConversation())

    expect(store.delete('conv_1')).toBe(true)
    expect(store.delete('conv_1')).toBe(false)
    expect(store.get('conv_1')).toBeNull()
    expect(store.list()).toEqual([])
  })
})
