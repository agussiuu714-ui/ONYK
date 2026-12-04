import type { AiProviderInfo } from '@shared/ai'
import type { AppInfo, OllamaStatus, SystemStatus, WindowStateInfo } from '@shared/types'
import {
  formatClock,
  formatCompactDuration,
  formatGigabytes,
  percent
} from '../lib/format'
import { providerStatusLabel, providerStatusTone } from '../lib/providers'
import { Icon } from './Icon'

interface StatusRailProps {
  system: SystemStatus | null
  ollama: OllamaStatus | null
  providers: AiProviderInfo[]
  info: AppInfo | null
  windowState: WindowStateInfo | null
  probing: boolean
  onRefreshOllama: () => void
  onCopyDiagnostics: () => void
  onOpenFolder: (kind: 'logs' | 'data') => void
  onOpenSettings: () => void
  onOpenProviders: () => void
  onToggleFullscreen: () => void
}

export function StatusRail({
  system,
  ollama,
  providers,
  info,
  windowState,
  probing,
  onRefreshOllama,
  onCopyDiagnostics,
  onOpenFolder,
  onOpenSettings,
  onOpenProviders,
  onToggleFullscreen
}: StatusRailProps) {
  const memoryPercent = system ? percent((system.memoryUsed / system.memoryTotal) * 100) : 0
  const cpuPercent = system ? percent(system.cpuLoad) : 0
  const linkState = ollama === null ? 'scanning' : ollama.available ? 'online' : 'offline'
  const activeProvider = providers.find((provider) => provider.active) ?? providers[0]

  return (
    <aside className="status-rail" aria-label="System status">
      <section className="hud-card status-card">
        <header className="panel-header">
          <span className="panel-label">SYSTEM VITALS</span>
          <span className="panel-code">SYS.01</span>
        </header>

        <div className="metric">
          <div className="metric__top">
            <span className="metric__label">CPU LOAD</span>
            <span className="metric__value">{system ? `${cpuPercent}%` : '—'}</span>
          </div>
          <div className="metric__track">
            <span className="metric__fill" style={{ width: `${cpuPercent}%` }} />
          </div>
          <span className="metric__sub" title={system?.cpuModel}>
            {system ? `${system.cpuCores} cores · ${system.cpuModel}` : 'Sampling processor…'}
          </span>
        </div>

        <div className="metric">
          <div className="metric__top">
            <span className="metric__label">MEMORY</span>
            <span className="metric__value">{system ? `${memoryPercent}%` : '—'}</span>
          </div>
          <div className="metric__track">
            <span
              className="metric__fill metric__fill--blue"
              style={{ width: `${memoryPercent}%` }}
            />
          </div>
          <span className="metric__sub">
            {system
              ? `${formatGigabytes(system.memoryUsed)} of ${formatGigabytes(system.memoryTotal)}`
              : 'Reading memory…'}
          </span>
        </div>

        <div className="metric-grid">
          <div>
            <span className="metric-grid__label">SYSTEM UPTIME</span>
            <span className="metric-grid__value">
              {system ? formatCompactDuration(system.systemUptimeSec) : '—'}
            </span>
          </div>
          <div>
            <span className="metric-grid__label">DISPLAYS</span>
            <span className="metric-grid__value">{system?.displays ?? '—'}</span>
          </div>
        </div>
      </section>

      <section className="hud-card status-card">
        <header className="panel-header">
          <span className="panel-label">LOCAL RUNTIME</span>
          <span className="panel-code">LLM.01</span>
        </header>

        <div className={`runtime-state runtime-state--${linkState}`}>
          <span className={`status-dot status-dot--${linkState === 'online' ? 'ok' : linkState === 'scanning' ? 'warn' : 'off'}`} />
          <div>
            <span className="runtime-state__title">
              {linkState === 'online'
                ? 'OLLAMA ONLINE'
                : linkState === 'scanning'
                  ? 'SCANNING ENDPOINT'
                  : 'OLLAMA OFFLINE'}
            </span>
            <span className="runtime-state__endpoint">
              {ollama?.baseUrl || 'http://127.0.0.1:11434'}
            </span>
          </div>
          <button
            type="button"
            className={`icon-button${probing ? ' is-spinning' : ''}`}
            onClick={onRefreshOllama}
            aria-label="Refresh local runtime status"
            title="Refresh local runtime status"
            disabled={probing}
          >
            <Icon name="refresh" size={14} />
          </button>
        </div>

        <div className="runtime-facts">
          <div>
            <span className="runtime-facts__label">VERSION</span>
            <span className="runtime-facts__value">{ollama?.version ?? '—'}</span>
          </div>
          <div>
            <span className="runtime-facts__label">MODELS</span>
            <span className="runtime-facts__value">{ollama?.models.length ?? '—'}</span>
          </div>
          <div>
            <span className="runtime-facts__label">LATENCY</span>
            <span className="runtime-facts__value">
              {ollama?.latencyMs !== undefined ? `${ollama.latencyMs} ms` : '—'}
            </span>
          </div>
        </div>

        {ollama?.available && ollama.models.length > 0 ? (
          <ul className="model-list">
            {ollama.models.slice(0, 3).map((model) => (
              <li key={model.name}>
                <span className="model-list__dot" />
                <span className="model-list__name">{model.name}</span>
              </li>
            ))}
            {ollama.models.length > 3 ? (
              <li className="model-list__more">+{ollama.models.length - 3} more</li>
            ) : null}
          </ul>
        ) : (
          <p className="runtime-note">
            {linkState === 'online'
              ? 'Runtime reachable. No local models installed yet.'
              : 'Start Ollama locally to bring the core online.'}
          </p>
        )}
      </section>

      <section className="hud-card status-card">
        <header className="panel-header">
          <span className="panel-label">ACTIVE ROUTE</span>
          <span className="panel-code">LLM.00</span>
        </header>

        <div className={`runtime-state runtime-state--${activeProvider ? providerStatusTone(activeProvider.status) : 'scanning'}`}>
          <span
            className={`status-dot status-dot--${activeProvider ? providerStatusTone(activeProvider.status) : 'warn'}`}
          />
          <div>
            <span className="runtime-state__title">
              {activeProvider ? activeProvider.label.toUpperCase() : 'NO PROVIDER'}
            </span>
            <span className="runtime-state__endpoint">
              {activeProvider
                ? `${activeProvider.model} · ${providerStatusLabel(activeProvider)}`
                : 'Configure a provider to begin'}
            </span>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onOpenProviders}
            aria-label="Open provider settings"
            title="Open provider settings"
          >
            <Icon name="providers" size={14} />
          </button>
        </div>

        <div className="runtime-facts">
          <div>
            <span className="runtime-facts__label">KEY</span>
            <span className="runtime-facts__value">
              {activeProvider
                ? activeProvider.requiresKey
                  ? activeProvider.keyConfigured
                    ? 'STORED'
                    : 'MISSING'
                  : activeProvider.keyConfigured
                    ? 'STORED'
                    : 'NOT NEEDED'
                : '—'}
            </span>
          </div>
          <div>
            <span className="runtime-facts__label">MODELS</span>
            <span className="runtime-facts__value">{activeProvider?.models.length ?? 0}</span>
          </div>
          <div>
            <span className="runtime-facts__label">CHECKED</span>
            <span className="runtime-facts__value">
              {activeProvider?.checkedAt ? formatClock(new Date(activeProvider.checkedAt)) : '—'}
            </span>
          </div>
        </div>
      </section>

      <section className="hud-card status-card">
        <header className="panel-header">
          <span className="panel-label">SESSION</span>
          <span className="panel-code">SES.01</span>
        </header>

        <dl className="session-list">
          <div>
            <dt>BUILD</dt>
            <dd>{info?.version ?? '—'}</dd>
          </div>
          <div>
            <dt>MODE</dt>
            <dd>
              {windowState?.fullscreen
                ? 'FULLSCREEN'
                : windowState?.maximized
                  ? 'MAXIMIZED'
                  : 'WINDOWED'}
            </dd>
          </div>
          <div>
            <dt>PLATFORM</dt>
            <dd>{system?.platformLabel ?? info?.platform ?? '—'}</dd>
          </div>
          <div>
            <dt>ELECTRON</dt>
            <dd>{info?.electron ?? '—'}</dd>
          </div>
        </dl>
      </section>

      <section className="hud-card status-card">
        <header className="panel-header">
          <span className="panel-label">QUICK ACTIONS</span>
          <span className="panel-code">ACT.01</span>
        </header>

        <div className="quick-actions">
          <button type="button" className="quick-action" onClick={onToggleFullscreen}>
            <Icon name="fullscreen" size={15} />
            <span>Fullscreen</span>
          </button>
          <button type="button" className="quick-action" onClick={onOpenSettings}>
            <Icon name="settings" size={15} />
            <span>Settings</span>
          </button>
          <button type="button" className="quick-action" onClick={() => onOpenFolder('logs')}>
            <Icon name="terminal" size={15} />
            <span>Logs</span>
          </button>
          <button type="button" className="quick-action" onClick={onCopyDiagnostics}>
            <Icon name="copy" size={15} />
            <span>Diagnostics</span>
          </button>
        </div>

        <button type="button" className="rail-link" onClick={() => onOpenFolder('data')}>
          <Icon name="folder" size={13} />
          <span>Open local data folder</span>
          <Icon name="chevron" size={12} />
        </button>
      </section>
    </aside>
  )
}
