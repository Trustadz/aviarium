import { Check, ChevronDown } from 'lucide-react'
import { Children, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState,
  type ChangeEvent, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

interface OptionProps {
  value?: string | number
  disabled?: boolean
  lang?: string
  children?: ReactNode
}

interface BrandOption {
  value: string
  label: ReactNode
  disabled: boolean
  lang?: string
}

export interface BrandSelectProps {
  value?: string | number
  onChange?: (event: ChangeEvent<HTMLSelectElement>) => void
  disabled?: boolean
  name?: string
  'aria-label'?: string
  className?: string
  children: ReactNode
}

const mobileQuery = '(max-width: 600px), (pointer: coarse)'

function optionsFrom(children: ReactNode): BrandOption[] {
  const options: BrandOption[] = []
  Children.forEach(children, child => {
    if (!isValidElement(child)) return
    const props = child.props as OptionProps
    options.push({
      value: String(props.value ?? ''),
      label: props.children,
      disabled: Boolean(props.disabled),
      lang: props.lang,
    })
  })
  return options
}

export function BrandSelect({ value, onChange, disabled = false, name, className, children, ...props }: BrandSelectProps) {
  const options = optionsFrom(children)
  const [uncontrolled, setUncontrolled] = useState(() => options.find(option => !option.disabled)?.value ?? '')
  const current = value === undefined ? uncontrolled : String(value)
  const selected = options.find(option => option.value === current) ?? options.find(option => !option.disabled)
  const selectedValue = selected?.value ?? current
  const selectedIndex = Math.max(0, options.findIndex(option => option.value === selectedValue))
  const [open, setOpen] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [position, setPosition] = useState<CSSProperties>()
  const trigger = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([])
  const id = useId()
  const listId = id + '-list'

  function close(restore = true) {
    setOpen(false)
    if (restore) requestAnimationFrame(() => trigger.current?.focus())
  }

  function choose(option: BrandOption) {
    if (option.disabled) return
    if (value === undefined) setUncontrolled(option.value)
    onChange?.({ target: { value: option.value }, currentTarget: { value: option.value } } as ChangeEvent<HTMLSelectElement>)
    close()
  }

  function openMenu() {
    if (disabled) return
    setSheet(window.matchMedia(mobileQuery).matches)
    setOpen(true)
  }

  useLayoutEffect(() => {
    if (!open) return
    const element = trigger.current
    if (!element || sheet) {
      setPosition(undefined)
      return
    }
    const update = () => {
      const rect = element.getBoundingClientRect()
      const width = Math.max(rect.width, 190)
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
      const below = window.innerHeight - rect.bottom
      const openUp = below < 260 && rect.top > 260
      setPosition(openUp
        ? { top: 'auto', bottom: window.innerHeight - rect.top + 6, left, width, maxHeight: Math.min(320, rect.top - 12) }
        : { top: rect.bottom + 6, bottom: 'auto', left, width, maxHeight: Math.min(320, below - 12) })
    }
    update()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [open, sheet])

  useEffect(() => {
    if (!open) return
    const element = dialog.current
    if (!element) return
    const dialogElement = element
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialogElement.showModal()
    const frame = requestAnimationFrame(() => optionRefs.current[selectedIndex]?.focus())
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && (dialogElement.contains(event.target) || trigger.current?.contains(event.target))) return
      setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('pointerdown', outside)
      document.body.style.overflow = previousOverflow
      if (dialogElement.open) dialogElement.close()
    }
  }, [open, selectedIndex])

  function optionKey(event: ReactKeyboardEvent<HTMLButtonElement>, index: number) {
    const enabled = options.map((option, optionIndex) => option.disabled ? -1 : optionIndex).filter(optionIndex => optionIndex >= 0)
    const at = enabled.indexOf(index)
    const move = (next: number) => {
      event.preventDefault()
      const target = enabled[(next + enabled.length) % enabled.length]
      optionRefs.current[target]?.focus()
    }
    if (event.key === 'ArrowDown') move(at + 1)
    else if (event.key === 'ArrowUp') move(at - 1)
    else if (event.key === 'Home') move(0)
    else if (event.key === 'End') move(enabled.length - 1)
    else if (event.key === 'Escape') {
      event.preventDefault()
      close()
    } else if (event.key === 'Tab') {
      close()
    }
  }

  return <span className={'brand-select' + (disabled ? ' is-disabled' : '') + (className ? ' ' + className : '')}>
    <button ref={trigger} id={id} type="button" role="combobox" className="brand-select-trigger" disabled={disabled}
      data-value={selectedValue} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined}
      aria-label={props['aria-label']} onClick={() => open ? close() : openMenu()}
      onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          if (!open) openMenu()
        }
      }}>
      <span className="brand-select-value">{selected?.label ?? '—'}</span>
      <ChevronDown className="brand-select-chevron" size={18} aria-hidden="true"/>
    </button>
    {name && <input type="hidden" name={name} value={selectedValue} disabled={disabled}/>}
    {open && createPortal(<dialog ref={dialog} className={'brand-select-dialog' + (sheet ? ' is-sheet' : '')}
      aria-label={props['aria-label']} aria-labelledby={props['aria-label'] ? undefined : id}
      onCancel={event => { event.preventDefault(); close() }}
      onClose={() => close(false)}
      onClick={event => { if (event.target === event.currentTarget) close() }}>
      <div className="brand-select-panel" style={sheet ? undefined : position}
        onClick={event => event.stopPropagation()}>
        <span className="brand-select-handle" aria-hidden="true"/>
        <div className="brand-select-list" id={listId} role="listbox"
          aria-label={props['aria-label']} aria-labelledby={props['aria-label'] ? undefined : id}>
          {options.map((option, index) => <button key={option.value + '-' + index} ref={element => { optionRefs.current[index] = element }}
            type="button" role="option" aria-selected={option.value === selectedValue} data-value={option.value}
            lang={option.lang} disabled={option.disabled} className="brand-select-option"
            onClick={() => choose(option)} onKeyDown={event => optionKey(event, index)}>
            <span className="brand-select-option-label">{option.label}</span>
            <Check size={17} aria-hidden="true" className="brand-select-check"/>
          </button>)}
        </div>
      </div>
    </dialog>, trigger.current?.closest('.app') ?? document.body)}
  </span>
}
