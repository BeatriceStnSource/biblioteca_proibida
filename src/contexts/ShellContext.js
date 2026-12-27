import { createContext, useContext } from 'react'

/**
 * Ações da moldura do app (AppShellV6) usadas pelas telas internas:
 *   newPage(parentId?)  newDatabase()
 *   openComments({ blockId, text }?)
 *   setCsvTarget({ schema, onImport } | null)
 */
export const ShellContext = createContext(null)
export const useShell = () => useContext(ShellContext)
