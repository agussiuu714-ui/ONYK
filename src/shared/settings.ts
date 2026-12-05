import { z } from 'zod'
import { PROVIDER_IDS } from './ai'

export const SETTINGS_VERSION = 3

export const ACCENTS = ['cyan', 'azure', 'violet'] as const
export type Accent = (typeof ACCENTS)[number]

export const ACCENT_LABELS: Record<Accent, string> = {
  cyan: 'Cyan Pulse',
  azure: 'Electric Blue',
  violet: 'Ion Violet'
}

const appearanceSchema = z.object({
  accent: z.enum(ACCENTS).default('cyan'),
  reducedMotion: z.boolean().default(false),
  bootSequence: z.boolean().default(true)
})

const windowSchema = z.object({
  alwaysOnTop: z.boolean().default(false)
})

const startupSchema = z.object({
  launchAtLogin: z.boolean().default(false)
})

const endpoint = (fallback: string, label: string) =>
  z
    .string()
    .trim()
    .url(`Enter a valid ${label} URL`)
    .refine((value) => /^https?:\/\//i.test(value), `Use an http:// or https:// ${label} URL`)
    .default(fallback)

export const WHISPER_MODELS = ['tiny', 'base', 'small'] as const
export type WhisperModel = (typeof WHISPER_MODELS)[number]

export const WHISPER_MODEL_LABELS: Record<WhisperModel, string> = {
  tiny: 'Whisper Tiny — fastest, lighter Indonesian accuracy',
  base: 'Whisper Base — balanced speed and Indonesian accuracy',
  small: 'Whisper Small — best Indonesian accuracy, slower on CPU'
}

export const VOICE_LANGUAGES = ['indonesian', 'english', 'auto'] as const
export type VoiceLanguage = (typeof VOICE_LANGUAGES)[number]

const voiceSchema = z.object({
  enabled: z.boolean().default(false),
  wakeWord: z.boolean().default(false),
  wakePhrase: z.string().trim().min(2).max(48).default('onyk'),
  autoSpeak: z.boolean().default(true),
  autoSend: z.boolean().default(true),
  voiceURI: z.string().trim().max(400).default(''),
  rate: z.number().min(0.5).max(2).default(1),
  pitch: z.number().min(0.5).max(1.8).default(1.05),
  volume: z.number().min(0).max(1).default(1),
  whisperModel: z.enum(WHISPER_MODELS).default('base'),
  language: z.enum(VOICE_LANGUAGES).default('indonesian')
})

const aiSchema = z.object({
  activeProviderId: z.enum(PROVIDER_IDS).default('ollama'),
  ollamaBaseUrl: endpoint('http://127.0.0.1:11434', 'Ollama'),
  ollamaModel: z.string().trim().min(1).max(160).default('llama3.2'),
  deepseekBaseUrl: endpoint('https://api.deepseek.com', 'DeepSeek'),
  deepseekModel: z.string().trim().min(1).max(160).default('deepseek-chat'),
  compatibleName: z.string().trim().min(1).max(60).default('OpenAI-compatible'),
  compatibleBaseUrl: endpoint('https://api.openai.com/v1', 'provider'),
  compatibleModel: z.string().trim().min(1).max(160).default('gpt-4o-mini'),
  temperature: z.number().min(0).max(2).default(0.7),
  maxTokens: z.number().int().min(128).max(32768).default(2048)
})

export const settingsSchema = z.object({
  version: z.literal(SETTINGS_VERSION).default(SETTINGS_VERSION),
  appearance: appearanceSchema.default({
    accent: 'cyan',
    reducedMotion: false,
    bootSequence: true
  }),
  window: windowSchema.default({ alwaysOnTop: false }),
  startup: startupSchema.default({ launchAtLogin: false }),
  ai: aiSchema.default(aiSchema.parse({})),
  voice: voiceSchema.default(voiceSchema.parse({}))
})

export type Settings = z.infer<typeof settingsSchema>
export type SettingsPatch = {
  appearance?: Partial<Settings['appearance']>
  window?: Partial<Settings['window']>
  startup?: Partial<Settings['startup']>
  ai?: Partial<Settings['ai']>
  voice?: Partial<Settings['voice']>
}

export const DEFAULT_SETTINGS: Settings = settingsSchema.parse({})

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

/** Merge only known, plain-object fields. Arrays and primitives are replaced. */
export function mergeSettings(base: Settings, patch: unknown): Settings {
  if (!isPlainObject(patch)) {
    throw new Error('Settings update must be an object')
  }

  const merged = {
    version: base.version,
    appearance: mergeSection(base.appearance, patch.appearance),
    window: mergeSection(base.window, patch.window),
    startup: mergeSection(base.startup, patch.startup),
    ai: mergeSection(base.ai, patch.ai),
    voice: mergeSection(base.voice, patch.voice)
  }

  return settingsSchema.parse(merged)
}

export function parseSettings(raw: unknown): { settings: Settings; recovered: boolean } {
  if (!isPlainObject(raw)) {
    return { settings: DEFAULT_SETTINGS, recovered: true }
  }

  const result = settingsSchema.safeParse(raw)
  if (result.success) {
    return { settings: result.data, recovered: false }
  }

  // A partial but recognizable file is worth salvaging: unknown keys are
  // stripped and missing sections fall back to defaults.
  const salvaged = settingsSchema.safeParse({
    ...DEFAULT_SETTINGS,
    ...raw,
    version: SETTINGS_VERSION
  })

  if (salvaged.success) {
    return { settings: salvaged.data, recovered: false }
  }

  return { settings: DEFAULT_SETTINGS, recovered: true }
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function mergeSection<T extends object>(base: T, patch: unknown): T {
  if (!isPlainObject(patch)) {
    return base
  }

  const next = { ...base } as Record<string, unknown>
  for (const [key, value] of Object.entries(patch)) {
    if (FORBIDDEN_KEYS.has(key) || value === undefined) {
      continue
    }
    next[key] = value
  }
  return next as T
}
