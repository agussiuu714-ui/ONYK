import { useEffect, useMemo, useRef, useState } from 'react'
import type { AiProviderInfo, ChatMessage, ProviderId } from '@shared/ai'
import { PROVIDER_IDS } from '@shared/ai'
import type { Settings, SettingsPatch } from '@shared/settings'
import type { ChatController } from '../hooks/useChat'
import type { VoiceController } from '../hooks/useVoice'
import { formatClock, formatRelativeTime } from '../lib/format'
import {
  modelPatch,
  providerEndpoint,
  providerLabel,
  providerModel,
  providerStatusLabel,
  providerStatusTone
} from '../lib/providers'
import { Icon } from './Icon'

interface ChatViewProps {
  settings: Settings
  providers: AiProviderInfo[]
  chat: ChatController
  voice: VoiceController
  onUpdate: (patch: SettingsPatch) => Promise<void>
  onOpenProviders: () => void
}

const SUGGESTIONS = [
  'Ringkas status sistem ini dan jelaskan apa yang sedang berjalan.',
  'Buat rencana fokus yang realistis untuk hari ini.',
  'Jelaskan arsitektur keamanan ONYK secara singkat.'
]

const MAX_COMPOSER_HEIGHT = 148

export function ChatView({
  settings,
  providers,
  chat,
  voice,
  onUpdate,
  onOpenProviders
}: ChatViewProps) {
  const providerId = settings.ai.activeProviderId
  const provider = providers.find((item) => item.id === providerId)
  const model = providerModel(settings, providerId)

  const [input, setInput] = useState('')
  const [modelDraft, setModelDraft] = useState(model)
  const [armedDelete, setArmedDelete] = useState<string | null>(null)
  const [atBottom, setAtBottom] = useState(true)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const stickToBottom = useRef(true)

  useEffect(() => {
    setModelDraft(model)
  }, [model, providerId])

  useEffect(() => {
    if (!armedDelete) return
    const timer = window.setTimeout(() => setArmedDelete(null), 3500)
    return () => window.clearTimeout(timer)
  }, [armedDelete])

  useEffect(() => {
    if (!copiedId) return
    const timer = window.setTimeout(() => setCopiedId(null), 1800)
    return () => window.clearTimeout(timer)
  }, [copiedId])

  const lastMessage = chat.active?.messages[chat.active.messages.length - 1]
  const lastContent = lastMessage?.content ?? ''

  useEffect(() => {
    const element = scrollRef.current
    if (!element || !stickToBottom.current) return
    element.scrollTop = element.scrollHeight
  }, [chat.active?.id, chat.active?.messages.length, lastContent, chat.busy])

  useEffect(() => {
    stickToBottom.current = true
    setAtBottom(true)
    const element = scrollRef.current
    if (element) element.scrollTop = element.scrollHeight
  }, [chat.active?.id])

  useEffect(() => {
    const element = textareaRef.current
    if (!element) return
    element.style.height = 'auto'
    element.style.height = `${Math.min(element.scrollHeight, MAX_COMPOSER_HEIGHT)}px`
  }, [input])

  const spokenRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    for (const message of chat.active?.messages ?? []) {
      if (message.status === 'complete') spokenRef.current.add(message.id)
    }
  }, [chat.active?.id])

  useEffect(() => {
    const message = chat.active?.messages[chat.active.messages.length - 1]
    if (!message || message.role !== 'assistant' || message.status !== 'complete') return
    if (spokenRef.current.has(message.id)) return
    spokenRef.current.add(message.id)
    if (!settings.voice.autoSpeak) return
    if (message.content.trim().length === 0) return
    voice.speak(message.content)
  }, [chat.active?.messages, settings.voice.autoSpeak, voice])

  useEffect(() => {
    if (!voice.dictation) return
    const text = voice.dictation.text.trim()
    voice.clearDictation()
    if (text.length === 0) return
    setInput((current) => (current.trim().length > 0 ? `${current.trim()} ${text}` : text))
    stickToBottom.current = true
    window.requestAnimationFrame(() => textareaRef.current?.focus())
  }, [voice.dictation, voice.clearDictation])

  const holdMic = (): void => {
    void voice.startPushToTalk()
  }

  const releaseMic = (): void => {
    voice.stopPushToTalk()
  }

  const models = useMemo(() => {
    const values = [modelDraft, ...(provider?.models ?? [])].filter(
      (value): value is string => typeof value === 'string' && value.trim().length > 0
    )
    return [...new Set(values)]
  }, [modelDraft, provider?.models])

  const commitModel = async (): Promise<void> => {
    const value = modelDraft.trim()
    if (value.length === 0) {
      setModelDraft(model)
      return
    }
    if (value === model) return
    try {
      await onUpdate(modelPatch(providerId, value))
    } catch {
      setModelDraft(model)
    }
  }

  const changeProvider = (next: ProviderId): void => {
    if (next === providerId) return
    setModelDraft(providerModel(settings, next))
    void onUpdate({ ai: { activeProviderId: next } }).catch(() => undefined)
  }

  const handleSend = async (): Promise<void> => {
    const text = input.trim()
    if (text.length === 0 || chat.busy || chat.starting) return

    const chosenModel = modelDraft.trim() || model
    setInput('')
    stickToBottom.current = true

    try {
      await chat.send(text, { providerId, model: chosenModel })
      if (chosenModel !== model) {
        void onUpdate(modelPatch(providerId, chosenModel)).catch(() => undefined)
      }
    } catch {
      setInput((current) => (current.length > 0 ? current : text))
    }
  }

  const handleRetry = async (): Promise<void> => {
    if (chat.busy || chat.starting) return
    stickToBottom.current = true
    try {
      await chat.retry({ providerId, model: modelDraft.trim() || model })
    } catch {
      // The hook already surfaced the reason.
    }
  }

  const fillSuggestion = (suggestion: string): void => {
    setInput(suggestion)
    textareaRef.current?.focus()
  }

  const deleteConversation = async (id: string): Promise<void> => {
    if (armedDelete !== id) {
      setArmedDelete(id)
      return
    }
    setArmedDelete(null)
    await chat.remove(id)
  }

  const copyMessage = async (message: ChatMessage): Promise<void> => {
    if (!navigator.clipboard?.writeText) return
    try {
      await navigator.clipboard.writeText(message.content)
      setCopiedId(message.id)
    } catch {
      // Clipboard access can be denied; the reply stays selectable in the UI.
    }
  }

  const jumpToBottom = (): void => {
    stickToBottom.current = true
    setAtBottom(true)
    const element = scrollRef.current
    if (element) element.scrollTop = element.scrollHeight
  }

  const needsConfiguration =
    provider?.status === 'needs-key' || provider?.status === 'offline' || !provider

  return (
    <section className="chat" aria-label="Neural chat">
      <aside className="chat__history">
        <header className="chat__history-head">
          <span className="panel-label">NEURAL HISTORY</span>
          <button
            type="button"
            className="icon-button"
            onClick={chat.newChat}
            aria-label="Start a new conversation"
            title="New conversation"
            disabled={chat.starting}
          >
            <Icon name="plus" size={14} />
          </button>
        </header>

        <div className="chat__history-list" role="list">
          {chat.conversations.length === 0 ? (
            <p className="chat__history-empty">
              No conversations yet. Your first link appears here and survives restarts.
            </p>
          ) : (
            chat.conversations.map((conversation, index) => {
              const active = conversation.id === chat.activeId
              const streaming = chat.streamingIds.includes(conversation.id)
              return (
                <div
                  key={conversation.id}
                  role="listitem"
                  className={`chat-history-item${active ? ' is-active' : ''}`}
                >
                  <button
                    type="button"
                    className="chat-history-item__main"
                    onClick={() => void chat.select(conversation.id)}
                  >
                    <span className="chat-history-item__code">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="chat-history-item__text">
                      <span className="chat-history-item__title">{conversation.title}</span>
                      <span className="chat-history-item__meta">
                        {streaming ? (
                          <span className="chat-history-item__live">STREAMING</span>
                        ) : (
                          <>
                            {formatRelativeTime(conversation.updatedAt)} · {conversation.messageCount}{' '}
                            MSG
                          </>
                        )}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className={`chat-history-item__delete${armedDelete === conversation.id ? ' is-armed' : ''}`}
                    onClick={() => void deleteConversation(conversation.id)}
                    aria-label={
                      armedDelete === conversation.id
                        ? `Confirm deletion of ${conversation.title}`
                        : `Delete ${conversation.title}`
                    }
                    title={armedDelete === conversation.id ? 'Click again to delete' : 'Delete'}
                  >
                    <Icon name="trash" size={12} />
                  </button>
                </div>
              )
            })
          )}
        </div>

        <footer className="chat__history-foot">
          <Icon name="lock" size={11} />
          <span>HISTORY STORED LOCALLY</span>
        </footer>
      </aside>

      <div className="chat__main">
        <header className="chat__header">
          <div className="chat__header-main">
            <span className="eyebrow">NEURAL CHAT // PHASE 03</span>
            <h2 className="chat__title">{chat.active?.title ?? 'New neural link'}</h2>
            <div className="chat__meta">
              <span
                className={`status-dot status-dot--${providerStatusTone(provider?.status ?? 'unknown')}`}
              />
              <span>
                {provider
                  ? `${providerLabel(settings, provider.id)} · ${providerStatusLabel(provider)}`
                  : 'No provider configured'}
              </span>
              <span className="chat__meta-sep">/</span>
              <span>{model || 'MODEL UNSET'}</span>
              {chat.busy || chat.starting ? (
                <>
                  <span className="chat__meta-sep">/</span>
                  <span className="chat__streaming">
                    <span className="chat__stream-dot" />{' '}
                    {chat.stopping ? 'STOPPING' : chat.starting ? 'OPENING LINK' : 'STREAMING'}
                  </span>
                </>
              ) : null}
            </div>
          </div>

          <div className="chat__header-controls">
            <label className="chat-control">
              <span>PROVIDER</span>
              <select
                value={providerId}
                onChange={(event) => changeProvider(event.target.value as ProviderId)}
                disabled={chat.busy || chat.starting}
              >
                {PROVIDER_IDS.map((id) => (
                  <option key={id} value={id}>
                    {providerLabel(settings, id)}
                  </option>
                ))}
              </select>
            </label>

            <label className="chat-control chat-control--model">
              <span>MODEL</span>
              <input
                type="text"
                value={modelDraft}
                list="onyk-model-options"
                spellCheck={false}
                autoComplete="off"
                disabled={chat.busy || chat.starting}
                onChange={(event) => setModelDraft(event.target.value)}
                onBlur={() => void commitModel()}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    void commitModel()
                  }
                }}
              />
              <datalist id="onyk-model-options">
                {models.map((value) => (
                  <option key={value} value={value} />
                ))}
              </datalist>
            </label>

            <button
              type="button"
              className="button button--ghost chat__providers-button"
              onClick={onOpenProviders}
            >
              <Icon name="providers" size={13} />
              Providers
            </button>
          </div>
        </header>

        <div
          className="chat__messages"
          ref={scrollRef}
          onScroll={() => {
            const element = scrollRef.current
            if (!element) return
            const nearBottom = element.scrollHeight - element.scrollTop - element.clientHeight < 90
            stickToBottom.current = nearBottom
            setAtBottom(nearBottom)
          }}
        >
          {chat.active && chat.active.messages.length > 0 ? (
            chat.active.messages.map((message) => (
              <MessageBubble
                key={message.id}
                message={message}
                onRetry={() => void handleRetry()}
                onCopy={() => void copyMessage(message)}
                copied={copiedId === message.id}
                canRetry={!chat.busy && !chat.starting}
              />
            ))
          ) : (
            <div className="chat__empty">
              <div className="chat__empty-core" aria-hidden="true">
                <span />
                <span />
                <span />
              </div>
              <h3>Neural link ready.</h3>
              <p>
                {providerId === 'ollama'
                  ? `ONYK will answer through ${providerEndpoint(settings, providerId)}. Start with a question or pick a probe below.`
                  : `ONYK will answer through ${providerLabel(settings, providerId)}. Provider context switches without losing this conversation.`}
              </p>

              <div className="chat__suggestions">
                {SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    className="chat__suggestion"
                    onClick={() => fillSuggestion(suggestion)}
                  >
                    <Icon name="spark" size={12} />
                    <span>{suggestion}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {needsConfiguration ? (
            <div className="chat__notice">
              <Icon name="alert" size={14} />
              <span>
                {provider?.status === 'needs-key'
                  ? `${providerLabel(settings, providerId)} needs an API key before it can answer.`
                  : `${providerLabel(settings, providerId)} is not reachable yet. Verify the endpoint and model.`}
              </span>
              <button type="button" className="button button--ghost" onClick={onOpenProviders}>
                Configure
              </button>
            </div>
          ) : null}
        </div>

        {!atBottom ? (
          <button type="button" className="chat__jump" onClick={jumpToBottom}>
            <Icon name="chevron" size={13} />
            Latest
          </button>
        ) : null}

        <form
          className="chat__composer"
          onSubmit={(event) => {
            event.preventDefault()
            void handleSend()
          }}
        >
          <div className="chat__composer-field">
            <textarea
              ref={textareaRef}
              value={input}
              rows={1}
              placeholder={
                chat.busy
                  ? 'ONYK is responding — press Stop to interrupt'
                  : 'Message ONYK… Enter to send, Shift+Enter for a new line'
              }
              aria-label="Chat message"
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  void handleSend()
                }
              }}
            />
            <div className="chat__composer-actions">
              <span className="chat__hint">
                <Icon name="shield" size={11} /> KEYS STAY IN THE MAIN PROCESS
              </span>

              <div className="chat__voice-controls">
                {voice.speaking ? (
                  <button
                    type="button"
                    className="chat__voice-btn chat__voice-btn--stop"
                    onClick={voice.stopSpeaking}
                    aria-label="Stop spoken reply"
                    title="Stop spoken reply"
                  >
                    <Icon name="stop" size={13} />
                  </button>
                ) : null}
                <button
                  type="button"
                  className={`chat__voice-btn${voice.state === 'listening' ? ' is-live' : ''}${
                    voice.armed ? ' is-armed' : ''
                  }`}
                  onPointerDown={(event) => {
                    event.preventDefault()
                    holdMic()
                  }}
                  onPointerUp={releaseMic}
                  onPointerLeave={releaseMic}
                  onPointerCancel={releaseMic}
                  aria-label="Hold to talk"
                  title="Hold to talk (local Whisper)"
                >
                  <Icon name="voice" size={14} />
                </button>
              </div>

              {chat.busy ? (
                <button
                  type="button"
                  className="button button--danger"
                  onClick={() => void chat.cancel()}
                  disabled={chat.stopping}
                >
                  <Icon name="stop" size={12} />
                  {chat.stopping ? 'Stopping…' : 'Stop'}
                </button>
              ) : (
                <button
                  type="submit"
                  className="button button--primary"
                  disabled={input.trim().length === 0 || chat.starting || needsConfiguration}
                  title={needsConfiguration ? 'Configure a working provider first' : undefined}
                >
                  <Icon name="send" size={13} />
                  {chat.starting ? 'Opening…' : 'Send'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </section>
  )
}

interface MessageBubbleProps {
  message: ChatMessage
  canRetry: boolean
  copied: boolean
  onRetry: () => void
  onCopy: () => void
}

function MessageBubble({ message, canRetry, copied, onRetry, onCopy }: MessageBubbleProps) {
  const isUser = message.role === 'user'
  const empty = message.content.trim().length === 0
  const time = formatClock(new Date(message.createdAt))

  return (
    <article className={`chat-message chat-message--${message.role}`}>
      <header className="chat-message__head">
        <span className="chat-message__author">{isUser ? 'OPERATOR' : 'ONYK'}</span>
        {!isUser && message.model ? (
          <span className="chat-message__model">{message.model}</span>
        ) : null}
        <span className="chat-message__time">{time}</span>
        {message.status === 'streaming' ? (
          <span className="chat-message__state">STREAMING</span>
        ) : null}
        {message.status === 'cancelled' ? (
          <span className="chat-message__state">STOPPED</span>
        ) : null}
      </header>

      <div className="chat-message__body">
        {empty && message.status === 'streaming' ? (
          <span className="typing" aria-label="ONYK is thinking">
            <span />
            <span />
            <span />
          </span>
        ) : empty && message.status === 'cancelled' ? (
          <span className="chat-message__placeholder">Stopped before the reply started.</span>
        ) : empty ? (
          <span className="chat-message__placeholder">No content.</span>
        ) : (
          message.content
        )}
      </div>

      {message.status === 'error' ? (
        <div className="chat-message__error">
          <Icon name="alert" size={12} />
          <span>{message.error ?? 'The provider request failed.'}</span>
          {!isUser && canRetry ? (
            <button type="button" className="chat-message__retry" onClick={onRetry}>
              <Icon name="refresh" size={11} /> Retry
            </button>
          ) : null}
        </div>
      ) : null}

      {!isUser && message.status === 'complete' ? (
        <footer className="chat-message__foot">
          <span>{message.model ?? 'provider default'}</span>
          <button type="button" className="chat-message__copy" onClick={onCopy}>
            <Icon name="copy" size={10} /> {copied ? 'Copied' : 'Copy'}
          </button>
        </footer>
      ) : null}

      {!isUser && message.status === 'cancelled' && canRetry ? (
        <footer className="chat-message__foot chat-message__foot--regen">
          <button type="button" className="chat-message__retry" onClick={onRetry}>
            <Icon name="refresh" size={11} /> Regenerate
          </button>
        </footer>
      ) : null}
    </article>
  )
}
