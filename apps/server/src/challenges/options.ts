import {
  challengeChoiceEnabled, type ChallengeGameSelection, type ChallengeOptionChoice, type ChallengeOptionGroup,
  type ChallengeOptionValue,
} from '../../../../packages/game-sdk/src/challenges.js'
import type { ChallengeGameRuntime } from './types.js'

/** One valid choice id per relevant group. */
export type ChallengeGroupCombination = Readonly<Record<string, string>>

export interface ValidChallengeSelection {
  /** Groups whose choices affect generation or cross-group requirements. */
  keys: readonly string[]
  /** At least one valid combination; empty when the selection cannot generate. */
  combinations: readonly ChallengeGroupCombination[]
}

/** Choices enabled for a profile, in declaration order. */
export function challengeChoicesFor(
  game: ChallengeGameRuntime, selection: ChallengeGameSelection, group: ChallengeOptionGroup,
): ChallengeOptionChoice[] {
  const ids = [...new Set((selection.options[group.key] ?? group.defaultEnabled).map(String))]
  const enabled = group.choices.filter(choice => ids.includes(choice.id))
  if (group.mode !== 'single') return enabled
  const first = ids.find(id => enabled.some(choice => choice.id === id))
  return first ? enabled.filter(choice => choice.id === first) : []
}

function relevantKeys(game: ChallengeGameRuntime, selection: ChallengeGameSelection): string[] {
  // Generation groups decide whether the level is valid. Groups with choices
  // that depend on another group also participate, as do their dependencies.
  const relevant = new Set(game.optionGroups
    .filter(group => group.kind === 'generation' || group.choices.some(choice => choice.requires))
    .map(group => group.key))
  let changed = true
  while (changed) {
    changed = false
    for (const group of game.optionGroups) {
      if (!relevant.has(group.key)) continue
      for (const choice of challengeChoicesFor(game, selection, group)) {
        for (const key of Object.keys(choice.requires ?? {})) {
          if (!relevant.has(key)) { relevant.add(key); changed = true }
        }
      }
    }
  }
  return game.optionGroups.map(group => group.key).filter(key => relevant.has(key))
}

/**
 * Resolve the combinations a profile can actually produce. A profile can enable
 * more than one size and difficulty as long as at least one pairing is valid;
 * the scheduler only picks from these combinations.
 */
export function validChallengeSelection(
  game: ChallengeGameRuntime, selection: ChallengeGameSelection,
): ValidChallengeSelection {
  if (game.optionGroups.some(group => challengeChoicesFor(game, selection, group).length === 0))
    return { keys: [], combinations: [] }
  const keys = relevantKeys(game, selection)
  const byKey = new Map(game.optionGroups.map(group => [group.key, group]))
  const combinations: ChallengeGroupCombination[] = []
  function walk(index: number, picked: Record<string, string>) {
    if (index === keys.length) {
      const options: Record<string, ChallengeOptionValue> = {}
      for (const group of game.optionGroups) {
        if (group.kind !== 'generation') continue
        const id = picked[group.key]
        const choice = id ? group.choices.find(item => item.id === id) : undefined
        if (!choice) return
        options[group.key] = choice.value
      }
      for (const [key, id] of Object.entries(picked)) {
        const group = byKey.get(key)
        const choice = group?.choices.find(item => item.id === id)
        if (!choice || !challengeChoiceEnabled(choice, picked)) return
      }
      if (game.validateOptions(options)) combinations.push({ ...picked })
      return
    }
    const group = byKey.get(keys[index]!)!
    for (const choice of challengeChoicesFor(game, selection, group))
      walk(index + 1, { ...picked, [group.key]: choice.id })
  }
  walk(0, {})
  return { keys, combinations }
}
