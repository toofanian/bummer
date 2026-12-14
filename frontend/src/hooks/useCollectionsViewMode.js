import { useCallback } from 'react'
import { useStoredState } from './useStoredState'

const STORAGE_KEY = 'bummer.collectionsView'
const VALID_VALUES = ['list', 'grid']
const isValid = v => VALID_VALUES.includes(v)

export function useCollectionsViewMode() {
  const [value, setStored] = useStoredState(STORAGE_KEY, isValid, 'grid')
  const setValue = useCallback((next) => {
    if (isValid(next)) setStored(next)
  }, [setStored])
  return [value, setValue]
}
