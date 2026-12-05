import type { IconName } from './Icon'
import { Icon } from './Icon'

export type WorkspaceView = 'deck' | 'chat' | 'providers' | 'voice'
export type AiRailState = 'ready' | 'alternate' | 'needs-key' | 'offline' | 'scanning'

interface NavItem {
  id: WorkspaceView | string
  label: string
  code: string
  icon: IconName
  phase?: number
  available?: boolean
}

const NAV_ITEMS: NavItem[] = [
  { id: 'deck', label: 'Command Deck', code: '01', icon: 'core', available: true },
  { id: 'chat', label: 'Neural Chat', code: '02', icon: 'chat', phase: 3, available: true },
  { id: 'providers', label: 'Providers', code: '04', icon: 'providers', phase: 4, available: true },
  { id: 'voice', label: 'Voice Link', code: '05', icon: 'voice', phase: 5, available: true },
  { id: 'operator', label: 'Operator', code: '06', icon: 'operator', phase: 6 },
  { id: 'memory', label: 'Memory', code: '07', icon: 'memory', phase: 7 },
  { id: 'automation', label: 'Automation', code: '08', icon: 'automation', phase: 8 },
  { id: 'web', label: 'Web Intel', code: '09', icon: 'web', phase: 9 }
]

interface NavRailProps {
  version: string
  activeId?: string
  aiState: AiRailState
  onSelectView: (view: WorkspaceView) => void
  onOpenRoadmap: (phase?: number) => void
  onOpenSettings: () => void
}

const AI_STATE_TEXT: Record<AiRailState, { tone: 'ok' | 'warn' | 'off'; label: string; detail: string }> = {
  ready: { tone: 'ok', label: 'NEURAL LINK ONLINE', detail: 'HYBRID PROVIDERS READY' },
  alternate: { tone: 'warn', label: 'NEURAL LINK DEGRADED', detail: 'ALTERNATE ROUTE READY' },
  'needs-key': { tone: 'warn', label: 'NEURAL LINK STANDBY', detail: 'PROVIDER KEY NEEDED' },
  offline: { tone: 'off', label: 'NEURAL LINK OFFLINE', detail: 'NO PROVIDER REACHABLE' },
  scanning: { tone: 'warn', label: 'NEURAL LINK BOOTING', detail: 'SCANNING PROVIDERS' }
}

export function NavRail({
  version,
  activeId = 'deck',
  aiState,
  onSelectView,
  onOpenRoadmap,
  onOpenSettings
}: NavRailProps) {
  const aiText = AI_STATE_TEXT[aiState]

  return (
    <aside className="nav-rail" aria-label="Primary">
      <div className="nav-rail__section">
        <span className="nav-rail__label">CONTROL SURFACE</span>
        <span className="nav-rail__line" />
      </div>

      <nav className="nav-rail__list">
        {NAV_ITEMS.map((item) => {
          const isActive = item.id === activeId
          return (
            <button
              key={item.id}
              type="button"
              className={`nav-item${isActive ? ' nav-item--active' : ''}`}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => {
                if (isActive) return
                if (
                  item.available &&
                  (item.id === 'deck' ||
                    item.id === 'chat' ||
                    item.id === 'providers' ||
                    item.id === 'voice')
                ) {
                  onSelectView(item.id)
                  return
                }
                onOpenRoadmap(item.phase)
              }}
            >
              <span className="nav-item__indicator" aria-hidden="true" />
              <Icon name={item.icon} size={16} className="nav-item__icon" />
              <span className="nav-item__label">{item.label}</span>
              <span className="nav-item__code">{item.available ? 'LIVE' : item.code}</span>
            </button>
          )
        })}
      </nav>

      <div className="nav-rail__footer">
        <div className={`nav-rail__status nav-rail__status--${aiText.tone}`}>
          <span className={`status-dot status-dot--${aiText.tone}`} />
          <div>
            <span className="nav-rail__status-label">{aiText.label}</span>
            <span className="nav-rail__status-sub">{aiText.detail}</span>
          </div>
        </div>

        <button type="button" className="nav-item nav-item--utility" onClick={onOpenSettings}>
          <span className="nav-item__indicator" aria-hidden="true" />
          <Icon name="settings" size={16} className="nav-item__icon" />
          <span className="nav-item__label">System Config</span>
          <span className="nav-item__code">CTRL ,</span>
        </button>

        <div className="nav-rail__build">
          <span>BUILD {version}</span>
          <span>PHASE 03–05</span>
        </div>
      </div>
    </aside>
  )
}
