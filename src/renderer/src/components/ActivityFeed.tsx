import { Icon } from './Icon'

export type ActivityKind = 'command' | 'system' | 'success' | 'warning' | 'error'

export interface ActivityEntry {
  id: number
  time: string
  kind: ActivityKind
  title: string
  detail?: string
}

interface ActivityFeedProps {
  entries: ActivityEntry[]
}

const ICONS = {
  command: 'terminal',
  system: 'pulse',
  success: 'check',
  warning: 'alert',
  error: 'alert'
} as const

export function ActivityFeed({ entries }: ActivityFeedProps) {
  return (
    <section className="activity hud-card" aria-label="Operation log">
      <header className="panel-header">
        <span className="panel-label">OPERATION LOG</span>
        <span className="panel-code">OPS.{String(entries.length).padStart(2, '0')}</span>
      </header>

      <ol className="activity__list">
        {entries.slice(0, 4).map((entry) => (
          <li key={entry.id} className={`activity__item activity__item--${entry.kind}`}>
            <span className="activity__icon">
              <Icon name={ICONS[entry.kind]} size={12} />
            </span>
            <span className="activity__time">{entry.time}</span>
            <span className="activity__body">
              <span className="activity__title">{entry.title}</span>
              {entry.detail ? <span className="activity__detail">{entry.detail}</span> : null}
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}
