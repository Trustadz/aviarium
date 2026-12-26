import type { RuntimeInit } from '../../cartridge-runtime/src/index.js'
import type { PresentationFacts } from '../../game-sdk/src/presentation.js'
import {
  createTwenty48Attempt, quickPlayVersion, quickTwenty48, seedSchema, twenty48Id, twenty48SaveSchema,
  type Twenty48Level, type Twenty48Save,
} from '../src/contracts.js'

export type { Twenty48Level, Twenty48Save } from '../src/contracts.js'

export function translator(init: RuntimeInit) {
  return (message: string, values?: Record<string, string | number>) => {
    const template = init.platformLabels[message] ?? init.locales[init.locale]?.[message] ??
      init.locales[init.defaultLocale]?.[message] ?? message
    return formatTemplate(template, values, init.locale)
  }
}

/** Format the simple ICU plural forms used by game-owned copy, then placeholders. */
export function formatTemplate(template: string, values: Record<string, string | number> | undefined, locale: string) {
  let result = ''
  let index = 0
  while (index < template.length) {
    const open = template.indexOf('{', index)
    if (open < 0) { result += template.slice(index); break }
    result += template.slice(index, open)
    let depth = 1
    let cursor = open + 1
    while (cursor < template.length && depth > 0) {
      if (template[cursor] === '{') depth++
      else if (template[cursor] === '}') depth--
      cursor++
    }
    if (depth !== 0) { result += template.slice(open); break }
    const inner = template.slice(open + 1, cursor - 1)
    const plural = /^(\w+)\s*,\s*plural\s*,(.*)$/s.exec(inner)
    if (plural && values && typeof values[plural[1]!] === 'number') {
      const count = values[plural[1]!] as number
      const branches = new Map<string, string>()
      for (const match of plural[2]!.matchAll(/(=\d+|zero|one|two|few|many|other)\s*\{([^{}]*)\}/g))
        branches.set(match[1]!, match[2]!)
      const category = new Intl.PluralRules(locale).select(count)
      const branch = branches.get('=' + count) ?? branches.get(category) ?? branches.get('other') ?? ''
      result += branch.replace(/#/g, String(count))
    } else if (values && values[inner] !== undefined) {
      result += String(values[inner])
    } else {
      result += template.slice(open, cursor)
    }
    index = cursor
  }
  return result
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function invalidSeedOptions(): never {
  throw new Error('seed_invalid_options')
}

/** Prepare the internal Quick Play seed. 2048 has no user-facing seed code. */
export function prepareSeedLevel(init: RuntimeInit): Twenty48Level {
  const input = init.seedInput ?? {}
  if (input.code !== undefined && input.code !== '') throw new Error('seed_invalid')
  if (input.version !== undefined && input.version !== quickPlayVersion) throw new Error('seed_unsupported-version')
  const board = input.board ?? {}
  if (!isRecord(board) || Object.keys(board).length) return invalidSeedOptions()
  const seed = typeof input.seed === 'string' && input.seed.length ? input.seed : crypto.randomUUID()
  if (!seedSchema.safeParse(seed).success) return invalidSeedOptions()
  return quickTwenty48(seed, quickPlayVersion)
}

export function prepareLevel(init: RuntimeInit): Twenty48Level {
  if (init.level !== undefined && init.level !== null) return init.level as Twenty48Level
  if (init.mode === 'seed-review') return prepareSeedLevel(init)
  throw new Error('level_missing')
}

export function prepareInitialSave(init: RuntimeInit, level: Twenty48Level): Twenty48Save {
  if (init.initialState === undefined) return createTwenty48Attempt(level, init.playOptions)
  const parsed = twenty48SaveSchema.parse(init.initialState)
  if (parsed.game !== twenty48Id || parsed.level !== level.id || parsed.levelRevision !== level.revision ||
      parsed.ruleset !== level.ruleset) throw new Error('save_level_mismatch')
  return parsed
}

/** New game creates a new random seed while the internal generator stays deterministic. */
export function newGameLevel(_init: RuntimeInit, _level: Twenty48Level): Twenty48Level {
  return quickTwenty48(crypto.randomUUID(), quickPlayVersion)
}

/** Completion facts rendered by shared leaderboard tags, separate from the save. */
export function presentationFacts(save: Twenty48Save): PresentationFacts {
  const facts: PresentationFacts['facts'] = []
  if (save.reached2048At !== undefined) facts.push({ key: 'reached2048', value: '2048', format: 'text' })
  facts.push({ key: 'moves', value: save.moves.length, format: 'number' })
  return { version: 1, facts }
}

export function displayTime(elapsedMs: number) {
  const seconds = Math.floor(elapsedMs / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export type RuntimeTranslate = (message: string, values?: Record<string, string | number>) => string
