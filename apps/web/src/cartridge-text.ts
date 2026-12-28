import type { CartridgeLocaleResources, LocalizedText } from '../../../packages/cartridge-sdk/src/manifest.js'
import type { Message } from './messages.js'
import { gameMessageId } from './game-localization.js'


/**
 * Resolve manifest-localized text to the key the platform translation catalog
 * uses. Game-owned strings keep the declaring cartridge's scope, so two games
 * may use the same English key with different translations.
 */
export function gameText(text: LocalizedText, locales: CartridgeLocaleResources, gameId: string): Message {
  if (text.source === 'game') return gameMessageId(gameId, text.key) as Message
  return text.key as Message
}
