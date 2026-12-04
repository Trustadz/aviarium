import { Heart } from 'lucide-react'
import { useT } from './i18n.js'

export function GameFavorite({ title, favorite, toggle }: {
  title: string
  favorite: boolean
  toggle: () => void
}) {
  const t = useT()
  const label = t(favorite ? 'Remove {game} from favorites' : 'Add {game} to favorites', { game: title })
  return <button type="button" className="icon-button game-favorite" aria-label={label} title={label}
    aria-pressed={favorite} onClick={toggle}><Heart size={19} fill={favorite ? 'currentColor' : 'none'}/></button>
}
