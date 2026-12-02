/**
 * Content-Security-Policy used by the packaged application. The dev policy is
 * intentionally looser because Vite injects its HMR client and React preamble.
 */
export const PRODUCTION_CSP = [
  "default-src 'self' file:",
  "script-src 'self' file:",
  "style-src 'self' file: 'unsafe-inline'",
  "img-src 'self' file: data: blob:",
  "font-src 'self' file: data:",
  "media-src 'self' file: blob:",
  "connect-src 'self' file:",
  "object-src 'none'",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'none'"
].join('; ')

/**
 * `frame-ancestors` is ignored when delivered through a meta element and makes
 * Chromium log a console error, so the build-time policy omits it. The main
 * process still sends the complete policy as a response header.
 */
export const PRODUCTION_META_CSP = PRODUCTION_CSP.replace("frame-ancestors 'none'; ", '')

export function developmentCsp(rendererUrl: string): string {
  const origin = safeOrigin(rendererUrl)
  const websocket = origin.replace(/^http/, 'ws')

  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${origin} ${websocket}`,
    "media-src 'self' blob:",
    "object-src 'none'",
    "frame-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'none'"
  ].join('; ')
}

function safeOrigin(value: string): string {
  try {
    return new URL(value).origin
  } catch {
    return 'http://localhost:5173'
  }
}
