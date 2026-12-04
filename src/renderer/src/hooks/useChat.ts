import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  ChatConversation,
  ChatConversationSummary,
  ChatEvent,
  ChatSendInput,
  ChatStartResult,
  ProviderId
} from '@shared/ai'
import type { Settings } from '@shared/settings'
import type { ToastTone } from '../components/ToastHost'

interface SendOptions {
  providerId?: ProviderId
  model?: string
}

interface ActiveRequest {
  requestId: string
  conversationId: string
}

export interface ChatController {
  conversations: ChatConversationSummary[]
  active: ChatConversation | null
  activeId: string | null
  busy: boolean
  loading: boolean
  refreshList: () => Promise<void>
  select: (id: string) => Promise<void>
  newChat: () => void
  send: (content: string, options?: SendOptions) => Promise<ChatStartResult>
  retry: (options?: SendOptions) => Promise<ChatStartResult>
  cancel: () => Promise<void>
  remove: (id: string) => Promise<void>
}

export function useChat(
  enabled: boolean,
  settings: Settings | null,
  notify: (tone: ToastTone, message: string) => void
): ChatController {
  const [conversations, setConversations] = useState<ChatConversationSummary[]>([])
  const [active, setActive] = useState<ChatConversation | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [request, setRequest] = useState<ActiveRequest | null>(null)
  const [loading, setLoading] = useState(false)

  const activeIdRef = useRef<string | null>(null)
  const requestRef = useRef<ActiveRequest | null>(null)
  const settingsRef = useRef<Settings | null>(settings)
  const notifyRef = useRef(notify)

  useEffect(() => {
    settingsRef.current = settings
  }, [settings])

  useEffect(() => {
    notifyRef.current = notify
  }, [notify])

  const refreshList = useCallback(async (): Promise<void> => {
    if (!window.onyk) return
    try {
      const list = await window.onyk.chat.list()
      setConversations(list)
    } catch {
      // The history list will refresh on the next successful operation.
    }
  }, [])

  const select = useCallback(async (id: string): Promise<void> => {
    if (!window.onyk) return
    setLoading(true)
    try {
      const conversation = await window.onyk.chat.get(id)
      if (!conversation) {
        setActive(null)
        setActiveId(null)
        activeIdRef.current = null
        await refreshList()
        return
      }
      setActive(conversation)
      setActiveId(conversation.id)
      activeIdRef.current = conversation.id
    } catch (error) {
      notifyRef.current('error', toMessage(error))
    } finally {
      setLoading(false)
    }
  }, [refreshList])

  const handleEvent = useCallback((event: ChatEvent): void => {
    if (event.type === 'delta') {
      const current = requestRef.current
      if (current && current.requestId !== event.requestId) return
      setActive((previous) => {
        if (!previous || previous.id !== event.conversationId) return previous
        let changed = false
        const messages = previous.messages.map((message) => {
          if (message.id !== event.messageId) return message
          changed = true
          return { ...message, content: message.content + event.delta }
        })
        return changed ? { ...previous, messages, updatedAt: Date.now() } : previous
      })
      return
    }

    const current = requestRef.current
    if (current && event.requestId !== current.requestId) return

    setActive((previous) =>
      previous && previous.id === event.conversation.id ? event.conversation : previous
    )
    setRequest(null)
    requestRef.current = null

    if (event.type === 'error') {
      notifyRef.current('error', event.error)
    } else if (event.type === 'cancelled') {
      notifyRef.current('info', 'Response stopped.')
    }

    void refreshList()
  }, [refreshList])

  useEffect(() => {
    if (!enabled || !window.onyk) return
    let cancelled = false
    const unsubscribe = window.onyk.chat.onEvent(handleEvent)

    void (async () => {
      try {
        const list = await window.onyk.chat.list()
        if (cancelled) return
        setConversations(list)
        if (!activeIdRef.current && list.length > 0) {
          await select(list[0].id)
        }
      } catch {
        // The history panel stays empty until a later refresh.
      }
    })()

    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [enabled, handleEvent, select])

  const newChat = useCallback((): void => {
    const current = requestRef.current
    if (current && window.onyk) {
      void window.onyk.chat.cancel(current.requestId).catch(() => undefined)
    }
    setRequest(null)
    requestRef.current = null
    setActive(null)
    setActiveId(null)
    activeIdRef.current = null
  }, [])

  const send = useCallback(
    async (content: string, options?: SendOptions): Promise<ChatStartResult> => {
      if (!window.onyk) throw new Error('The secure ONYK bridge is unavailable.')
      if (requestRef.current) {
        const error = new Error('A response is still streaming. Stop it before sending again.')
        notifyRef.current('warning', error.message)
        throw error
      }

      const text = content.trim()
      if (text.length === 0) throw new Error('Message is empty.')

      const input: ChatSendInput = { content: text }
      if (activeIdRef.current) input.conversationId = activeIdRef.current
      if (options?.providerId) input.providerId = options.providerId
      if (options?.model?.trim()) input.model = options.model.trim()

      try {
        const result = await window.onyk.chat.send(input)
        setActive(result.conversation)
        setActiveId(result.conversation.id)
        activeIdRef.current = result.conversation.id

        const nextRequest: ActiveRequest = {
          requestId: result.requestId,
          conversationId: result.conversation.id
        }
        setRequest(nextRequest)
        requestRef.current = nextRequest
        void refreshList()
        return result
      } catch (error) {
        notifyRef.current('error', toMessage(error))
        throw error
      }
    },
    [refreshList]
  )

  const retry = useCallback(
    async (options?: SendOptions): Promise<ChatStartResult> => {
      if (!window.onyk) throw new Error('The secure ONYK bridge is unavailable.')
      const conversationId = activeIdRef.current
      if (!conversationId) throw new Error('Open a conversation before retrying.')
      if (requestRef.current) {
        const error = new Error('A response is still streaming. Stop it before retrying.')
        notifyRef.current('warning', error.message)
        throw error
      }

      try {
        const result = await window.onyk.chat.retry({
          conversationId,
          ...(options?.providerId ? { providerId: options.providerId } : {}),
          ...(options?.model?.trim() ? { model: options.model.trim() } : {})
        })
        setActive(result.conversation)
        setActiveId(result.conversation.id)
        activeIdRef.current = result.conversation.id
        const nextRequest: ActiveRequest = {
          requestId: result.requestId,
          conversationId: result.conversation.id
        }
        setRequest(nextRequest)
        requestRef.current = nextRequest
        void refreshList()
        return result
      } catch (error) {
        notifyRef.current('error', toMessage(error))
        throw error
      }
    },
    [refreshList]
  )

  const cancel = useCallback(async (): Promise<void> => {
    const current = requestRef.current
    if (!current || !window.onyk) return
    try {
      await window.onyk.chat.cancel(current.requestId)
    } catch {
      // The request may already have completed.
    }
  }, [])

  const remove = useCallback(
    async (id: string): Promise<void> => {
      if (!window.onyk) return
      try {
        await window.onyk.chat.delete(id)
        if (requestRef.current?.conversationId === id) {
          requestRef.current = null
          setRequest(null)
        }
        if (activeIdRef.current === id) {
          setActive(null)
          setActiveId(null)
          activeIdRef.current = null
        }
        await refreshList()
      } catch (error) {
        notifyRef.current('error', toMessage(error))
      }
    },
    [refreshList]
  )

  return {
    conversations,
    active,
    activeId,
    busy: request !== null,
    loading,
    refreshList,
    select,
    newChat,
    send,
    retry,
    cancel,
    remove
  }
}

function toMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message.replace(/^Error invoking remote method '[^']+':\s*/i, '')
  }
  return 'The operation could not be completed.'
}
