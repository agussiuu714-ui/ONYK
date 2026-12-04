import { useEffect, useState } from 'react'
import type { AiProviderInfo, ProviderId } from '@shared/ai'
import type { Settings, SettingsPatch } from '@shared/settings'
import {
  endpointPatch,
  modelPatch,
  providerLabel,
  providerStatusLabel,
  providerStatusTone
} from '../lib/providers'
import { Icon } from './Icon'

interface ProvidersViewProps {
  settings: Settings
  providers: AiProviderInfo[]
  scanning: boolean
  onRefresh: () => Promise<void>
  onTest: (id: ProviderId) => Promise<void>
  onSetKey: (id: ProviderId, key: string) => Promise<void>
  onClearKey: (id: ProviderId) => Promise<void>
  onUpdate: (patch: SettingsPatch) => Promise<void>
  onOpenChat: () => void
  onOpenSettings: () => void
}

export function ProvidersView({
  settings,
  providers,
  scanning,
  onRefresh,
  onTest,
  onSetKey,
  onClearKey,
  onUpdate,
  onOpenChat,
  onOpenSettings
}: ProvidersViewProps) {
  const [testing, setTesting] = useState<ProviderId | null>(null)
  const active = providers.find((provider) => provider.active)
  const ready = providers.filter((provider) => provider.status === 'ready').length

  const test = async (id: ProviderId): Promise<void> => {
    setTesting(id)
    try {
      await onTest(id)
    } finally {
      setTesting(null)
    }
  }

  return (
    <section className="providers" aria-label="AI providers">
      <header className="providers__hero">
        <div>
          <span className="eyebrow">PROVIDER MATRIX // PHASE 04</span>
          <h2 className="providers__title">
            Hybrid intelligence. <span>One persistent context.</span>
          </h2>
          <p className="providers__subtitle">
            Local Ollama, DeepSeek and any OpenAI-compatible endpoint share one conversation
            history. Switch providers at any time without losing context.
          </p>
        </div>

        <div className="providers__hero-actions">
          <span className="hud-chip">
            <span className={`status-dot status-dot--${ready > 0 ? 'ok' : 'warn'}`} />
            {ready} READY / {providers.length} TOTAL
          </span>
          <button
            type="button"
            className={`button button--ghost${scanning ? ' is-busy' : ''}`}
            onClick={() => void onRefresh()}
            disabled={scanning}
          >
            <Icon name="refresh" size={13} />
            {scanning ? 'Scanning…' : 'Scan all'}
          </button>
          <button type="button" className="button button--primary" onClick={onOpenChat}>
            <Icon name="chat" size={13} />
            Open chat
          </button>
        </div>
      </header>

      <div className="providers__security">
        <Icon name="shield" size={14} />
        <span>
          API keys are encrypted with the Windows key store inside the main process. They are never
          exposed to the renderer, logs or diagnostics.
        </span>
        <button type="button" className="rail-link providers__security-link" onClick={onOpenSettings}>
          System config <Icon name="chevron" size={11} />
        </button>
      </div>

      <div className="providers__grid">
        {providers.map((provider) => (
          <ProviderCard
            key={provider.id}
            provider={provider}
            settings={settings}
            testing={testing === provider.id}
            onActivate={() =>
              void onUpdate({ ai: { activeProviderId: provider.id } }).catch(() => undefined)
            }
            onTest={() => void test(provider.id)}
            onSetKey={onSetKey}
            onClearKey={onClearKey}
            onUpdate={onUpdate}
          />
        ))}
      </div>

      <footer className="providers__footer">
        <span>
          ACTIVE ROUTE // {active ? providerLabel(settings, active.id).toUpperCase() : 'NONE'}
        </span>
        <span>CONTEXT PRESERVED ACROSS SWITCHES</span>
        <span>AUTO-DETECTION ON SCAN</span>
      </footer>
    </section>
  )
}

interface ProviderCardProps {
  provider: AiProviderInfo
  settings: Settings
  testing: boolean
  onActivate: () => void
  onTest: () => void
  onSetKey: (id: ProviderId, key: string) => Promise<void>
  onClearKey: (id: ProviderId) => Promise<void>
  onUpdate: (patch: SettingsPatch) => Promise<void>
}

function ProviderCard({
  provider,
  settings,
  testing,
  onActivate,
  onTest,
  onSetKey,
  onClearKey,
  onUpdate
}: ProviderCardProps) {
  const [endpointDraft, setEndpointDraft] = useState(provider.baseUrl)
  const [modelDraft, setModelDraft] = useState(provider.model)
  const [nameDraft, setNameDraft] = useState(settings.ai.compatibleName)
  const [keyDraft, setKeyDraft] = useState('')
  const [saving, setSaving] = useState<'endpoint' | 'model' | 'name' | 'key' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [clearArmed, setClearArmed] = useState(false)

  useEffect(() => {
    setEndpointDraft(provider.baseUrl)
  }, [provider.baseUrl])

  useEffect(() => {
    setModelDraft(provider.model)
  }, [provider.model])

  useEffect(() => {
    setNameDraft(settings.ai.compatibleName)
  }, [settings.ai.compatibleName])

  useEffect(() => {
    if (!clearArmed) return
    const timer = window.setTimeout(() => setClearArmed(false), 3500)
    return () => window.clearTimeout(timer)
  }, [clearArmed])

  const saveEndpoint = async (): Promise<void> => {
    const value = endpointDraft.trim()
    try {
      const url = new URL(value)
      if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error()
    } catch {
      setError('Enter a valid http:// or https:// endpoint')
      return
    }
    if (value === provider.baseUrl) return

    setSaving('endpoint')
    setError(null)
    try {
      await onUpdate(endpointPatch(provider.id, value))
    } catch {
      setError('ONYK could not save that endpoint')
    } finally {
      setSaving(null)
    }
  }

  const saveModel = async (): Promise<void> => {
    const value = modelDraft.trim()
    if (value.length === 0) {
      setError('Model name cannot be empty')
      return
    }
    if (value === provider.model) return

    setSaving('model')
    setError(null)
    try {
      await onUpdate(modelPatch(provider.id, value))
    } catch {
      setError('ONYK could not save that model')
    } finally {
      setSaving(null)
    }
  }

  const saveName = async (): Promise<void> => {
    const value = nameDraft.trim()
    if (value.length === 0 || value === settings.ai.compatibleName) return
    setSaving('name')
    setError(null)
    try {
      await onUpdate({ ai: { compatibleName: value } })
    } catch {
      setError('ONYK could not save that display name')
    } finally {
      setSaving(null)
    }
  }

  const saveKey = async (): Promise<void> => {
    const value = keyDraft.trim()
    if (value.length === 0) {
      setError('Enter an API key first')
      return
    }

    setSaving('key')
    setError(null)
    try {
      await onSetKey(provider.id, value)
      setKeyDraft('')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'ONYK could not store that key')
    } finally {
      setSaving(null)
    }
  }

  const clearKey = async (): Promise<void> => {
    if (!clearArmed) {
      setClearArmed(true)
      return
    }
    setClearArmed(false)
    try {
      await onClearKey(provider.id)
    } catch {
      setError('ONYK could not remove that key')
    }
  }

  const models = [...new Set([modelDraft, ...provider.models].filter((value) => value.length > 0))]

  return (
    <article className={`provider-card${provider.active ? ' is-active' : ''}`}>
      <header className="provider-card__head">
        <div className="provider-card__identity">
          <span className={`status-dot status-dot--${providerStatusTone(provider.status)}`} />
          <div>
            <h3>{providerLabel(settings, provider.id)}</h3>
            <span className="provider-card__kind">
              {provider.kind === 'local' ? 'LOCAL RUNTIME' : 'CLOUD ENDPOINT'} · LLM.
              {provider.id === 'ollama' ? '01' : provider.id === 'deepseek' ? '02' : '03'}
            </span>
          </div>
        </div>

        <div className="provider-card__badges">
          {provider.active ? <span className="provider-badge provider-badge--active">ACTIVE</span> : null}
          <span className="provider-badge">{providerStatusLabel(provider)}</span>
        </div>
      </header>

      <div className="provider-card__status">
        <span className="provider-card__endpoint" title={provider.baseUrl}>
          {provider.baseUrl}
        </span>
        <div className="provider-card__status-actions">
          <button
            type="button"
            className={`button button--ghost${testing ? ' is-busy' : ''}`}
            onClick={onTest}
            disabled={testing}
          >
            <Icon name="pulse" size={12} />
            {testing ? 'Testing…' : 'Test link'}
          </button>
          {!provider.active ? (
            <button type="button" className="button button--ghost" onClick={onActivate}>
              <Icon name="check" size={12} />
              Use for chat
            </button>
          ) : null}
        </div>
      </div>

      {provider.error ? (
        <div className="provider-card__error">
          <Icon name="alert" size={12} />
          <span>{provider.error}</span>
        </div>
      ) : null}

      <div className="provider-card__fields">
        {provider.id === 'compatible' ? (
          <label className="provider-field">
            <span>DISPLAY NAME</span>
            <div className="provider-field__row">
              <input
                className="text-input"
                type="text"
                value={nameDraft}
                maxLength={60}
                onChange={(event) => setNameDraft(event.target.value)}
                onBlur={() => void saveName()}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    void saveName()
                  }
                }}
              />
            </div>
          </label>
        ) : null}

        <label className="provider-field">
          <span>ENDPOINT</span>
          <div className="provider-field__row">
            <input
              className="text-input"
              type="url"
              value={endpointDraft}
              spellCheck={false}
              autoComplete="off"
              onChange={(event) => setEndpointDraft(event.target.value)}
            />
            <button
              type="button"
              className="button button--primary"
              disabled={saving === 'endpoint' || endpointDraft.trim() === provider.baseUrl}
              onClick={() => void saveEndpoint()}
            >
              {saving === 'endpoint' ? 'Saving…' : 'Save'}
            </button>
          </div>
        </label>

        <label className="provider-field">
          <span>MODEL</span>
          <div className="provider-field__row">
            <input
              className="text-input"
              type="text"
              value={modelDraft}
              list={`provider-models-${provider.id}`}
              spellCheck={false}
              autoComplete="off"
              onChange={(event) => setModelDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  void saveModel()
                }
              }}
            />
            <datalist id={`provider-models-${provider.id}`}>
              {models.map((model) => (
                <option key={model} value={model} />
              ))}
            </datalist>
            <button
              type="button"
              className="button button--primary"
              disabled={saving === 'model' || modelDraft.trim() === provider.model}
              onClick={() => void saveModel()}
            >
              {saving === 'model' ? 'Saving…' : 'Save'}
            </button>
          </div>
        </label>

        {provider.id === 'ollama' ? (
          <p className="provider-card__note">
            No key required. ONYK only contacts this endpoint for local inference and model
            discovery.
          </p>
        ) : (
          <div className="provider-field">
            <span>
              API KEY {provider.id === 'compatible' ? '· OPTIONAL FOR LOCAL ENDPOINTS' : '· REQUIRED'}
            </span>
            <div className="provider-field__row">
              <input
                className="text-input"
                type="password"
                value={keyDraft}
                placeholder={provider.keyConfigured ? 'Stored — enter a new key to replace' : 'Paste provider API key'}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => setKeyDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    void saveKey()
                  }
                }}
              />
              <button
                type="button"
                className="button button--primary"
                disabled={saving === 'key' || keyDraft.trim().length === 0}
                onClick={() => void saveKey()}
              >
                <Icon name="key" size={12} />
                {saving === 'key' ? 'Saving…' : 'Save key'}
              </button>
              {provider.keyConfigured ? (
                <button
                  type="button"
                  className={`button ${clearArmed ? 'button--danger' : 'button--ghost'}`}
                  onClick={() => void clearKey()}
                >
                  {clearArmed ? 'Confirm remove' : 'Remove'}
                </button>
              ) : null}
            </div>
            <span className="provider-field__hint">
              {provider.keyConfigured
                ? 'Encrypted key stored. ONYK never sends it to the renderer.'
                : provider.id === 'compatible'
                  ? 'Leave empty when the endpoint does not require authentication.'
                  : 'DeepSeek requires an API key before chat can start.'}
            </span>
          </div>
        )}

        {error ? <span className="form-error">{error}</span> : null}
      </div>

      <footer className="provider-card__foot">
        <span>{provider.models.length} DETECTED MODELS</span>
        <span className="provider-card__models">
          {models.slice(0, 3).map((model) => (
            <span key={model} className="provider-model-chip">
              {model}
            </span>
          ))}
          {models.length > 3 ? <span className="provider-model-chip">+{models.length - 3}</span> : null}
        </span>
      </footer>
    </article>
  )
}
