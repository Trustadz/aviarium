import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import type { RuntimeInit } from '../../../packages/cartridge-runtime/src/index.js'

export type PreparationSeedInput = NonNullable<RuntimeInit['seedInput']>

/** One request to obtain a playable level. An approved level never enters the runtime. */
export interface LevelPreparationRequest {
  /** Existing approved level data, such as a pack, challenge or stored-seed board. */
  level?: GameLevel
  /** Seed/options for generation inside the isolated runtime. */
  seedInput?: PreparationSeedInput
}

export type LevelPreparationPlan =
  | { kind: 'ready'; level: GameLevel }
  | { kind: 'runtime'; seedInput: PreparationSeedInput }

/**
 * The generic preparation decision. Existing approved data is used directly;
 * only missing levels are generated inside the isolated runtime.
 */
export function levelPreparationPlan(request: LevelPreparationRequest): LevelPreparationPlan {
  if (request.level) return { kind: 'ready', level: request.level }
  return { kind: 'runtime', seedInput: { ...(request.seedInput ?? {}) } }
}

/** Validate the standard GameLevel envelope before the platform creates an attempt. */
export function preparedLevel(value: unknown, gameId?: string): GameLevel | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const level = value as Record<string, unknown>
  if (typeof level.id !== 'string' || !level.id.trim()) return undefined
  if (typeof level.title !== 'string') return undefined
  if (!Number.isInteger(level.revision) || (level.revision as number) < 1) return undefined
  if (!Number.isInteger(level.ruleset) || (level.ruleset as number) < 1) return undefined
  if (!['Built-in', 'Generated', 'Creator', 'Challenge'].includes(level.source as string)) return undefined
  if (level.game !== undefined && typeof level.game !== 'string') return undefined
  if (gameId !== undefined) {
    if (level.game !== undefined && level.game !== gameId) return undefined
    return { ...value, game: gameId } as GameLevel
  }
  return value as GameLevel
}

/** Filter profile preferences down to values the runtime protocol can carry. */
export function runtimePreferences(
  preferences: Record<string, unknown>,
): Record<string, string | number | boolean | null> {
  return Object.fromEntries(Object.entries(preferences).filter(([, value]) =>
    value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')) as
    Record<string, string | number | boolean | null>
}
