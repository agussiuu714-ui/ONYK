import { describe, expect, it } from 'vitest'
import { detectWakePhrase, parseVoiceCommand } from './voice-commands'

describe('detectWakePhrase', () => {
  it('detects the default wake word and strips it from the command', () => {
    const match = detectWakePhrase('Onyk, buka chat sekarang', 'onyk')

    expect(match.detected).toBe(true)
    expect(match.remainder).toBe('buka chat sekarang')
  })

  it('accepts the common Whisper misspellings of ONYK', () => {
    const match = detectWakePhrase('onik tolong jelaskan status sistem', 'onyk')

    expect(match.detected).toBe(true)
    expect(match.remainder).toBe('tolong jelaskan status sistem')
  })

  it('does not fire on unrelated speech', () => {
    const match = detectWakePhrase('tolong jelaskan cuaca hari ini', 'onyk')

    expect(match.detected).toBe(false)
    expect(match.remainder).toBe('tolong jelaskan cuaca hari ini')
  })

  it('matches a custom multi-word phrase', () => {
    const match = detectWakePhrase('Halo komputer, kirim pesan', 'halo komputer')

    expect(match.detected).toBe(true)
    expect(match.remainder).toBe('kirim pesan')
  })
})

describe('parseVoiceCommand', () => {
  it('recognises Indonesian and English commands', () => {
    expect(parseVoiceCommand('buka chat')).toBe('chat')
    expect(parseVoiceCommand('buka pengaturan')).toBe('settings')
    expect(parseVoiceCommand('stop')).toBe('stop')
    expect(parseVoiceCommand('berhenti bicara')).toBe('stop')
    expect(parseVoiceCommand('matikan suara')).toBe('mute')
    expect(parseVoiceCommand('chat baru')).toBe('new-chat')
    expect(parseVoiceCommand('layar penuh')).toBe('fullscreen')
  })

  it('returns null for a normal question', () => {
    expect(parseVoiceCommand('jelaskan arsitektur keamanan ONYK')).toBeNull()
    expect(parseVoiceCommand('')).toBeNull()
  })
})
