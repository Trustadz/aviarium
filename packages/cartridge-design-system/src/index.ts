/**
 * Platform-supplied shared design-system primitives.
 *
 * This package is game-agnostic and framework-free. It is bundled into each
 * cartridge runtime and also provides the same control styles to the platform
 * top bar. Colours come from the current game's validated theme tokens; the
 * design system standardizes shape, type, spacing, states and touch targets.
 */
export const designSystemVersion = 1

/**
 * Platform-owned standard vocabulary the runtime may render. The platform
 * resolves these per locale and passes the result in the runtime handshake;
 * game-owned labels come from the cartridge locale resources.
 */
export const standardPlatformLabelKeys = [
  'Back', 'Close', 'Copied', 'Loading…', 'Pause', 'Resume', 'Game paused', 'Resume game',
  'Time', 'Moves', 'Undos', 'Undo', 'Undo move', 'Reset', 'Puzzle status', 'Eggs home', 'Move',
  'Movement', 'Move up', 'Move down', 'Move left', 'Move right', 'Sokoban board',
  'Daily challenge', 'Quick Play', 'Share', 'Share seed', 'Puzzle solved!',
  'Easy', 'Medium', 'Hard', 'Extreme', 'Genius',
  'row {row}, column {column}',
  'Player at row {row}, column {column}. Eggs: {eggs}. Nests: {nests}.',
  '{mode} · {difficulty} · {width} × {height}',
  '{home} of {count} eggs in nests.',
  '{moves} moves, {pushes} pushes.',
] as const
export type StandardPlatformLabelKey = typeof standardPlatformLabelKeys[number]

export const designSystemClassName = 'cds'

/** Read a platform label passed through the runtime handshake, without raw-key prose. */
export function platformLabel(labels: Readonly<Record<string, string>>, key: StandardPlatformLabelKey | string): string {
  const value = labels[key]
  return typeof value === 'string' && value ? value : key
}
