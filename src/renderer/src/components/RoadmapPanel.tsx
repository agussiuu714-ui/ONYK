import { useState } from 'react'
import { BUILD_PHASES, ONLINE_NOW, type PhaseStatus } from '../data/roadmap'
import { Icon } from './Icon'

interface RoadmapPanelProps {
  initialPhase?: number
  onClose: () => void
}

const STATUS_LABELS: Record<PhaseStatus, string> = {
  done: 'ONLINE',
  active: 'IN PROGRESS',
  next: 'NEXT',
  planned: 'PLANNED'
}

export function RoadmapPanel({ initialPhase, onClose }: RoadmapPanelProps) {
  const [selected, setSelected] = useState(() => {
    if (initialPhase && BUILD_PHASES.some((phase) => phase.id === initialPhase)) {
      return initialPhase
    }
    return BUILD_PHASES.find((phase) => phase.status === 'active')?.id ?? 1
  })

  const phase = BUILD_PHASES.find((item) => item.id === selected) ?? BUILD_PHASES[0]
  const online = BUILD_PHASES.filter((item) => item.status === 'done' || item.status === 'active')

  return (
    <div
      className="overlay"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className="overlay__panel overlay__panel--roadmap"
        role="dialog"
        aria-modal="true"
        aria-labelledby="roadmap-title"
      >
        <header className="overlay__header">
          <div>
            <span className="eyebrow">BUILD SEQUENCE</span>
            <h2 id="roadmap-title">Ten phases to a personal intelligence OS</h2>
          </div>
          <button type="button" className="icon-button icon-button--large" onClick={onClose} aria-label="Close build sequence">
            <Icon name="close" size={16} />
          </button>
        </header>

        <div className="roadmap-layout">
          <ol className="roadmap-list" aria-label="Build phases">
            {BUILD_PHASES.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={`roadmap-item roadmap-item--${item.status}${item.id === selected ? ' is-active' : ''}`}
                  onClick={() => setSelected(item.id)}
                  aria-current={item.id === selected ? 'step' : undefined}
                >
                  <span className="roadmap-item__code">{item.code}</span>
                  <span className="roadmap-item__text">
                    <span className="roadmap-item__title">{item.title}</span>
                    <span className="roadmap-item__target">{item.target}</span>
                  </span>
                  <span className="roadmap-item__status">{STATUS_LABELS[item.status]}</span>
                </button>
              </li>
            ))}
          </ol>

          <div className="roadmap-detail">
            <div className="roadmap-detail__head">
              <span className="roadmap-detail__code">PHASE {phase.code}</span>
              <span className={`badge badge--${phase.status}`}>{STATUS_LABELS[phase.status]}</span>
            </div>

            <h3 className="roadmap-detail__title">{phase.title}</h3>
            <p className="roadmap-detail__summary">{phase.summary}</p>

            <span className="panel-label">DELIVERABLES</span>
            <ul className="roadmap-deliverables">
              {phase.deliverables.map((item) => (
                <li key={item}>
                  <span className="roadmap-deliverables__mark" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <div className="roadmap-online">
              <span className="panel-label">OPERATIONAL TODAY</span>
              <ul>
                {ONLINE_NOW.map((item) => (
                  <li key={item}>
                    <Icon name="check" size={12} />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <p className="roadmap-detail__note">
              {online.length} phase{online.length === 1 ? '' : 's'} in motion. Chat, hybrid
              providers, voice and operator control are deliberately scheduled after this stable
              control surface.
            </p>
          </div>
        </div>

        <footer className="overlay__footer">
          <div className="overlay__footer-note">
            <Icon name="map" size={13} />
            <span>Each phase ships as a working build, never as a mock-up.</span>
          </div>
          <div className="overlay__footer-actions">
            <button type="button" className="button button--primary" onClick={onClose}>
              Return to deck
            </button>
          </div>
        </footer>
      </section>
    </div>
  )
}
