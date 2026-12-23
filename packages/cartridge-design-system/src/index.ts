/**
 * Platform-supplied shared design-system primitives.
 *
 * This package is game-agnostic. It is bundled into each cartridge runtime and
 * also provides the same control styles to the platform top bar. Colours come
 * from the current game's validated theme tokens; the design system standardizes
 * shape, type, spacing, states and touch targets.
 */
export { designSystemVersion } from './version.js'
export {
  designSystemClassName, formatPlatformLabel, platformLabel, standardPlatformLabelKeys,
  type StandardPlatformLabelKey,
} from './labels.js'
export {
  formatGameplayScore, formatGameplayTime, GameplayHeader,
  type GameplayHeaderProps,
} from './GameplayHeader.js'
export {
  StrategicHintPanel, StrategicHintTrigger,
  type StrategicHintAction, type StrategicHintPanelProps, type StrategicHintTriggerProps,
} from './StrategicHint.js'
