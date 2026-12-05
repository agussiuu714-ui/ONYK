export type VoiceCommand =
  | 'chat'
  | 'providers'
  | 'settings'
  | 'status'
  | 'voice'
  | 'new-chat'
  | 'stop'
  | 'mute'
  | 'unmute'
  | 'send'
  | 'fullscreen'
  | null

const WAKE_ALIASES = ['onyk', 'onik', 'onyx', 'onic', 'o nyk']

export interface WakeMatch {
  detected: boolean
  remainder: string
}

/**
 * Whisper often spells a made-up wake word differently. For the default phrase
 * we accept a small alias set; custom phrases must match their own words.
 */
export function detectWakePhrase(text: string, phrase: string): WakeMatch {
  const normalizedPhrase = normalize(phrase)
  if (normalizedPhrase.length === 0) return { detected: false, remainder: text }

  const normalizedText = normalize(text)
  const aliases =
    normalizedPhrase === 'onyk'
      ? WAKE_ALIASES
      : [normalizedPhrase, normalizedPhrase.replace(/\s+/g, '')]

  for (const alias of aliases) {
    const index = normalizedText.indexOf(alias)
    if (index < 0) continue

    // Remove the matched wake words from the original transcript by walking
    // word by word, so the command keeps its original casing and punctuation.
    const words = text.trim().split(/\s+/)
    const aliasWords = alias.split(/\s+/)
    const result: string[] = []
    let removed = false
    for (let wordIndex = 0; wordIndex < words.length; wordIndex += 1) {
      if (!removed && matchesAliasAt(words, wordIndex, aliasWords)) {
        wordIndex += aliasWords.length - 1
        removed = true
        continue
      }
      result.push(words[wordIndex] ?? '')
    }

    return {
      detected: true,
      remainder: result.join(' ').replace(/^[\s,.!?;:—-]+/, '').trim()
    }
  }

  return { detected: false, remainder: text }
}

export function parseVoiceCommand(text: string): VoiceCommand {
  const value = normalize(text)
  if (value.length === 0) return null

  const compact = value.replace(/\s+/g, ' ').trim()

  if (matches(compact, ['stop', 'berhenti', 'hentikan', 'batalkan', 'cancel', 'stop talking', 'berhenti bicara', 'diam'])) {
    return 'stop'
  }
  if (matches(compact, ['new chat', 'chat baru', 'obrolan baru', 'mulai chat baru', 'reset chat', 'mulai obrolan baru'])) {
    return 'new-chat'
  }
  if (matches(compact, ['mute', 'bisu', 'matikan suara', 'senyapkan suara'])) {
    return 'mute'
  }
  if (matches(compact, ['unmute', 'nyalakan suara', 'aktifkan suara', 'buka suara'])) {
    return 'unmute'
  }
  if (matches(compact, ['send', 'kirim', 'kirim pesan', 'kirim sekarang'])) {
    return 'send'
  }
  if (matches(compact, ['provider', 'providers', 'buka provider', 'pengaturan provider', 'model', 'ganti model'])) {
    return 'providers'
  }
  if (matches(compact, ['settings', 'setting', 'pengaturan', 'setelan', 'konfigurasi', 'buka pengaturan'])) {
    return 'settings'
  }
  if (matches(compact, ['status', 'status sistem', 'kondisi sistem', 'cek sistem', 'system status'])) {
    return 'status'
  }
  if (matches(compact, ['voice', 'suara', 'voice link', 'buka voice', 'buka suara', 'kontrol suara'])) {
    return 'voice'
  }
  if (matches(compact, ['fullscreen', 'layar penuh', 'full screen'])) {
    return 'fullscreen'
  }
  if (matches(compact, ['chat', 'buka chat', 'buka obrolan', 'ngobrol', 'neural chat', 'open chat'])) {
    return 'chat'
  }

  return null
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function matches(value: string, options: string[]): boolean {
  return options.some((option) => value === option || value.startsWith(`${option} `))
}

function matchesAliasAt(words: string[], index: number, aliasWords: string[]): boolean {
  if (index + aliasWords.length > words.length) return false
  for (let offset = 0; offset < aliasWords.length; offset += 1) {
    const word = normalize(words[index + offset] ?? '')
    if (word !== aliasWords[offset]) return false
  }
  return true
}
