/**
 * NavigationContext.jsx — Fase 5: Navegação e UX
 *
 * Gerencia:
 *  - Árvore de páginas da biblioteca (hierarquia aninhada)
 *  - Página ativa e trail de breadcrumb
 *  - Favoritos e itens expandidos (localStorage, por biblioteca)
 *  - Sidebar aberta/fechada
 *  - Histórico de versões local (IndexedDB, por página)
 *
 * Compatível com GitHub Pages (sem backend).
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { loadVersions, saveVersions } from '../lib/cache.js'
import { MAX_VERSIONS, VERSION_INTERVAL_MS } from '../lib/constants.js'

// ─── Context ──────────────────────────────────────────────────────

const NavigationContext = createContext(null)

export function useNavigation() {
  const ctx = useContext(NavigationContext)
  if (!ctx) throw new Error('useNavigation must be inside NavigationProvider')
  return ctx
}

// ─── Helpers ──────────────────────────────────────────────────────

/**
 * Dado um array flat de páginas com { id, parentId, ... },
 * constrói a árvore aninhada { ...page, children: [...] }.
 */
export function buildTree(pages) {
  const map = {}
  pages.forEach(p => { map[p.id] = { ...p, children: [] } })
  const roots = []
  pages.forEach(p => {
    if (p.parentId && map[p.parentId]) {
      map[p.parentId].children.push(map[p.id])
    } else {
      roots.push(map[p.id])
    }
  })
  // Ordenar por order dentro de cada nível
  function sort(nodes) {
    nodes.sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    nodes.forEach(n => sort(n.children))
  }
  sort(roots)
  return roots
}

/**
 * Retorna o trail de breadcrumb para uma página:
 * [raiz, ..., pai, página]
 */
export function buildBreadcrumb(pageId, pages) {
  const map = Object.fromEntries(pages.map(p => [p.id, p]))
  const trail = []
  let current = map[pageId]
  while (current && !trail.includes(current)) {
    trail.unshift(current)
    current = current.parentId ? map[current.parentId] : null
  }
  return trail
}

// ─── Provider ─────────────────────────────────────────────────────

function readStored(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback } catch { return fallback }
}
function writeStored(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* sem armazenamento */ }
}

export function NavigationProvider({
  libraryId,
  activeId,       // página ou estante aberta (vem da URL)
  pages,          // array flat de { id, title, icon, parentId, order }
  databases,      // array de { folderId, schema }
  onPagesChange,  // (newPages) => void — persiste hierarquia e ordem
  children,
}) {
  const navigate = useNavigate()
  const favKey = `fav:${libraryId}`
  const expKey = `expanded:${libraryId}`

  const [sidebarOpen, setSidebarOpen]     = useState(() => window.innerWidth >= 768)
  const [favorites, setFavorites]         = useState(() => readStored(favKey, []))
  const [expandedIds, setExpandedIds]     = useState(() => readStored(expKey, {}))
  const [sidebarSearch, setSidebarSearch] = useState('')
  const [versionsTick, setVersionsTick]   = useState(0)

  const pageTree   = useMemo(() => buildTree(pages), [pages])
  const breadcrumb = useMemo(() => (activeId ? buildBreadcrumb(activeId, pages) : []), [activeId, pages])

  // ─── Navegação ───────────────────────────────────────────────────

  const closeOnMobile = useCallback(() => {
    if (window.innerWidth < 768) setSidebarOpen(false)
  }, [])

  const openPage = useCallback((pageId) => {
    navigate(`/biblioteca/${libraryId}/pagina/${pageId}`)
    closeOnMobile()
  }, [navigate, libraryId, closeOnMobile])

  const openDatabase = useCallback((folderId, itemId) => {
    navigate(`/biblioteca/${libraryId}/database/${folderId}${itemId ? `?item=${itemId}` : ''}`)
    closeOnMobile()
  }, [navigate, libraryId, closeOnMobile])

  const openLibrary = useCallback(() => navigate(`/biblioteca/${libraryId}`), [navigate, libraryId])

  // Abre os pais da página ativa na árvore
  const parentsKey = breadcrumb.slice(0, -1).map(p => p.id).join('|')
  useEffect(() => {
    if (!parentsKey) return
    setExpandedIds(prev => ({ ...prev, ...Object.fromEntries(parentsKey.split('|').map(id => [id, true])) }))
  }, [parentsKey])

  useEffect(() => { writeStored(expKey, expandedIds) }, [expKey, expandedIds])
  useEffect(() => { writeStored(favKey, favorites) }, [favKey, favorites])

  // ─── Sidebar ─────────────────────────────────────────────────────

  const toggleSidebar  = useCallback(() => setSidebarOpen(o => !o), [])
  const toggleExpanded = useCallback((id) => setExpandedIds(prev => ({ ...prev, [id]: !prev[id] })), [])
  const expand         = useCallback((id) => setExpandedIds(prev => ({ ...prev, [id]: true })), [])

  // ─── Favoritos ───────────────────────────────────────────────────

  const toggleFavorite = useCallback((id) => {
    setFavorites(prev => (prev.includes(id) ? prev.filter(f => f !== id) : [...prev, id]))
  }, [])
  const isFavorite = useCallback((id) => favorites.includes(id), [favorites])

  // ─── Filtro da sidebar ───────────────────────────────────────────

  const query = sidebarSearch.trim().toLowerCase()
  const sidebarFiltered = query
    ? [
        ...pages.filter(p => (p.title || 'Sem título').toLowerCase().includes(query)),
        ...databases.filter(d => (d.schema.title ?? '').toLowerCase().includes(query))
          .map(d => ({ id: d.folderId, title: d.schema.title, icon: d.schema.icon, type: 'database' })),
      ]
    : null   // null = mostrar árvore normal

  // ─── Histórico de versões (IndexedDB, neste navegador) ───────────

  /**
   * Guarda um snapshot dos blocos. Automáticos são espaçados
   * (VERSION_INTERVAL_MS); force ignora o intervalo.
   */
  const saveVersion = useCallback(async (pageId, blocks, { label = '', force = false } = {}) => {
    const history = await loadVersions(pageId)
    const last = history[0]
    if (last && !force && Date.now() - new Date(last.timestamp) < VERSION_INTERVAL_MS) return
    if (last && JSON.stringify(last.blocks) === JSON.stringify(blocks)) return
    await saveVersions(pageId, [
      { id: crypto.randomUUID(), timestamp: new Date().toISOString(), label, blocks },
      ...history,
    ].slice(0, MAX_VERSIONS))
    setVersionsTick(t => t + 1)
  }, [])

  // ─── Context value ────────────────────────────────────────────────

  const value = {
    sidebarOpen, activeId, breadcrumb, pageTree, pages, databases,
    expandedIds, favorites, sidebarSearch, sidebarFiltered, versionsTick,
    toggleSidebar, openPage, openDatabase, openLibrary,
    toggleExpanded, expand, setSidebarSearch,
    toggleFavorite, isFavorite,
    reorderPages: onPagesChange,
    saveVersion, getVersions: loadVersions,
  }

  return (
    <NavigationContext.Provider value={value}>
      {children}
    </NavigationContext.Provider>
  )
}
