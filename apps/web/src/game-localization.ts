import type { GeneratedCartridge } from '../../../packages/cartridge-sdk/src/manifest.js'

/** Namespaced message identity for one game's locale resources. */
export function gameMessageId(gameId: string, key: string) {
  return '@game:' + gameId + ':' + key
}

/** Build locale-scoped message dictionaries without cross-game key collisions. */
export function gameLocaleMessages(entries: readonly GeneratedCartridge[], locale: string) {
  const result: Record<string, string> = {}
  for (const entry of entries) {
    const resources = (entry.locales as Record<string, Record<string, string> | undefined>)[locale] ?? {}
    for (const [key, value] of Object.entries(resources))
      result[gameMessageId(entry.manifest.id, key)] = value
  }
  return result
}
