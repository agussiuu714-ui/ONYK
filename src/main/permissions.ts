/**
 * Session-scoped permission broker. Microphone access is granted only after an
 * explicit renderer request, and is revoked when voice is disarmed or the app
 * quits. Nothing is persisted, so a fresh launch always starts closed.
 */
export class PermissionBroker {
  private microphoneAllowed = false

  setMicrophoneConsent(allowed: boolean): boolean {
    this.microphoneAllowed = allowed
    return this.microphoneAllowed
  }

  isMicrophoneAllowed(): boolean {
    return this.microphoneAllowed
  }

  revokeAll(): void {
    this.microphoneAllowed = false
  }
}
