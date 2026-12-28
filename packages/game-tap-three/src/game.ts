import { z } from 'zod'
import {
  GameRuleError, gameContractVersion, type GameDefinition,
} from '../../game-sdk/src/game.js'
import type { GameLevel } from '../../game-sdk/src/index.js'
import {
  createTapThreeAttempt, quickDescriptor, quickTapThree, seedSchema, tapThreeId,
  tapThreeRulesVersion, tapThreeSaveFormat, tapThreeSaveSchema, tapThreeTarget,
  validateTapThreeAttempt, type TapThreeLevel, type TapThreeSave,
} from './contracts.js'


/**
 * The permanent reference cartridge. It implements only the mandatory
 * platform requirements: pause/resume, test completion, saves, completion
 * reporting, active time, a theme, shared controls and How to Play.
 */
export const tapThreeGame: GameDefinition<TapThreeLevel, TapThreeSave, Record<string, never>, Record<string, never>> = {
  contractVersion: gameContractVersion,
  id: tapThreeId,
  meta: {
    id: tapThreeId,
    title: 'Tap Three',
    description: 'Tap the button three times to complete the game.',
    eReader: false,
    input: ['keyboard', 'pointer', 'touch'],
  },
  scoring: { label: 'Time', format: 'time', lowerIsBetter: true },
  play: {
    save: {
      schema: tapThreeSaveSchema,
      create: (level, context) => createTapThreeAttempt(level, context.playOptions),
      validate: (attempt, level) => {
        validateTapThreeAttempt(attempt)
        if (attempt.game !== tapThreeId || attempt.level !== level.id ||
            attempt.levelRevision !== level.revision || attempt.ruleset !== level.ruleset)
          throw new GameRuleError('tap_three_level_mismatch')
      },
    },
    rules: { schema: z.object({}), defaults: {} as Record<string, never> },
  },
  generation: {
    version: 1,
    quickPlay: quickDescriptor,
    options: {
      schema: z.object({}) as unknown as z.ZodType<Record<string, never>>,
      defaults: {} as Record<string, never>,
      fields: [],
    },
    async generate() {
      return {
        ruleset: tapThreeRulesVersion,
        title: 'Tap Three',
        content: { target: tapThreeTarget },
        generatorVersion: 1,
      }
    },
    materialize: seed => quickTapThree(seed),
    describe(level) {
      if (level.source !== 'Generated' && level.source !== 'Challenge') return undefined
      const seed = seedSchema.safeParse(level.seed)
      if (!seed.success) return undefined
      return { quickPlay: { seed: seed.data, version: level.generatorVersion ?? 1 } }
    },
  },
}

export { tapThreeRulesVersion, tapThreeSaveFormat, tapThreeTarget }
export { GameRuleError }
