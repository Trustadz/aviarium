import { generatedCartridges } from '../../../packages/cartridge-sdk/src/generated.js'
import type { CartridgeLocaleResources, CartridgeManifest } from '../../../packages/cartridge-sdk/src/manifest.js'

/** A package is built for a cartridge whose runtime entry lives in its own package. */
export function cartridgeEntry(gameId: string) {
  return generatedCartridges.find(entry => entry.manifest.id === gameId)
}

export function isRuntimeMigrated(manifest: CartridgeManifest) {
  return manifest.runtime.entry.startsWith('packages/')
}

export function hasCartridgeRuntime(gameId: string) {
  const entry = cartridgeEntry(gameId)
  return Boolean(entry && isRuntimeMigrated(entry.manifest))
}

export function cartridgeManifest(gameId: string): CartridgeManifest | undefined {
  return cartridgeEntry(gameId)?.manifest
}

export function cartridgeLocales(gameId: string): CartridgeLocaleResources {
  return (cartridgeEntry(gameId)?.locales ?? {}) as CartridgeLocaleResources
}
