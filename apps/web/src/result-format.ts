import type { GameResultFormat } from '../../../packages/game-sdk/src/game.js'

/** Aviarium's display formatting for the raw numbers a game submits. */
export function formatResultValue(value: number, format: GameResultFormat, locale?: string) {
  if (format === 'time') {
    const seconds = Math.floor(Math.max(0, value) / 1000)
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  }
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(Math.max(0, value))
}
