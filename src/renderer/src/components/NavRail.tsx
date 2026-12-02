import type { IconName } from './Icon'
import { Icon } from './Icon'

interface NavItem {
  id: string
  label: string
  code: string
  icon: IconName
  phase?: number
  active?: boolean
}

const NAV_ITEMS: NavItem[] = [
  { id: 'deck', label: 'Command Deck', code: '01', icon: 'core', active: true },
  { id: 'chat', label: 'Neural Chat', code: '02', icon: 'chat', phase: 3 },
  { id: 'providers', label: 'Providers', code: '04', icon: 'providers', phase: 4 },
  { id: 'voice', label: 'Voice Link', code: '05', icon: 'voice', phase: 5 },
  { id: 'operator', label: 'Operator', code: '06', icon: 'operator', phase: 6 },
  { id: 'memory', label: 'Memory', code: '07', icon: 'memory', phase: 7 },
  { id: 'automation', label: 'Automation', code: '08', icon: 'automation', phase: 8 },
  { id: 'web', label: 'Web Intel', code: '09', icon: 'web', phase: 9 }
]

interface NavRailProps {
  version: string
  activeId?: string
  onOpenRoadmap: (phase?: number) => void
  onOpenSettings: () => void
}

export function NavRail({ version, activeId = 'deck', onOpenRoadmap, onOpenSettings }: NavRailProps) {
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
                if (!isActive) onOpenRoadmap(item.phase)
              }}
            >
              <span className="nav-item__indicator" aria-hidden="true" />
              <Icon name={item.icon} size={16} className="nav-item__icon" />
              <span className="nav-item__label">{item.label}</span>
              <span className="nav-item__code">{item.active ? 'LIVE' : item.code}</span>
            </button>
          )
        })}
      </nav>

      <div className="nav-rail__footer">
        <div className="nav-rail__status">
          <span className="status-dot status-dot--ok" />
          <div>
            <span className="nav-rail__status-label">FOUNDATION ONLINE</span>
            <span className="nav-rail__status-sub">SECURE BRIDGE ACTIVE</span>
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
          <span>PHASE 01</span>
        </div>
      </div>
    </aside>
  )
}
