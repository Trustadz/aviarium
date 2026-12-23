import { BrandSelect } from './BrandSelect.js'
import { ChevronDown } from 'lucide-react'
import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { useT } from './i18n.js'
import './quick-play.css'

export interface QuickPlayChoice {
  key: string
  label: string
  value: string | number
  choices: readonly { value: string | number; label: string }[]
  disabled?: boolean
  onChange: (value: string) => void
}

export interface QuickPlaySwitch {
  key: string
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}

export type QuickPlayOption = QuickPlayChoice | QuickPlaySwitch

function isChoice(option: QuickPlayOption): option is QuickPlayChoice {
  return 'choices' in option
}

export function QuickPlayCard({ title, icon, primary, options, summary, actionLabel, busyLabel, busy, disabled,
  problem, onSubmit, footer, children }: {
  title?: string
  icon?: ReactNode
  primary?: QuickPlayChoice | readonly QuickPlayChoice[]
  options?: readonly QuickPlayOption[]
  summary?: string
  actionLabel: string
  busyLabel?: string
  busy?: boolean
  disabled?: boolean
  problem?: ReactNode
  onSubmit: () => void
  footer?: ReactNode
  children?: ReactNode
}) {
  const t = useT()
  const id = useId()
  const [open, setOpen] = useState(false)
  const fields: readonly QuickPlayChoice[] = primary ? (Array.isArray(primary) ? primary : [primary]) : []
  const hasOptions = Boolean(options?.length)
  return <section className="quick-play-card" aria-labelledby={id}>
    <form onSubmit={(event: FormEvent) => { event.preventDefault(); onSubmit() }}>
      <div className="quick-play-card-heading">{icon && <span className="quick-play-card-icon">{icon}</span>}<h2 id={id}>{title ?? t('Quick Play')}</h2></div>
      {children}
      <div className={'quick-play-card-main' + (fields.length ? '' : ' is-single')}>
        {fields.map(field => <label className="quick-play-choice" key={field.key}>
          <span>{field.label}</span>
          <BrandSelect value={field.value} disabled={field.disabled || busy}
            onChange={event => field.onChange(event.target.value)}>
            {field.choices.map(choice => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
          </BrandSelect>
        </label>)}
        <button className="primary quick-play-start" type="submit" disabled={disabled || busy}>
          {busy && <span className="loading-spinner" aria-hidden="true"/>}
          {busy ? busyLabel ?? t('Preparing puzzle…') : actionLabel}
        </button>
      </div>
      {hasOptions && <>
        <button type="button" className="quick-play-options-toggle" aria-expanded={open}
          aria-controls={id + '-options'} onClick={() => setOpen(!open)}>
          <strong>{t('Options')}</strong>
          {summary && <span>{summary}</span>}
          <ChevronDown size={22} aria-hidden="true" className={open ? 'is-open' : undefined}/>
        </button>
        {open && <div className="quick-play-options" id={id + '-options'}>
          {options!.map(option => isChoice(option)
            ? <label className="quick-play-option-select" key={option.key}>
              <span>{option.label}</span>
              <BrandSelect value={option.value} disabled={option.disabled || busy}
                onChange={event => option.onChange(event.target.value)}>
                {option.choices.map(choice => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
              </BrandSelect>
            </label>
            : <label className="quick-play-option-switch" key={option.key}>
              <span>{option.label}</span>
              <input type="checkbox" role="switch" checked={option.checked} disabled={busy}
                onChange={event => option.onChange(event.target.checked)}/>
            </label>)}
        </div>}
      </>}
      {problem && <p className="error" role="alert">{problem}</p>}
      {footer}
    </form>
  </section>
}
