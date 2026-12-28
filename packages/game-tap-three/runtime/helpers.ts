import type { RuntimeInit } from '../../cartridge-runtime/src/index.js'
import {
  createTapThreeAttempt, quickTapThree, seedSchema, tapThreeId, tapThreeSaveSchema,
  type TapThreeLevel, type TapThreeSave,
} from '../src/contracts.js'

export type { TapThreeLevel, TapThreeSave } from '../src/contracts.js'

export function translator(init: RuntimeInit) {
  return (message: string, values?: Record<string, string | number>) => {
    const template = init.platformLabels[message] ?? init.locales[init.locale]?.[message] ??
      init.locales[init.defaultLocale]?.[message] ?? message
    return template.replace(/\{(\w+)\}/g, (match, key: string) =>
      values && values[key] !== undefined ? String(values[key]) : match)
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/** Quick Play has no options and no user-facing seed code. */
export function prepareSeedLevel(init: RuntimeInit): TapThreeLevel {
  const input = init.seedInput ?? {}
  if (input.code !== undefined && input.code !== '') throw new Error('seed_invalid')
  if (input.version !== undefined && input.version !== 1) throw new Error('seed_unsupported-version')
  const board = input.board ?? {}
  if (!isRecord(board) || Object.keys(board).length) throw new Error('seed_invalid_options')
  const seed = typeof input.seed === 'string' && input.seed.length ? input.seed : crypto.randomUUID()
  if (!seedSchema.safeParse(seed).success) throw new Error('seed_invalid_options')
  return quickTapThree(seed)
}

export function prepareLevel(init: RuntimeInit): TapThreeLevel {
  if (init.level !== undefined && init.level !== null) return init.level as TapThreeLevel
  if (init.mode === 'seed-review') return prepareSeedLevel(init)
  throw new Error('level_missing')
}

export function prepareInitialSave(init: RuntimeInit, level: TapThreeLevel): TapThreeSave {
  if (init.initialState === undefined) return createTapThreeAttempt(level, init.playOptions)
  const parsed = tapThreeSaveSchema.parse(init.initialState)
  if (parsed.game !== tapThreeId || parsed.level !== level.id || parsed.levelRevision !== level.revision ||
      parsed.ruleset !== level.ruleset) throw new Error('save_level_mismatch')
  return parsed
}

