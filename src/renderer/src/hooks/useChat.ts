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
  starting: boolean
  stopping: boolean
  streamingIds: string[]
  loading: boolean
  refreshList: () => Promise<void>
  select: (id: string) => Promise<void>
  newChat: () => void
  send: (content: string, options?: SendOptions) => Promise<ChatStartResult>
  retry: (options?: SendOptions) => Promise<ChatStartResult>
  cancel: () => Promise<void>
  remove: (id: string) => Promise<void>
}

/** How long to wait for a cancelled request's terminal event before unblocking. */
const CANCEL_FALLBACK_MS = 6000

export function useChat(
  enabled: boolean,
  settings: Settings | null,
  notify: (tone: ToastTone, message: string) => void
): ChatController {
  const [conversations, setConversations] = useState<ChatConversationSummary[]>([])
  const [active, setActive] = useState<ChatConversation | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [requests, setRequests] = useState<ActiveRequest[]>([])
  const [starting, setStarting] = useState(false)
  const [stoppingId, setStoppingId] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const activeIdRef = useRef<string | null>(null)
  const requestsRef = useRef<ActiveRequest[]>([])
  const settingsRef = useRef<Settings | null>(settings)
  const notifyRef = useRef(notify)
  const cancelTimers = useRef(new Map<string, number>())

  useEffect(() => {
    settingsRef.current = settings
  }, [settings])

  useEffect(() => {
    notifyRef.current = notify
  }, [notify])

  const commitRequests = useCallback((next: ActiveRequest[]): void => {
    requestsRef.current = next
    setRequests(next)
  }, [])

  const clearCancelTimer = useCallback((requestId: string): void => {
    const timer = cancelTimers.current.get(requestId)
    if (timer !== undefined) {
      window.clearTimeout(timer)
      cancelTimers.current.delete(requestId)
    }
  }, [])

  useEffect(() => {
    return () => {
      for (const timer of cancelTimers.current.values()) window.clearTimeout(timer)
      cancelTimers.current.clear()
    }
  }, [])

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
      // Only apply deltas from a request we started. This keeps late packets
      // from a cancelled or replaced request from corrupting another stream.
      if (!requestsRef.current.some((item) => item.requestId === event.requestId)) return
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

    const index = requestsRef.current.findIndex((item) => item.requestId === event.requestId)
    if (index >= 0) {
      const next = requestsRef.current.filter((item) => item.requestId !== event.requestId)
      commitRequests(next)
      setStoppingId((current) => (current === event.requestId ? null : current))
    }
    clearCancelTimer(event.requestId)

    setActive((previous) =>
      previous && previous.id === event.conversation.id ? event.conversation : previous
    )

    if (event.type === 'error') {
      notifyRef.current('error', event.error)
    } else if (event.type === 'cancelled') {
      notifyRef.current('info', 'Response stopped.')
    }

    void refreshList()
  }, [clearCancelTimer, commitRequests, refreshList])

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

  const cancelRequest = useCallback(
    (request: ActiveRequest, options?: { silent?: boolean }): void => {
      if (!window.onyk) return
      setStoppingId(request.requestId)
      clearCancelTimer(request.requestId)
      const timer = window.setTimeout(() => {
        cancelTimers.current.delete(request.requestId)
        if (!requestsRef.current.some((item) => item.requestId === request.requestId)) return
        commitRequests(requestsRef.current.filter((item) => item.requestId !== request.requestId))
        setStoppingId(null)
        void refreshList()
        if (!options?.silent) {
          notifyRef.current('warning', 'The provider did not confirm the stop. The link was reset.')
        }
      }, CANCEL_FALLBACK_MS)
      cancelTimers.current.set(request.requestId, timer)

      void window.onyk.chat
        .cancel(request.requestId)
        .then((accepted) => {
          if (accepted) return
          // The request already finished; release the UI immediately.
          clearCancelTimer(request.requestId)
          commitRequests(requestsRef.current.filter((item) => item.requestId !== request.requestId))
          setStoppingId(null)
          void refreshList()
        })
        .catch(() => {
          clearCancelTimer(request.requestId)
          commitRequests(requestsRef.current.filter((item) => item.requestId !== request.requestId))
          setStoppingId(null)
          void refreshList()
        })
    },
    [clearCancelTimer, commitRequests, refreshList]
  )

  const newChat = useCallback((): void => {
    if (starting) return
    const currentId = activeIdRef.current
    const current = currentId
      ? requestsRef.current.find((item) => item.conversationId === currentId)
      : undefined
    if (current) cancelRequest(current, { silent: true })
    setActive(null)
    setActiveId(null)
    activeIdRef.current = null
  }, [cancelRequest, starting])

  const send = useCallback(
    async (content: string, options?: SendOptions): Promise<ChatStartResult> => {
      if (!window.onyk) throw new Error('The secure ONYK bridge is unavailable.')
      if (starting) {
        const error = new Error('ONYK is still opening the previous request. Try again in a moment.')
        notifyRef.current('warning', error.message)
        throw error
      }

      const conversationId = activeIdRef.current
      if (
        conversationId &&
        requestsRef.current.some((item) => item.conversationId === conversationId)
      ) {
        const error = new Error('A response is still streaming here. Stop it before sending again.')
        notifyRef.current('warning', error.message)
        throw error
      }

      const text = content.trim()
      if (text.length === 0) throw new Error('Message is empty.')

      const input: ChatSendInput = { content: text }
      if (conversationId) input.conversationId = conversationId
      if (options?.providerId) input.providerId = options.providerId
      if (options?.model?.trim()) input.model = options.model.trim()

      setStarting(true)
      try {
        const result = await window.onyk.chat.send(input)
        setActive(result.conversation)
        setActiveId(result.conversation.id)
        activeIdRef.current = result.conversation.id
        const nextRequest: ActiveRequest = {
          requestId: result.requestId,
          conversationId: result.conversation.id
        }
        commitRequests([
          ...requestsRef.current.filter(
            (item) => item.conversationId !== result.conversation.id
          ),
          nextRequest
        ])
        void refreshList()
        return result
      } catch (error) {
        notifyRef.current('error', toMessage(error))
        throw error
      } finally {
        setStarting(false)
      }
    },
    [commitRequests, notifyRef, refreshList, starting]
  )

  const retry = useCallback(
    async (options?: SendOptions): Promise<ChatStartResult> => {
      if (!window.onyk) throw new Error('The secure ONYK bridge is unavailable.')
      const conversationId = activeIdRef.current
      if (!conversationId) throw new Error('Open a conversation before retrying.')
      if (starting) {
        const error = new Error('ONYK is still opening the previous request. Try again in a moment.')
        notifyRef.current('warning', error.message)
        throw error
      }
      if (requestsRef.current.some((item) => item.conversationId === conversationId)) {
        const error = new Error('A response is still streaming here. Stop it before retrying.')
        notifyRef.current('warning', error.message)
        throw error
      }

      setStarting(true)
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
        commitRequests([
          ...requestsRef.current.filter(
            (item) => item.conversationId !== result.conversation.id
          ),
          nextRequest
        ])
        void refreshList()
        return result
      } catch (error) {
        notifyRef.current('error', toMessage(error))
        throw error
      } finally {
        setStarting(false)
      }
    },
    [commitRequests, notifyRef, refreshList, starting]
  )

  const cancel = useCallback(async (): Promise<void> => {
    const currentId = activeIdRef.current
    const current = currentId
      ? requestsRef.current.find((item) => item.conversationId === currentId)
      : undefined
    if (!current) return
    cancelRequest(current)
  }, [cancelRequest])

  const remove = useCallback(
    async (id: string): Promise<void> => {
      if (!window.onyk) return
      const current = requestsRef.current.find((item) => item.conversationId === id)
      if (current) cancelRequest(current, { silent: true })
      try {
        await window.onyk.chat.delete(id)
        commitRequests(requestsRef.current.filter((item) => item.conversationId !== id))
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
    [cancelRequest, commitRequests, refreshList]
  )

  const activeRequest = activeId
    ? requests.find((item) => item.conversationId === activeId)
    : undefined

  return {
    conversations,
    active,
    activeId,
    busy: Boolean(activeRequest) || (activeId === null && starting),
    starting,
    stopping: Boolean(activeRequest && stoppingId === activeRequest.requestId),
    streamingIds: requests.map((item) => item.conversationId),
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
