import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SETTINGS,
  mergeSettings,
  parseSettings,
  SETTINGS_VERSION
} from './settings'

describe('settings defaults', () => {
  it('creates a complete default object from an empty file', () => {
    const parsed = parseSettings({})

    expect(parsed.recovered).toBe(false)
    expect(parsed.settings.version).toBe(SETTINGS_VERSION)
    expect(parsed.settings.appearance).toEqual({
      accent: 'cyan',
      reducedMotion: false,
      bootSequence: true
    })
    expect(parsed.settings.ai.ollamaBaseUrl).toBe('http://127.0.0.1:11434')
    expect(parsed.settings.voice).toMatchObject({
      enabled: false,
      wakeWord: false,
      wakePhrase: 'onyk',
      autoSpeak: true,
      autoSend: true,
      whisperModel: 'base',
      language: 'indonesian'
    })
  })

  it('salvages a partial but valid file', () => {
    const parsed = parseSettings({
      appearance: { accent: 'violet' },
      window: { alwaysOnTop: true }
    })

    expect(parsed.recovered).toBe(false)
    expect(parsed.settings.appearance.accent).toBe('violet')
    expect(parsed.settings.appearance.bootSequence).toBe(true)
    expect(parsed.settings.window.alwaysOnTop).toBe(true)
  })

  it('falls back to defaults when a known field is invalid', () => {
    const parsed = parseSettings({
      appearance: { accent: 'pink' },
      ai: { ollamaBaseUrl: 'not-a-url' }
    })

    expect(parsed.recovered).toBe(true)
    expect(parsed.settings).toEqual(DEFAULT_SETTINGS)
  })
})

describe('mergeSettings', () => {
  it('merges only known sections and drops unknown keys', () => {
    const next = mergeSettings(DEFAULT_SETTINGS, {
      appearance: { accent: 'azure' },
      ai: { ollamaBaseUrl: 'http://localhost:11434/' },
      unknownSection: { enabled: true }
    })

    expect(next.appearance.accent).toBe('azure')
    expect(next.appearance.reducedMotion).toBe(false)
    expect(next.ai.ollamaBaseUrl).toBe('http://localhost:11434/')
    expect(next).not.toHaveProperty('unknownSection')
  })

  it('merges voice settings without dropping other voice fields', () => {
    const next = mergeSettings(DEFAULT_SETTINGS, {
      voice: { autoSpeak: false, wakePhrase: 'halo onyk' }
    })

    expect(next.voice.autoSpeak).toBe(false)
    expect(next.voice.wakePhrase).toBe('halo onyk')
    expect(next.voice.whisperModel).toBe('base')
    expect(next.voice.language).toBe('indonesian')
  })

  it('ignores prototype-polluting keys', () => {
    const patch = JSON.parse(
      '{"appearance":{"__proto__":{"polluted":true},"accent":"azure"}}'
    ) as unknown
    const next = mergeSettings(DEFAULT_SETTINGS, patch)

    expect(next.appearance.accent).toBe('azure')
    expect((next.appearance as Record<string, unknown>).polluted).toBeUndefined()
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('rejects a non-object patch', () => {
    expect(() => mergeSettings(DEFAULT_SETTINGS, 'bad')).toThrow()
    expect(() => mergeSettings(DEFAULT_SETTINGS, null)).toThrow()
  })
})
