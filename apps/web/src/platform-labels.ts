import { useMemo } from 'react'
import { standardPlatformLabelKeys } from '../../../packages/cartridge-design-system/src/index.js'
import { useT, type Translate } from './i18n.js'
import type { Message } from './messages.js'

/** Resolve the shared platform vocabulary for one runtime handshake. */
export function platformLabelsFor(t: Translate): Record<string, string> {
  return Object.fromEntries(standardPlatformLabelKeys.map(key => {
    // Runtime labels are templates: the runtime substitutes its own values.
    // Formatting a placeholder message here would need values and leave the
    // runtime with prose instead of the template.
    const values = Object.fromEntries([...key.matchAll(/\{(\w+)\}/g)]
      .map(([placeholder, name]) => [name!, placeholder]))
    return [key, t(key as Message, values)]
  }))
}

export function usePlatformLabels() {
  const t = useT()
  return useMemo(() => platformLabelsFor(t), [t])
}
