import type { CartridgeLocaleResources, LocalizedText } from '../../../packages/cartridge-sdk/src/manifest.js'
import type { Message } from './messages.js'

/** Resolve manifest-localized text to the key the platform translation catalog uses. */
export function gameText(text: LocalizedText, locales: CartridgeLocaleResources): Message {
  const key = text.source === 'game' ? locales.en?.[text.key] ?? text.key : text.key
  return key as Message
}
