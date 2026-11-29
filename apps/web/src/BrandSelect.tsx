import { ChevronDown } from 'lucide-react'
import type { SelectHTMLAttributes } from 'react'

/**
 * One consistent select treatment for the whole app. The native element stays
 * in place so labels, forms, keyboard behavior and mobile pickers keep working;
 * the wrapper supplies the game-themed surface and chevron.
 */
export function BrandSelect({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <span className={'brand-select' + (className ? ' ' + className : '')}>
    <select {...props} className="brand-select-native">{children}</select>
    <ChevronDown className="brand-select-chevron" size={18} aria-hidden="true"/>
  </span>
}
