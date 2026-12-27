import { createContext, useContext } from 'react'

/**
 * Fornecido por BlockEditor a todos os blocos, em qualquer nível:
 *   apply(fn, coalesceKey?)      altera a árvore de blocos (fn recebe a versão mais nova)
 *   focusBlock(id, offset)       foca após o próximo render: 'start' | 'end' | número
 *   moveFocus(el, dir)           ↑ / ↓ entre blocos
 *   uploadAsset(file)            envia ao Drive → { url, name, size }
 *   openBlockMenu(block, rect)   menu ⠿
 *   commentCount(blockId)
 */
export const EditorContext = createContext(null)
export const useEditor = () => useContext(EditorContext)
