import { useAlbumDetailsGesture } from '../hooks/useAlbumDetailsGesture'
import AlbumInfoButton from './AlbumInfoButton'

/**
 * Wraps album art so long-press (touch) and right-click (desktop) open the
 * album details sheet, and optionally overlays the corner ⓘ.
 * button: 'md' | 'sm' | null (gesture only). Inert without album or handler.
 */
export default function AlbumDetailsTarget({ album, onShowDetails, button = 'sm', className = '', testId, children }) {
  const enabled = !!(album && onShowDetails)
  const gesture = useAlbumDetailsGesture(enabled ? () => onShowDetails(album.service_id, album) : null)
  return (
    <div
      data-testid={testId}
      className={`group relative ${enabled ? 'select-none [-webkit-touch-callout:none]' : ''} ${className}`}
      {...gesture}
    >
      {children}
      {enabled && button && <AlbumInfoButton album={album} onShowDetails={onShowDetails} size={button} />}
    </div>
  )
}
