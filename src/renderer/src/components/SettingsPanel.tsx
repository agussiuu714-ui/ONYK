import { useEffect, useState } from 'react'
import type { AiProviderInfo } from '@shared/ai'
import type { AppInfo, OllamaStatus, WindowStateInfo } from '@shared/types'
import {
  ACCENTS,
  ACCENT_LABELS,
  type Accent,
  type Settings,
  type SettingsPatch
} from '@shared/settings'
import { providerLabel, providerStatusTone } from '../lib/providers'
import { Icon } from './Icon'

interface SettingsPanelProps {
  settings: Settings
  info: AppInfo | null
  windowState: WindowStateInfo | null
  ollama: OllamaStatus | null
  providers: AiProviderInfo[]
  probing: boolean
  onClose: () => void
  onUpdate: (patch: SettingsPatch) => Promise<void>
  onReset: () => Promise<void>
  onRefreshOllama: () => void
  onOpenProviders: () => void
  onAction: (kind: 'logs' | 'data' | 'diagnostics') => void
}

export function SettingsPanel({
  settings,
  info,
  windowState,
  ollama,
  providers,
  probing,
  onClose,
  onUpdate,
  onReset,
  onRefreshOllama,
  onOpenProviders,
  onAction
}: SettingsPanelProps) {
  const [urlDraft, setUrlDraft] = useState(settings.ai.ollamaBaseUrl)
  const [urlError, setUrlError] = useState<string | null>(null)
  const [savingUrl, setSavingUrl] = useState(false)
  const [resetArmed, setResetArmed] = useState(false)
  const [resetting, setResetting] = useState(false)

  useEffect(() => {
    setUrlDraft(settings.ai.ollamaBaseUrl)
    setUrlError(null)
  }, [settings.ai.ollamaBaseUrl])

  useEffect(() => {
    if (!resetArmed) return
    const timer = window.setTimeout(() => setResetArmed(false), 4000)
    return () => window.clearTimeout(timer)
  }, [resetArmed])

  const saveUrl = async (): Promise<void> => {
    const value = urlDraft.trim()
    try {
      const parsed = new URL(value)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('Use an http:// or https:// endpoint')
      }
    } catch {
      setUrlError('Enter a valid http:// or https:// URL')
      return
    }

    setSavingUrl(true)
    setUrlError(null)
    try {
      await onUpdate({ ai: { ollamaBaseUrl: value } })
    } catch {
      setUrlError('ONYK could not save that endpoint')
    } finally {
      setSavingUrl(false)
    }
  }

  const update = (patch: SettingsPatch): void => {
    void onUpdate(patch).catch(() => undefined)
  }

  const reset = async (): Promise<void> => {
    setResetting(true)
    try {
      await onReset()
      setResetArmed(false)
    } finally {
      setResetting(false)
    }
  }

  return (
    <div
      className="overlay"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section className="overlay__panel overlay__panel--settings" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <header className="overlay__header">
          <div>
            <span className="eyebrow">SYSTEM CONFIG</span>
            <h2 id="settings-title">Control surface settings</h2>
          </div>
          <button type="button" className="icon-button icon-button--large" onClick={onClose} aria-label="Close settings">
            <Icon name="close" size={16} />
          </button>
        </header>

        <div className="overlay__body settings-layout">
          <section className="settings-section">
            <div className="settings-section__head">
              <span className="panel-label">APPEARANCE</span>
              <span className="panel-code">UI.01</span>
            </div>

            <div className="setting">
              <div className="setting__text">
                <span className="setting__title">Core accent</span>
                <span className="setting__hint">Changes the AI core, panels and signal colour.</span>
              </div>
              <div className="accent-options" role="radiogroup" aria-label="Core accent">
                {ACCENTS.map((accent: Accent) => (
                  <button
                    key={accent}
                    type="button"
                    role="radio"
                    aria-checked={settings.appearance.accent === accent}
                    className={`accent-option accent-option--${accent}${settings.appearance.accent === accent ? ' is-active' : ''}`}
                    onClick={() => update({ appearance: { accent } })}
                  >
                    <span className="accent-option__swatch" />
                    <span>{ACCENT_LABELS[accent]}</span>
                  </button>
                ))}
              </div>
            </div>

            <ToggleRow
              title="Reduced motion"
              hint="Freezes ambient animation and the boot sequence."
              checked={settings.appearance.reducedMotion}
              onChange={(value) => update({ appearance: { reducedMotion: value } })}
            />

            <ToggleRow
              title="Boot sequence"
              hint="Play the short startup animation when ONYK opens."
              checked={settings.appearance.bootSequence}
              onChange={(value) => update({ appearance: { bootSequence: value } })}
            />
          </section>

          <section className="settings-section">
            <div className="settings-section__head">
              <span className="panel-label">WINDOW &amp; STARTUP</span>
              <span className="panel-code">SYS.02</span>
            </div>

            <ToggleRow
              title="Always on top"
              hint="Keeps the ONYK window above other applications."
              checked={settings.window.alwaysOnTop}
              onChange={(value) => update({ window: { alwaysOnTop: value } })}
            />

            <ToggleRow
              title="Launch at login"
              hint={
                info?.isPackaged
                  ? 'Starts ONYK when you sign in to Windows.'
                  : 'Available in the installed build; development mode stays manual.'
              }
              checked={settings.startup.launchAtLogin}
              onChange={(value) => update({ startup: { launchAtLogin: value } })}
              disabled={!info?.isPackaged}
            />

            <div className="setting setting--static">
              <div className="setting__text">
                <span className="setting__title">Window mode</span>
                <span className="setting__hint">Managed by the native window and F11.</span>
              </div>
              <span className="setting__value">
                {windowState?.fullscreen
                  ? 'FULLSCREEN'
                  : windowState?.maximized
                    ? 'MAXIMIZED'
                    : 'WINDOWED'}
              </span>
            </div>
          </section>

          <section className="settings-section settings-section--wide">
            <div className="settings-section__head">
              <span className="panel-label">AI PROVIDERS</span>
              <span className="panel-code">LLM.00</span>
            </div>

            <div className="settings-provider-grid">
              {providers.map((provider) => (
                <div
                  key={provider.id}
                  className={`settings-provider${provider.active ? ' is-active' : ''}`}
                >
                  <span className={`status-dot status-dot--${providerStatusTone(provider.status)}`} />
                  <div className="settings-provider__text">
                    <span className="settings-provider__name">
                      {providerLabel(settings, provider.id)}
                    </span>
                    <span className="settings-provider__model">{provider.model}</span>
                  </div>
                  <span className="settings-provider__state">
                    {provider.active ? 'ACTIVE' : provider.keyConfigured ? 'KEY SET' : 'STANDBY'}
                  </span>
                </div>
              ))}
            </div>

            <div className="settings-actions">
              <button type="button" className="button button--primary" onClick={onOpenProviders}>
                <Icon name="providers" size={14} />
                Manage providers
              </button>
              <span className="setting__hint">
                Add API keys, test endpoints and switch the active route.
              </span>
            </div>
          </section>

          <section className="settings-section settings-section--wide">
            <div className="settings-section__head">
              <span className="panel-label">LOCAL RUNTIME</span>
              <span className="panel-code">LLM.01</span>
            </div>

            <div className="runtime-inline">
              <span
                className={`status-dot status-dot--${
                  ollama === null ? 'warn' : ollama.available ? 'ok' : 'off'
                }`}
              />
              <span className="runtime-inline__state">
                {ollama === null
                  ? 'Scanning endpoint'
                  : ollama.available
                    ? `Ollama ${ollama.version ?? 'online'}`
                    : 'Ollama offline'}
              </span>
              <span className="runtime-inline__meta">
                {ollama?.models.length ?? 0} models · {ollama?.latencyMs ?? 0} ms
              </span>
              <button
                type="button"
                className={`button button--ghost${probing ? ' is-busy' : ''}`}
                onClick={onRefreshOllama}
                disabled={probing}
              >
                <Icon name="refresh" size={13} />
                Rescan
              </button>
            </div>

            <form
              className="url-form"
              onSubmit={(event) => {
                event.preventDefault()
                void saveUrl()
              }}
            >
              <label className="url-form__label" htmlFor="ollama-url">
                OLLAMA ENDPOINT
              </label>
              <div className="url-form__row">
                <input
                  id="ollama-url"
                  className="text-input"
                  type="url"
                  value={urlDraft}
                  spellCheck={false}
                  autoComplete="off"
                  onChange={(event) => setUrlDraft(event.target.value)}
                />
                <button
                  type="submit"
                  className="button button--primary"
                  disabled={savingUrl || urlDraft.trim() === settings.ai.ollamaBaseUrl}
                >
                  {savingUrl ? 'Saving…' : 'Save'}
                </button>
              </div>
              {urlError ? <span className="form-error">{urlError}</span> : null}
              <span className="setting__hint">
                Used by the Ollama provider for chat and model discovery. Cloud credentials are
                encrypted by Windows and never reach the renderer.
              </span>
            </form>
          </section>

          <section className="settings-section settings-section--wide">
            <div className="settings-section__head">
              <span className="panel-label">DIAGNOSTICS</span>
              <span className="panel-code">SUP.01</span>
            </div>

            <div className="diagnostic-grid">
              <div>
                <span className="runtime-facts__label">BUILD</span>
                <span className="runtime-facts__value">{info?.version ?? '—'}</span>
              </div>
              <div>
                <span className="runtime-facts__label">ELECTRON</span>
                <span className="runtime-facts__value">{info?.electron ?? '—'}</span>
              </div>
              <div>
                <span className="runtime-facts__label">DATA</span>
                <span className="runtime-facts__value" title={info?.userDataPath}>
                  {info?.userDataPath ?? '—'}
                </span>
              </div>
            </div>

            <div className="settings-actions">
              <button type="button" className="button button--ghost" onClick={() => onAction('logs')}>
                <Icon name="terminal" size={14} />
                Open logs
              </button>
              <button type="button" className="button button--ghost" onClick={() => onAction('data')}>
                <Icon name="folder" size={14} />
                Open data folder
              </button>
              <button
                type="button"
                className="button button--ghost"
                onClick={() => onAction('diagnostics')}
              >
                <Icon name="copy" size={14} />
                Copy diagnostics
              </button>
            </div>
          </section>
        </div>

        <footer className="overlay__footer">
          <div className="overlay__footer-note">
            <Icon name="shield" size={13} />
            <span>API keys are encrypted by Windows and never enter the renderer.</span>
          </div>
          <div className="overlay__footer-actions">
            <button
              type="button"
              className={`button ${resetArmed ? 'button--danger' : 'button--ghost'}`}
              onClick={() => {
                if (resetArmed) {
                  void reset()
                } else {
                  setResetArmed(true)
                }
              }}
              disabled={resetting}
            >
              {resetting ? 'Resetting…' : resetArmed ? 'Confirm reset' : 'Reset settings'}
            </button>
            <button type="button" className="button button--primary" onClick={onClose}>
              Done
            </button>
          </div>
        </footer>
      </section>
    </div>
  )
}

interface ToggleRowProps {
  title: string
  hint: string
  checked: boolean
  onChange: (value: boolean) => void
  disabled?: boolean
}

function ToggleRow({ title, hint, checked, onChange, disabled = false }: ToggleRowProps) {
  return (
    <div className={`setting${disabled ? ' is-disabled' : ''}`}>
      <div className="setting__text">
        <span className="setting__title">{title}</span>
        <span className="setting__hint">{hint}</span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        className={`switch${checked ? ' is-on' : ''}`}
        onClick={() => onChange(!checked)}
        disabled={disabled}
      >
        <span className="switch__thumb" />
      </button>
    </div>
  )
}
