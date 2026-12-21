import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import type { GameScoring } from '../../../packages/game-sdk/src/game.js'
import type { GameAttempt } from '../../../packages/game-sdk/src/progress.js'
import { displayTime } from './format-time.js'
import { knownMessage, type Translate } from './i18n.js'
import type { Message } from './messages.js'

/** Platform defaults for a game whose browser implementation is a cartridge runtime. */
export function defaultLevelTitle(t: Translate, level: GameLevel) {
  if (level.source === 'Challenge') return t('Daily challenge')
  return knownMessage(t, level.title)
}

export function defaultResultDetail(scoring: GameScoring, t: Translate, _level: GameLevel | undefined,
  attempt: GameAttempt) {
  return scoring.format === 'time' ? displayTime(attempt.elapsedMs) : undefined
}

export function defaultConnectMessage(): Message {
  return 'Connect to install {game} on this device.'
}

/** Favourite preference key convention for a game without a legacy browser adapter. */
export function defaultFavoriteKey(gameId: string) {
  return 'favorite' + gameId.split(/[-_]/).map(part => part ? part[0]!.toUpperCase() + part.slice(1) : part).join('')
}
