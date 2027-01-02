import { generatedCartridges } from '../../../packages/cartridge-sdk/src/generated.js'
import type { GeneratedCartridge } from '../../../packages/cartridge-sdk/src/manifest.js'
import { apiMessages, type ApiCode } from '../../../packages/game-sdk/src/api-messages.js'
import type { GameRuleError } from '../../../packages/game-sdk/src/game.js'
import { HttpError } from './auth.js'

type GameMessages = Readonly<Record<string, string>>

function englishMessages(gameId: string): GameMessages | undefined {
  const entries: readonly GeneratedCartridge[] = generatedCartridges
  const entry = entries.find(item => item.manifest.id === gameId)
  if (!entry) return undefined
  const locales = entry.locales as Record<string, GameMessages | undefined>
  return locales.en ?? locales[entry.manifest.localization.default]
}

function interpolate(template: string, values: Readonly<Record<string, string>>) {
  return template.replace(/\{(\w+)\}/g, (placeholder, key) => values[key] ?? placeholder)
}

function valuesOf(values: Readonly<Record<string, unknown>> | undefined): Record<string, string> {
  return Object.fromEntries(Object.entries(values ?? {}).map(([key, value]) => [key, String(value)]))
}

/**
 * A validation failure authored by the game. The game owns its code and its
 * localized explanation; the platform owns the 422 envelope and the generic
 * fallback when the game has not supplied a message.
 */
export class GameRuleHttpError extends Error {
  readonly statusCode = 422
  constructor(readonly game: string, readonly code: string, readonly values: Record<string, string>, message: string) {
    super(message)
  }
}

export function gameRuleHttpError(gameId: string, error: GameRuleError): HttpError | GameRuleHttpError {
  const values = valuesOf(error.values)
  // Shared pack, challenge and generation rule codes belong to the platform.
  if (Object.prototype.hasOwnProperty.call(apiMessages, error.code))
    return new HttpError(422, error.code as ApiCode, values)
  const message = englishMessages(gameId)?.[error.code]
  return new GameRuleHttpError(gameId, error.code, values,
    message ? interpolate(message, values) : apiMessages.game_rule_invalid)
}
