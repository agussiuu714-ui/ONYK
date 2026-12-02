interface BootSequenceProps {
  visible: boolean
  error?: string
  onSkip: () => void
}

const STEPS = [
  { code: 'SYS.01', label: 'ONYK KERNEL', detail: 'Main process online' },
  { code: 'SYS.02', label: 'SECURE BRIDGE', detail: 'Context isolation verified' },
  { code: 'SYS.03', label: 'PERSISTENCE', detail: 'Settings and geometry restored' },
  { code: 'SYS.04', label: 'TELEMETRY', detail: 'System vitals sampling' },
  { code: 'SYS.05', label: 'LOCAL RUNTIME', detail: 'Ollama endpoint scan' }
]

export function BootSequence({ visible, error, onSkip }: BootSequenceProps) {
  if (!visible) return null

  return (
    <div className="boot" role="status" aria-live="polite">
      <div className="boot__grid" aria-hidden="true" />
      <div className="boot__panel">
        <div className="boot__identity">
          <span className="boot__mark">ONYK</span>
          <span className="boot__tagline">PERSONAL INTELLIGENCE OS</span>
        </div>

        <div className="boot__ring" aria-hidden="true">
          <span className="boot__ring-outer" />
          <span className="boot__ring-mid" />
          <span className="boot__ring-core" />
        </div>

        <div className="boot__status">
          <span className="boot__status-label">
            {error ? 'BOOT INTERRUPTED' : 'INITIALISING CONTROL SURFACE'}
          </span>
          <span className="boot__status-code">{error ? 'ERR.01' : 'PHASE 01'}</span>
        </div>

        {error ? (
          <p className="boot__error">{error}</p>
        ) : (
          <ul className="boot__steps">
            {STEPS.map((step, index) => (
              <li
                key={step.code}
                className="boot__step"
                style={{ animationDelay: `${index * 360 + 160}ms` }}
              >
                <span className="boot__step-code">{step.code}</span>
                <span className="boot__step-label">{step.label}</span>
                <span className="boot__step-detail">{step.detail}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="boot__progress" aria-hidden="true">
          <span className="boot__progress-bar" />
        </div>

        <button type="button" className="boot__skip" onClick={onSkip}>
          SKIP SEQUENCE
        </button>
      </div>
    </div>
  )
}
