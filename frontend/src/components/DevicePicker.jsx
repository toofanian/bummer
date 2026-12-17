import { useState, useEffect, useCallback } from 'react'
import BottomSheet from './library/BottomSheet'
import Spinner from './ui/Spinner'
import { CheckIcon } from './icons'

// --- Device type SVG icons ---
function LaptopIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <path d="M2 20h20" />
    </svg>
  )
}

function PhoneIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="5" y="2" width="14" height="20" rx="2" />
      <path d="M12 18h0" />
    </svg>
  )
}

function SpeakerDeviceIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4" y="2" width="16" height="20" rx="2" />
      <circle cx="12" cy="14" r="4" />
      <path d="M12 6h0" />
    </svg>
  )
}

export function DeviceTypeIcon({ type, size }) {
  switch (type) {
    case 'Computer': return <LaptopIcon size={size} />
    case 'Smartphone': return <PhoneIcon size={size} />
    default: return <SpeakerDeviceIcon size={size} />
  }
}

// --- Exported device/monitor icon for PlaybackBar indicator ---
export function SpeakerIndicatorIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <path d="M8 21h8" />
      <path d="M12 17v4" />
    </svg>
  )
}

// How many devices the last fetch found. The phone sheet is as tall as its
// contents, so while loading it holds that many row-sized placeholders and
// does not jump taller when the list arrives (#332).
let lastDeviceCount = 2

function DeviceRowsPlaceholder({ count }) {
  return (
    <div data-testid="device-picker-loading" role="status" aria-label="Finding devices">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} data-testid="device-row-placeholder" className="flex items-center gap-3 px-4 min-h-14">
          <span className="w-9 h-9 rounded-lg bg-surface-2 animate-pulse flex-shrink-0" />
          <span className="h-3 rounded-full bg-surface-2 animate-pulse" style={{ width: `${45 - (i % 3) * 8}%` }} />
        </div>
      ))}
    </div>
  )
}

export default function DevicePicker({
  onClose,
  onFetchDevices,
  onDeviceSelected,
  restrictedDevice,
  connectingDeviceId,
  bottom = '68px',
  sheet = false,
  open = true,
}) {
  const [devices, setDevices] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  const fetchAndShow = useCallback(async () => {
    setLoading(true)
    setError(false)
    try {
      const list = await onFetchDevices()
      if (Array.isArray(list)) lastDeviceCount = Math.max(1, list.length)
      setDevices(list)
    } catch {
      setError(true)
    }
    setLoading(false)
  }, [onFetchDevices])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches devices when the picker opens
    fetchAndShow()
  }, [fetchAndShow])

  useEffect(() => {
    if (sheet) return undefined // the sheet handles Escape itself
    function handleKeyDown(e) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose, sheet])

  const body = (
    <div role="listbox" aria-label="Select device" className={sheet ? 'py-2' : 'py-1'}>
      {restrictedDevice && (
        <div className="mx-4 my-2 px-3 py-2 rounded-lg bg-surface-2 text-sm text-text">
          This device restricts remote playback — try another
        </div>
      )}

      {loading && sheet ? (
        <DeviceRowsPlaceholder count={lastDeviceCount} />
      ) : loading ? (
        <div data-testid="device-picker-loading" className="flex justify-center py-6">
          <Spinner size={20} label="Finding devices" />
        </div>
      ) : error ? (
        <div className="px-4 py-4 flex flex-col items-start gap-2">
          <div className="text-sm text-text-dim">Couldn&apos;t load devices.</div>
          <button
            className="text-sm font-semibold text-accent bg-transparent border-none cursor-pointer p-0 hover:bg-transparent"
            onClick={fetchAndShow}
          >
            Try again
          </button>
        </div>
      ) : devices.length === 0 ? (
        <div className="px-4 py-4 text-sm text-text-dim">No devices found. Open Spotify on any device.</div>
      ) : (
        devices.map(d => {
          const connecting = connectingDeviceId === d.id
          return (
            <div
              key={d.id}
              data-testid={`device-row-${d.id}`}
              role="option"
              aria-selected={d.is_active}
              className={`flex items-center gap-3 px-4 select-none cursor-pointer hover:bg-hover active:bg-selected ${sheet ? 'min-h-14' : 'min-h-11'}`}
              onClick={() => onDeviceSelected(d.id)}
            >
              <span
                className="w-9 h-9 rounded-lg bg-surface-2 flex-shrink-0 flex items-center justify-center"
                style={{ color: d.is_active ? 'var(--color-accent)' : 'var(--color-text-dim)' }}
              >
                <DeviceTypeIcon type={d.type} />
              </span>
              <span className="flex-1 min-w-0 flex flex-col">
                <span className={`text-[15px] truncate ${d.is_active ? 'text-accent font-semibold' : 'text-text'}`}>{d.name}</span>
                {(d.is_active || connecting) && (
                  <span className="text-xs text-text-dim">{connecting ? 'Connecting\u2026' : 'Playing here'}</span>
                )}
              </span>
              {connecting
                ? <Spinner size={16} label="Connecting" />
                : d.is_active && <span data-testid="active-dot" className="flex text-accent"><CheckIcon size={16} /></span>}
            </div>
          )
        })
      )}
    </div>
  )

  if (sheet) {
    return (
      <BottomSheet title="Connect to a device" open={open} onClose={onClose}>
        <div className="pb-3">{body}</div>
      </BottomSheet>
    )
  }

  return (
    <>
      <div
        data-testid="device-picker-backdrop"
        aria-hidden="true"
        style={{ position: 'fixed', inset: 0, zIndex: 9998 }}
        onClick={(e) => {
          e.stopPropagation()
          onClose()
        }}
      />
      <div
        className="bg-surface border border-border rounded-xl min-w-[280px] overflow-hidden shadow-[0_12px_40px_rgba(0,0,0,0.4)]"
        style={{ position: 'fixed', bottom, right: '16px', zIndex: 9999 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pl-4 pr-2 h-11 border-b border-border">
          <span className="text-sm font-semibold text-text">Connect to a device</span>
          <button
            aria-label="Close device picker"
            className="tap-target bg-transparent border-none cursor-pointer text-text-dim hover:text-text hover:bg-transparent p-0 w-7 h-7 leading-none text-lg flex items-center justify-center"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        {body}
      </div>
    </>
  )
}
