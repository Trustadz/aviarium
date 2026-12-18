import type { RuntimeInit } from '../../cartridge-runtime/src/index.js'
import { formatSeedCode, parseSeedCode } from '../../game-sdk/src/seed-code.js'
import type { PresentationFacts } from '../../game-sdk/src/presentation.js'
import type { SokobanContent } from '../src/board.js'
import {
  createSokobanAttempt, quickSokoban, sokobanGeneratorVersion, sokobanSaveSchema, sokobanTierSchema,
  type SokobanLevel, type SokobanSave,
} from '../src/contracts.js'

export const guideDemoContent: Record<string, SokobanContent> = {
  push: { width: 6, height: 5, rows: ['######', '# *  #', '# @$.#', '#    #', '######'] },
  blocked: { width: 6, height: 5, rows: ['######', '# *  #', '# @$##', '# .  #', '######'] },
  undo: { width: 6, height: 5, rows: ['######', '# *  #', '# @$ #', '#  . #', '######'] },
}

export function translate(init: RuntimeInit, message: string, values?: Record<string, string | number>) {
  const template = init.platformLabels[message] ?? init.locales[init.locale]?.[message] ??
    init.locales[init.defaultLocale]?.[message] ?? message
  return template.replace(/\{(\w+)\}/g, (match, key) =>
    values && values[key] !== undefined ? String(values[key]) : match)
}

export function displayTime(elapsedMs: number) {
  const seconds = Math.floor(elapsedMs / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export function shareCode(init: RuntimeInit, level: SokobanLevel) {
  if (level.source !== 'Generated' && level.source !== 'Challenge') return undefined
  if (!level.seed) return undefined
  const difficulty = sokobanTierSchema.safeParse(level.difficulty)
  if (!difficulty.success) return undefined
  try {
    const options: Record<string, boolean> = {}
    for (const [key, value] of Object.entries(init.playOptions)) {
      if (typeof value === 'boolean') options[key] = value
    }
    return formatSeedCode({
      game: 'sokoban',
      version: level.generatorVersion ?? sokobanGeneratorVersion,
      seed: level.seed,
      board: { difficulty: difficulty.data },
      options,
    })
  } catch {
    return undefined
  }
}

export function presentationFacts(level: SokobanLevel, save: SokobanSave): PresentationFacts {
  return {
    version: 1,
    facts: [
      { key: 'moves', value: save.history.length, format: 'number' },
      { key: 'undos', value: save.undos, format: 'number' },
      ...(level.difficulty ? [{ key: 'difficulty', value: level.difficulty, format: 'text' as const }] : []),
    ],
  }
}

export function prepareLevel(init: RuntimeInit) {
  if (init.mode === 'guide-demo') {
    const demo = guideDemoContent[init.demoId ?? '']
    if (!demo) throw new Error('unknown_guide_demo')
    return {
      id: 'sokoban-guide-' + (init.demoId ?? 'demo'), revision: 1, ruleset: 1,
      title: 'Guide demo', source: 'Generated' as const, content: demo,
    } satisfies SokobanLevel
  }
  if (init.mode === 'seed-review' && !init.seedInput?.code && init.level === undefined)
    throw new Error('seed_review_input_missing')
  if (init.level !== undefined) return init.level as SokobanLevel
  if (init.mode === 'seed-review' && init.seedInput?.code) {
    const parsed = parseSeedCode(init.seedInput.code, 'sokoban', sokobanGeneratorVersion)
    if (!parsed.ok) throw new Error('seed_' + parsed.error)
    const difficulty = sokobanTierSchema.safeParse(parsed.value.board.difficulty)
    if (!difficulty.success) throw new Error('seed_invalid_options')
    return quickSokoban(parsed.value.seed, difficulty.data, parsed.value.version)
  }
  throw new Error('level_missing')
}

export function prepareInitialSave(init: RuntimeInit, level: SokobanLevel): SokobanSave {
  let save: SokobanSave
  if (init.initialState !== undefined) {
    const parsed = sokobanSaveSchema.parse(init.initialState)
    if (parsed.game !== 'sokoban' || parsed.level !== level.id || parsed.levelRevision !== level.revision)
      throw new Error('save_level_mismatch')
    save = parsed
  } else {
    save = createSokobanAttempt(level, init.playOptions)
  }
  if (init.mode !== 'gameplay' && init.mode !== 'review') save = { ...save, completed: false }
  return save
}

export function newGameLevel(level: SokobanLevel) {
  const difficulty = sokobanTierSchema.safeParse(level.difficulty)
  return quickSokoban(crypto.randomUUID(), difficulty.success ? difficulty.data : 'Easy')
}

