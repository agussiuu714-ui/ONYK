import type { AppInfo, OllamaStatus, WindowStateInfo } from '@shared/types'
import { useClock } from '../hooks/useClock'
import { formatClock, formatDate } from '../lib/format'
import { Icon } from './Icon'
import { Logo } from './Logo'

interface TitleBarProps {
  info: AppInfo | null
  windowState: WindowStateInfo | null
  ollama: OllamaStatus | null
  onMinimize: () => void
  onToggleMaximize: () => void
  onClose: () => void
  onToggleFullscreen: () => void
}

export function TitleBar({
  info,
  windowState,
  ollama,
  onMinimize,
  onToggleMaximize,
  onClose,
  onToggleFullscreen
}: TitleBarProps) {
  const now = useClock()
  const linkState = ollama === null ? 'scanning' : ollama.available ? 'online' : 'offline'
  const linkLabel =
    linkState === 'online' ? 'LOCAL LINK' : linkState === 'scanning' ? 'SCANNING' : 'LOCAL OFFLINE'

  return (
    <header className="titlebar" onDoubleClick={onToggleMaximize}>
      <div className="titlebar__identity">
        <Logo size={30} className="titlebar__logo" />
        <div className="titlebar__wordmark">
          <span className="titlebar__name">ONYK</span>
          <span className="titlebar__tagline">PERSONAL INTELLIGENCE OS</span>
        </div>
      </div>

      <div className="titlebar__center" aria-hidden="true">
        <span className="titlebar__rule" />
        <span className="titlebar__mode">
          {windowState?.fullscreen
            ? 'MODE // FULLSCREEN'
            : windowState?.maximized
              ? 'MODE // MAXIMIZED'
              : 'MODE // WINDOWED'}
        </span>
        <span className="titlebar__rule" />
      </div>

      <div className="titlebar__right">
        <div className={`link-pill link-pill--${linkState}`}>
          <span className="link-pill__dot" />
          <span>{linkLabel}</span>
          {ollama?.available && ollama.version ? (
            <span className="link-pill__meta">v{ollama.version}</span>
          ) : null}
        </div>

        <div className="titlebar__clock">
          <span className="titlebar__time">{formatClock(now)}</span>
          <span className="titlebar__date">{formatDate(now)}</span>
        </div>

        <div className="window-controls" onDoubleClick={(event) => event.stopPropagation()}>
          <button
            type="button"
            className="window-button"
            aria-label={windowState?.fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            title={windowState?.fullscreen ? 'Exit fullscreen (F11)' : 'Fullscreen (F11)'}
            onClick={onToggleFullscreen}
          >
            <Icon name="fullscreen" size={13} />
          </button>
          <button
            type="button"
            className="window-button"
            aria-label="Minimize"
            title="Minimize"
            onClick={onMinimize}
          >
            <Icon name="minimize" size={13} />
          </button>
          <button
            type="button"
            className="window-button"
            aria-label={windowState?.maximized ? 'Restore' : 'Maximize'}
            title={windowState?.maximized ? 'Restore' : 'Maximize'}
            onClick={onToggleMaximize}
            disabled={windowState?.fullscreen}
          >
            <Icon name={windowState?.maximized ? 'restore' : 'maximize'} size={13} />
          </button>
          <button
            type="button"
            className="window-button window-button--close"
            aria-label="Close ONYK"
            title="Close ONYK"
            onClick={onClose}
          >
            <Icon name="close" size={13} />
          </button>
        </div>
      </div>

      <span className="sr-only">
        {info ? `ONYK version ${info.version}` : 'ONYK is starting'}
      </span>
    </header>
  )
}
