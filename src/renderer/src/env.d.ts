/// <reference types="vite/client" />
import type { OnykApi } from '@shared/types'

declare global {
  interface Window {
    onyk: OnykApi
  }
}

export {}
