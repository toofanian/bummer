import { useAlbumDetailsGesture } from '../hooks/useAlbumDetailsGesture'
import AlbumInfoButton from './AlbumInfoButton'

function PromptTile({ album, count, isSelected, onToggleSelect, onShowDetails, size }) {
  const gesture = useAlbumDetailsGesture(onShowDetails ? () => onShowDetails(album.service_id, album) : null)
  return (
    <div className="group relative flex-shrink-0 select-none [-webkit-touch-callout:none]" style={{ width: size, height: size }}>
        <button
          className={`relative flex-shrink-0 rounded-md overflow-hidden transition-all duration-150 p-0 border-none bg-transparent ${
            isSelected
              ? 'ring-2 ring-accent shadow-[0_0_8px_rgba(var(--accent-rgb,99,102,241),0.4)]'
              : ''
          }`}
          style={{ width: size, height: size }}
          {...gesture}
          onClick={() => onToggleSelect(album.service_id)}
          aria-label={`${isSelected ? 'Deselect' : 'Select'} ${album.name}`}
        >
          {album.image_url ? (
            <img
              draggable={false}
              src={album.image_url}
              alt={album.name}
              width={size}
              height={size}
              className="rounded-md object-cover"
              style={{ width: size, height: size }}
            />
          ) : (
            <div data-testid="album-placeholder" className="rounded-md bg-surface-2" style={{ width: size, height: size }} />
          )}

          {(count > 0 || isSelected) && (
            <div
              data-testid="collection-count-overlay"
              className={`absolute inset-0 bg-black/50 flex items-center justify-center ${
                isSelected && count > 0 ? 'items-end justify-end pb-1 pr-1' : ''
              }`}
            >
              {count > 0 && (
                <span className={`text-white font-bold ${isSelected ? 'text-[10px]' : 'text-sm'}`}>
                  {count}
                </span>
              )}
            </div>
          )}

          {isSelected && (
            <div className="absolute inset-0 flex items-center justify-center" data-testid="selected-overlay">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>
          )}
        </button>
      {onShowDetails && <AlbumInfoButton album={album} onShowDetails={onShowDetails} size="sm" />}
    </div>
  )
}

export default function AlbumPromptRow({ albums, albumCollectionMap, selectedIds, onToggleSelect, onShowDetails, size = 44 }) {
  const hasAlbums = albums && albums.length > 0

  return (
    <div>
      {!hasAlbums ? null : (
      <div className="flex gap-2 px-3 py-1 overflow-x-auto overflow-y-hidden overscroll-x-contain prompt-row-scroll" style={{ scrollBehavior: 'smooth', WebkitOverflowScrolling: 'touch' }}>
        {albums.map(album => (
          <PromptTile
            key={album.service_id}
            album={album}
            count={(albumCollectionMap[album.service_id] || []).length}
            isSelected={selectedIds.has(album.service_id)}
            onToggleSelect={onToggleSelect}
            onShowDetails={onShowDetails}
            size={size}
          />
        ))}
      </div>
      )}
    </div>
  )
}
