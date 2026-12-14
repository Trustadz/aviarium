/**
 * One documented location for every balancing value in the Nonogram difficulty
 * system. The research specification's initial values live here; the grading
 * algorithm version identifies the exact set so stored ratings can be compared
 * after a future rebalance.
 *
 * The game exposes five user-facing difficulty levels. The solver keeps a
 * separate technique-tier scale: tiers 1-4 are single-line reasoning and tier 5
 * (bounded contradiction) is disabled. The technique floor compares a puzzle's
 * required tier with difficulty levels, so the two scales are deliberately
 * distinct: difficulty 4 can require tier 4, while difficulty 5 can be reached
 * with tier-4 reasoning plus a hard score.
 */
export const difficultyLabels = ['Easy', 'Medium', 'Hard', 'Extreme', 'Genius'] as const
export type DifficultyLabel = (typeof difficultyLabels)[number]
export type DifficultyLevel = 1 | 2 | 3 | 4 | 5
export type TechniqueTier = 1 | 2 | 3 | 4 | 5

export function difficultyLevelFor(label: string): DifficultyLevel | undefined {
  const index = difficultyLabels.indexOf(label as DifficultyLabel)
  return index < 0 ? undefined : (index + 1) as DifficultyLevel
}

export function difficultyLabelFor(level: number): DifficultyLabel | undefined {
  return difficultyLabels[level - 1]
}

/** Names used in deduction traces and diagnostics. */
export const techniqueTierNames: Readonly<Record<TechniqueTier, string>> = {
  1: 'immediate',
  2: 'overlap',
  3: 'block',
  4: 'consensus',
  5: 'contradiction',
}

export interface DifficultyConfig {
  /** Percentage contribution of each normalized component. */
  techniqueWeight: number
  dependencyWeight: number
  bottleneckWeight: number
  initialScarcityWeight: number
  advancedWeight: number
  gridSizeWeight: number
  /** Productive waves needed for the dependency component to reach 1. */
  dependencyNormalizationMaximum: number
  /** A wave is a bottleneck when its productive-line ratio is at most this. */
  bottleneckProductiveLineThreshold: number
  /** Late-wave cleanup is excluded until at least this share is unknown. */
  bottleneckMinimumRemainingRatio: number
  /** Grid-size normalization uses these cell counts. */
  gridSizeNormalizationMinimum: number
  gridSizeNormalizationMaximum: number
  /** Highest technique tier a human-style solve may use (4, or 5 if enabled). */
  maximumAllowedTechniqueTier: TechniqueTier
  /** Bounded contradiction reasoning; off by default. */
  allowMultiLineReasoning: boolean
  maximumContradictionPropagationWaves: number
  enforceTechniqueFloor: boolean
  /** Inclusive lower bounds for base difficulty 2, 3, 4 and 5. */
  difficultyThresholds: readonly [number, number, number, number]
  /** Reference frame for future calibration reports. */
  minimumReferenceGridArea: number
  maximumReferenceGridArea: number
  /** Deterministic safety limit for the human-style solve. */
  maximumWaves: number
}

export const defaultDifficultyConfig: DifficultyConfig = {
  techniqueWeight: 30,
  dependencyWeight: 25,
  bottleneckWeight: 20,
  initialScarcityWeight: 15,
  advancedWeight: 5,
  gridSizeWeight: 5,
  dependencyNormalizationMaximum: 12,
  bottleneckProductiveLineThreshold: 0.10,
  bottleneckMinimumRemainingRatio: 0.10,
  gridSizeNormalizationMinimum: 25,
  gridSizeNormalizationMaximum: 225,
  maximumAllowedTechniqueTier: 4,
  allowMultiLineReasoning: false,
  maximumContradictionPropagationWaves: 6,
  enforceTechniqueFloor: true,
  difficultyThresholds: [20, 40, 60, 80],
  minimumReferenceGridArea: 25,
  maximumReferenceGridArea: 900,
  maximumWaves: 2_000,
}

export const gradingAlgorithmVersion = 1

export function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, value))
}
