import type { IconName } from '../components/Icon'

export interface CommandDefinition {
  id: string
  label: string
  hint: string
  keywords: string[]
  icon: IconName
}

export const COMMANDS: CommandDefinition[] = [
  {
    id: 'chat',
    label: 'Open neural chat',
    hint: 'Ask ONYK anything with a persistent conversation',
    keywords: ['chat', 'ask', 'neural', 'talk', 'message'],
    icon: 'chat'
  },
  {
    id: 'providers',
    label: 'AI providers',
    hint: 'Configure Ollama, DeepSeek or a custom endpoint',
    keywords: ['providers', 'provider', 'api', 'model', 'ollama', 'deepseek'],
    icon: 'providers'
  },
  {
    id: 'status',
    label: 'Runtime status',
    hint: 'Summarise the current core and system state',
    keywords: ['status', 'health', 'cpu', 'memory', 'runtime'],
    icon: 'pulse'
  },
  {
    id: 'settings',
    label: 'Open settings',
    hint: 'Appearance, startup, local runtime and diagnostics',
    keywords: ['settings', 'config', 'preferences', 'accent'],
    icon: 'settings'
  },
  {
    id: 'fullscreen',
    label: 'Toggle fullscreen',
    hint: 'Switch between windowed and fullscreen modes',
    keywords: ['fullscreen', 'window', 'display', 'screen'],
    icon: 'fullscreen'
  },
  {
    id: 'roadmap',
    label: 'Build sequence',
    hint: 'See what is online now and what comes next',
    keywords: ['roadmap', 'help', 'phases', 'plan', 'next'],
    icon: 'map'
  },
  {
    id: 'diagnostics',
    label: 'Copy diagnostics',
    hint: 'Copy a credential-free support report',
    keywords: ['diagnostics', 'support', 'report', 'copy'],
    icon: 'copy'
  },
  {
    id: 'logs',
    label: 'Open logs',
    hint: 'Inspect the application log folder',
    keywords: ['logs', 'log', 'errors', 'folder'],
    icon: 'terminal'
  },
  {
    id: 'data',
    label: 'Open data folder',
    hint: 'Settings and local application data',
    keywords: ['data', 'folder', 'storage', 'settings'],
    icon: 'folder'
  }
]
