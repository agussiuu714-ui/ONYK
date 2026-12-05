import type { Session, WebContents } from 'electron'
import { developmentCsp, PRODUCTION_CSP } from '../shared/csp'

export interface SessionSecurity {
  isMicrophoneAllowed: () => boolean
  isTrustedWebContents: (id: number) => boolean
  isTrustedUrl: (url: string) => boolean
}

/**
 * The default posture is still deny-everything. Microphone access is the only
 * exception, and only for the ONYK renderer after the user explicitly arms it
 * through the voice consent flow.
 */
export function hardenSession(
  target: Session,
  isDev: boolean,
  rendererUrl: string | undefined,
  security: SessionSecurity
): void {
  const csp = isDev && rendererUrl ? developmentCsp(rendererUrl) : PRODUCTION_CSP

  const microphoneRequestAllowed = (
    contents: WebContents | null,
    permission: string,
    requestingUrl: string | undefined,
    details?: unknown
  ): boolean => {
    if (permission !== 'media' && permission !== 'microphone') return false
    if (!security.isMicrophoneAllowed()) return false
    if (!contents || contents.isDestroyed()) return false
    if (!security.isTrustedWebContents(contents.id)) return false
    if (!security.isTrustedUrl(requestingUrl ?? contents.getURL())) return false
    return isAudioOnly(details)
  }

  target.setPermissionRequestHandler((contents, permission, callback, details) => {
    callback(
      microphoneRequestAllowed(
        contents,
        permission,
        (details as { requestingUrl?: string } | undefined)?.requestingUrl,
        details
      )
    )
  })

  target.setPermissionCheckHandler((contents, permission, requestingOrigin, details) => {
    return microphoneRequestAllowed(contents, permission, requestingOrigin, details)
  })

  target.setSpellCheckerEnabled(false)
  target.setDisplayMediaRequestHandler((_request, callback) => {
    callback({})
  })

  target.webRequest.onHeadersReceived((details, callback) => {
    const responseHeaders = { ...details.responseHeaders }

    for (const key of Object.keys(responseHeaders)) {
      if (key.toLowerCase() === 'content-security-policy') {
        delete responseHeaders[key]
      }
    }

    responseHeaders['Content-Security-Policy'] = [csp]
    responseHeaders['X-Content-Type-Options'] = ['nosniff']
    callback({ responseHeaders })
  })

  target.on('will-download', (event) => {
    // No implicit downloads. The operator will add a reviewed download flow
    // instead of letting a page write arbitrary files.
    event.preventDefault()
  })
}

function isAudioOnly(details: unknown): boolean {
  const mediaTypes = (details as { mediaTypes?: unknown } | undefined)?.mediaTypes
  if (!Array.isArray(mediaTypes)) return true
  return mediaTypes.includes('audio') && !mediaTypes.includes('video')
}
