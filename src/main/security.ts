import type { Session } from 'electron'
import { developmentCsp, PRODUCTION_CSP } from '../shared/csp'

/**
 * Phase 1 grants no browser permissions: no camera, microphone, notifications
 * or location. Voice arrives in a later phase with an explicit consent flow.
 */
export function hardenSession(target: Session, isDev: boolean, rendererUrl?: string): void {
  const csp = isDev && rendererUrl ? developmentCsp(rendererUrl) : PRODUCTION_CSP

  target.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false)
  })
  target.setPermissionCheckHandler(() => false)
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
    // No implicit downloads in Phase 1. The operator will add a reviewed
    // download flow instead of letting a page write arbitrary files.
    event.preventDefault()
  })
}
