import type { LogicalStep } from '../src/logic.js'

export type RuntimeTranslate = (message: string, values?: Record<string, string | number>) => string

const techniques: Partial<Record<LogicalStep['id'], string>> = {
  'open-singles': 'Last empty cell', 'hidden-single': 'Hidden single', 'naked-single': 'Naked single',
  'pointing-elimination': 'Locked candidates', 'naked-pair': 'Naked Pair', 'x-wing': 'X-Wing',
  'hidden-pair': 'Hidden Pair', 'hidden-groups': 'Hidden Groups', 'naked-triple': 'Naked Triplet',
  'naked-quad': 'Naked Quadruple', swordfish: 'Swordfish', skyscraper: 'Skyscraper',
  'two-string-kite': 'Two-String-Kite', crane: 'Crane', 'y-wing': 'Y-Wing', 'w-wing': 'W-Wing',
  'xyz-wing': 'XYZ-Wing', 'simple-colouring': 'Simple Colouring', 'empty-rectangle': 'Empty Rectangle',
  'finned-x-wing': 'Finned X-Wing', 'wxyz-wing': 'WXYZ-Wing', 'finned-swordfish': 'Finned Swordfish',
  jellyfish: 'Jellyfish', 'finned-jellyfish': 'Finned Jellyfish', 'x-chain': 'X-Chain', 'xy-chain': 'XY-Chain',
  '3d-medusa': '3D-Medusa', aic: 'AIC',
}

export function technique(t: RuntimeTranslate, step: LogicalStep) {
  const message = techniques[step.id]
  return message ? t(message) : step.label
}

export function stepExplanation(t: RuntimeTranslate, step: LogicalStep) {
  return step.diagonal ? t('Find a digit that can fit in only one cell of a diagonal.')
    : step.id === 'hidden-single' ? t('Find a digit that can fit in only one cell of a row, column, or box.')
      : step.id === 'naked-single' || step.id === 'open-singles' ? t('Find an empty cell with just one possible digit.')
        : step.type === 'elimination' ? t('Find the pattern to identify which candidates it rules out.')
          : undefined
}

export const hintErrorTitles = {
  conflict: 'Resolve the conflict',
  unsolvable: 'No solution from here',
  none: 'No hint available',
} as const
