import type { PixelColor } from '../../../packages/nonograms/src/colors.js'
import type { Translate } from './i18n.js'
import type { Message } from './messages.js'

/** Localized names for the fixed Color Nonogram palette. */
export const colorMessages: Readonly<Record<PixelColor, Message>> = {
  blue: 'Blue', orange: 'Orange', green: 'Green', red: 'Red',
  yellow: 'Yellow', purple: 'Purple', teal: 'Teal', brown: 'Brown',
}

export function colorName(t: Translate, color: PixelColor) {
  return t(colorMessages[color])
}
