import { createContext, useContext } from 'react'

// What the Spotify catalog screens (#365) need from the app: the catalog
// loader, the library (to mark albums already saved), saving, and where
// taps go. Provided once by App so the pages don't thread it through props.
// The value is null where there is no catalog (Apple Music).
const CatalogContext = createContext(null)

export const CatalogProvider = CatalogContext.Provider

export function useCatalog() {
  return useContext(CatalogContext)
}
