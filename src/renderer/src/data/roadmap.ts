export type PhaseStatus = 'done' | 'active' | 'next' | 'planned'

export interface BuildPhase {
  id: number
  code: string
  title: string
  summary: string
  deliverables: string[]
  status: PhaseStatus
  target: string
}

export const BUILD_PHASES: BuildPhase[] = [
  {
    id: 1,
    code: '01',
    title: 'STABLE FOUNDATION',
    summary: 'A desktop shell that can be trusted before intelligence is added.',
    deliverables: [
      'Electron main process with single-instance and crash recovery',
      'Context-isolated sandboxed renderer and validated IPC',
      'Atomic settings, window-state persistence, rolling logs',
      'Consistent windowed, maximized and fullscreen behaviour'
    ],
    status: 'done',
    target: 'v0.1'
  },
  {
    id: 2,
    code: '02',
    title: 'CONTROL SURFACE',
    summary: 'The ONYK identity: a dark command centre built around a living core.',
    deliverables: [
      'Design tokens, HUD panels and futuristic typography',
      'Animated AI core and resonance monitor',
      'Real system telemetry and local-runtime awareness',
      'Command deck, settings and build-sequence panels'
    ],
    status: 'done',
    target: 'v0.1'
  },
  {
    id: 3,
    code: '03',
    title: 'NEURAL CHAT',
    summary: 'The first real intelligence loop, with streaming and durable history.',
    deliverables: [
      'Streaming text conversations',
      'Conversation history and context management',
      'Stop, retry and regenerate controls',
      'Model and provider selection hooks'
    ],
    status: 'done',
    target: 'v0.2'
  },
  {
    id: 4,
    code: '04',
    title: 'HYBRID AI',
    summary: 'One brain, many runtimes. Local by default, cloud when chosen.',
    deliverables: [
      'OpenAI and compatible-provider adapters',
      'Ollama model discovery and health monitoring',
      'Encrypted credential vault in the main process',
      'Provider switching without losing conversation context'
    ],
    status: 'done',
    target: 'v0.3'
  },
  {
    id: 5,
    code: '05',
    title: 'VOICE LINK',
    summary: 'Hands-free conversation with an explicit, visible listening state.',
    deliverables: [
      'Push-to-talk and wake-word activation',
      'Speech-to-text and spoken responses',
      'Live audio waveform visualisation',
      'Microphone consent and device selection'
    ],
    status: 'next',
    target: 'v0.4'
  },
  {
    id: 6,
    code: '06',
    title: 'OPERATOR',
    summary: 'Authorized computer actions with confirmation for anything sensitive.',
    deliverables: [
      'Application launch and file discovery',
      'Hardware and process monitoring',
      'Managed folders and development environments',
      'Confirmation gates and a complete action audit log'
    ],
    status: 'planned',
    target: 'v0.5'
  },
  {
    id: 7,
    code: '07',
    title: 'PERSISTENT MEMORY',
    summary: 'Continuity that the user can inspect, correct and forget.',
    deliverables: [
      'Long-term memory store with local search',
      'User-visible memory review and deletion',
      'Project and preference context',
      'Retention controls and export'
    ],
    status: 'planned',
    target: 'v0.6'
  },
  {
    id: 8,
    code: '08',
    title: 'AUTOMATION ENGINE',
    summary: 'Approved workflows that run on time, on events or on request.',
    deliverables: [
      'Schedules, triggers and condition chains',
      'Reviewable automation definitions',
      'Run history and failure recovery',
      'Dry-run mode before execution'
    ],
    status: 'planned',
    target: 'v0.7'
  },
  {
    id: 9,
    code: '09',
    title: 'WEB INTELLIGENCE',
    summary: 'Current information with sources, not confident guesses.',
    deliverables: [
      'Search and page retrieval',
      'Citations and source previews',
      'Explicit browsing boundaries',
      'Cached results and offline fallbacks'
    ],
    status: 'planned',
    target: 'v0.8'
  },
  {
    id: 10,
    code: '10',
    title: 'DEEP INTEGRATIONS',
    summary: 'Connect the rest of the working environment without losing control.',
    deliverables: [
      'Calendar, email and task connectors',
      'Editor and development-tool bridges',
      'Extensible plugin surface',
      'Least-privilege permission model'
    ],
    status: 'planned',
    target: 'v0.9+'
  }
]

export const ONLINE_NOW = [
  'Streaming neural chat with durable local history',
  'Hybrid routing across Ollama, DeepSeek and custom endpoints',
  'Encrypted provider credentials in the main process',
  'Provider and model switching without losing context',
  'Automatic local Ollama detection',
  'Secure context-isolated desktop bridge',
  'Live CPU, memory and display telemetry',
  'Diagnostics export and rolling logs'
]
