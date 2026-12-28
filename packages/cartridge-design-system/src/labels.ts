/**
 * Platform-owned standard vocabulary the runtime may render. The platform
 * resolves these per locale and passes the result in the runtime handshake;
 * game-owned labels come from the cartridge locale resources.
 */
// 'Undo move' and the fixed 'of 3' hint stage label are retained only so
// previously downloaded packages can still render their older controls. New
// gameplay controls use 'Undo'; the platform hint panel formats any stage count.
export const standardPlatformLabelKeys = [
  'Back', 'Close', 'Copied', 'Loading…', 'Pause', 'Resume', 'Game paused', 'Resume game',
  'Time', 'Score', 'Best', 'Moves', 'Undos', 'Undo', 'Undo move', 'Reset', 'Move',
  'Movement', 'Move up', 'Move down', 'Move left', 'Move right',
  'Daily challenge', 'Quick Play', 'Share', 'Share seed', 'Puzzle solved!', 'Practice controls',
  'Easy', 'Medium', 'Hard', 'Extreme', 'Genius',
  'row {row}, column {column}',
  '{mode} · {difficulty} · {width} × {height}',
  'Hint', 'Hint · Step {step} of 3', 'Hint, step {step} of 3', 'Hint, step {step} of {steps}', 'Hint available in {count}s',
  'Close hint', 'Previous hint stage', 'Next hint stage', 'Reveal next hint stage',
  'Hints used', 'Hints used: {count}', 'No hints used',
  'Hints are shown on the leaderboard but never change your rank.',
  'Show me where', 'Reveal the deduction', 'Done', 'The deduction',
  'No hint available', 'Resolve the conflict', 'Lives left',
  'Hints', 'Notes', 'Auto notes', 'Erase', 'Redo', 'Reset example', 'The forced squares', 'Classic', 'Color',
  'Row {row}, column {column}, {value}', 'empty', 'Daily challenge completed',
] as const
export type StandardPlatformLabelKey = typeof standardPlatformLabelKeys[number]

export const designSystemClassName = 'cds'

/** Read a platform label passed through the runtime handshake, without raw-key prose. */
export function platformLabel(labels: Readonly<Record<string, string>>, key: StandardPlatformLabelKey | string): string {
  const value = labels[key]
  return typeof value === 'string' && value ? value : key
}

/** Substitute the named runtime values into a platform label template. */
export function formatPlatformLabel(labels: Readonly<Record<string, string>>,
  key: StandardPlatformLabelKey | string, values?: Readonly<Record<string, string | number>>) {
  return platformLabel(labels, key).replace(/\{(\w+)\}/g, (match, name: string) =>
    values && values[name] !== undefined ? String(values[name]) : match)
}
