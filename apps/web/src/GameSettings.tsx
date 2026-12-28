import { ArrowLeft } from 'lucide-react'
import type { Game } from './game.js'
import type { ProfilePreferences } from './storage.js'
import { resolveGamePlayOptions, updateGameSetting } from './game-settings.js'
import { knownMessage, useT } from './i18n.js'
import './quick-play.css'
import './game-settings.css'

export function GameSettings({ game, preferences, updatePreferences, back }: {
  game: Game
  preferences: ProfilePreferences
  updatePreferences(patch: Partial<ProfilePreferences>): void
  back: () => void
}) {
  const t = useT()
  const settings = resolveGamePlayOptions(game.id, game.playOptions ?? [], preferences)
  return <section className="catalog game-settings" aria-labelledby="game-settings-title">
    <div className="game-navigation game-settings-back">
      <button className="text-button back" onClick={back}><ArrowLeft size={17}/> {t('Back')}</button>
    </div>
    <h1 id="game-settings-title">{t('Game settings')}</h1>
    <p className="game-settings-game">{knownMessage(t, game.title, game.id)}</p>
    <div className="game-settings-card">
      {(game.playOptions ?? []).map(option => <label className="quick-play-option-switch game-settings-row" key={option.key}>
        <span>{knownMessage(t, option.label, game.id)}</span>
        <input type="checkbox" role="switch" checked={Boolean(settings[option.key])}
          onChange={event => updatePreferences(updateGameSetting(preferences, game.id, option.key, event.target.checked))}/>
      </label>)}
    </div>
  </section>
}
