import { useCallback, useEffect, useRef, useState } from 'react'
import type { OllamaStatus, SystemStatus } from '@shared/types'

export function useSystemStatus(active: boolean): SystemStatus | null {
  const [status, setStatus] = useState<SystemStatus | null>(null)

  useEffect(() => {
    if (!active) return
    let cancelled = false

    const load = async (): Promise<void> => {
      try {
        const next = await window.onyk.system.getStatus()
        if (!cancelled) setStatus(next)
      } catch {
        // The status rail keeps its last sample if one poll fails.
      }
    }

    void load()
    const timer = window.setInterval(() => {
      if (!document.hidden) void load()
    }, 2500)

    const onVisibility = (): void => {
      if (!document.hidden) void load()
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      cancelled = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [active])

  return status
}

export function useOllamaStatus(
  active: boolean,
  intervalMs = 12_000
): {
  status: OllamaStatus | null
  probing: boolean
  refresh: () => Promise<OllamaStatus | null>
} {
  const [status, setStatus] = useState<OllamaStatus | null>(null)
  const [probing, setProbing] = useState(false)
  const mounted = useRef(true)
  const inFlight = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const refresh = useCallback(async (): Promise<OllamaStatus | null> => {
    if (inFlight.current) return null
    inFlight.current = true
    if (mounted.current) setProbing(true)

    try {
      const next = await window.onyk.system.probeOllama()
      if (mounted.current) setStatus(next)
      return next
    } catch {
      const fallback: OllamaStatus = {
        available: false,
        baseUrl: '',
        models: [],
        checkedAt: Date.now(),
        error: 'Local runtime probe failed'
      }
      if (mounted.current) setStatus(fallback)
      return fallback
    } finally {
      inFlight.current = false
      if (mounted.current) setProbing(false)
    }
  }, [])

  useEffect(() => {
    if (!active) return
    void refresh()
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh()
    }, intervalMs)
    return () => window.clearInterval(timer)
  }, [active, intervalMs, refresh])

  return { status, probing, refresh }
}
