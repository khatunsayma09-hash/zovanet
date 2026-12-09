import { useEffect } from 'react'

import { startPwa } from '@/lib/zova/pwa'

/** Mounted once in the root document to enable install + offline support. */
export function PwaBoot() {
  useEffect(() => startPwa(), [])
  return null
}
