/**
 * Sidebar.jsx — Índice da biblioteca: favoritos, árvore de páginas e estantes
 */

import {
  DndContext, closestCenter, PointerSensor, useSensor, useSensors,
} from '@dnd-kit/core'
import {
  SortableContext, verticalListSortingStrategy,
  useSortable, arrayMove,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  Database, Star, ChevronRight, ChevronDown,
  Search, X, PanelLeftClose, PanelLeftOpen, Plus, GripVertical,
} from 'lucide-react'
import { useNavigation } from '../../contexts/NavigationContext.jsx'
import { useShell } from '../../contexts/ShellContext.js'

const T = {
  fundo:      '#1C1610',
  superficie: '#2A1F14',
  card:       '#F5EDD6',
  textoSuave: '#B8A088',
  destaque:   '#8B4513',
  ouro:       '#C9A84C',
  borda:      '#5C3D1E',
}

// ─── SortableSidebarItem ──────────────────────────────────────────

function SortableSidebarItem({ page, depth = 0 }) {
  const {
    activeId, openPage, toggleExpanded, expand, expandedIds,
    toggleFavorite, isFavorite,
  } = useNavigation()
  const { newPage } = useShell()

  const {
    attributes, listeners, setNodeRef,
    transform, transition, isDragging,
  } = useSortable({ id: page.id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  }

  const isActive    = activeId === page.id
  const hasChildren = page.children.length > 0
  const isExpanded  = hasChildren && expandedIds[page.id]
  const favorite    = isFavorite(page.id)

  return (
    <div ref={setNodeRef} style={style}>
      <div
        className="group flex items-center gap-1 px-2 py-1 rounded-md cursor-pointer select-none"
        style={{
          paddingLeft: `${8 + depth * 16}px`,
          background: isActive ? `${T.ouro}22` : 'transparent',
          borderLeft: isActive ? `2px solid ${T.ouro}` : '2px solid transparent',
        }}
        onClick={() => openPage(page.id)}
      >
        <span
          {...attributes}
          {...listeners}
          className="opacity-0 group-hover:opacity-40 cursor-grab active:cursor-grabbing shrink-0"
          style={{ color: T.textoSuave }}
          onClick={e => e.stopPropagation()}
        >
          <GripVertical size={12} />
        </span>

        <span
          className="shrink-0"
          style={{ width: 14, color: T.textoSuave }}
          onClick={e => { if (hasChildren) { e.stopPropagation(); toggleExpanded(page.id) } }}
        >
          {hasChildren
            ? (isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />)
            : null}
        </span>

        <span className="shrink-0 text-sm leading-none">{page.icon || '📄'}</span>

        <span
          className="flex-1 truncate text-sm font-serif"
          style={{ color: isActive ? T.ouro : T.card }}
        >
          {page.title || 'Sem título'}
        </span>

        <button
          className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 shrink-0 p-0.5 rounded hover:bg-white/10 transition-all"
          style={{ color: favorite ? T.ouro : T.textoSuave }}
          onClick={e => { e.stopPropagation(); toggleFavorite(page.id) }}
          title={favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
        >
          <Star size={11} fill={favorite ? 'currentColor' : 'none'} />
        </button>
        <button
          className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 shrink-0 p-0.5 rounded hover:bg-white/10 transition-all"
          style={{ color: T.textoSuave }}
          onClick={e => { e.stopPropagation(); expand(page.id); newPage(page.id) }}
          title="Nova subpágina"
        >
          <Plus size={12} />
        </button>
      </div>

      {isExpanded && (
        <SidebarLevel pages={page.children} depth={depth + 1} />
      )}
    </div>
  )
}

// ─── SidebarLevel ─────────────────────────────────────────────────

function SidebarLevel({ pages, depth = 0 }) {
  const { reorderPages, pages: allPages } = useNavigation()

  const sensors = useSensors(useSensor(PointerSensor, {
    activationConstraint: { distance: 6 },
  }))

  function handleDragEnd(event) {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const ids    = pages.map(p => p.id)
    const oldIdx = ids.indexOf(active.id)
    const newIdx = ids.indexOf(over.id)
    if (oldIdx === -1 || newIdx === -1) return
    const reordered = arrayMove(ids, oldIdx, newIdx)
    const updatedAll = allPages.map(p => {
      const idx = reordered.indexOf(p.id)
      if (idx !== -1) return { ...p, order: idx }
      return p
    })
    reorderPages(updatedAll)
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={pages.map(p => p.id)} strategy={verticalListSortingStrategy}>
        {pages.map(page => (
          <SortableSidebarItem key={page.id} page={page} depth={depth} />
        ))}
      </SortableContext>
    </DndContext>
  )
}

// ─── Linha simples (favoritos, estantes, busca) ───────────────────

function PlainRow({ entry, starred }) {
  const { activeId, openPage, openDatabase } = useNavigation()
  const isActive = activeId === entry.id
  return (
    <button
      onClick={() => (entry.type === 'database' ? openDatabase(entry.id) : openPage(entry.id))}
      className="w-full flex items-center gap-2 px-3 py-1.5 rounded-md text-left hover:bg-white/5 transition-colors"
      style={{ color: isActive ? T.ouro : T.card, background: isActive ? `${T.ouro}22` : undefined }}
    >
      {starred && <Star size={10} fill="currentColor" className="shrink-0" style={{ color: T.ouro }} />}
      <span className="shrink-0 text-sm">{entry.icon || (entry.type === 'database' ? '🗂️' : '📄')}</span>
      <span className="truncate text-sm font-serif">{entry.title || 'Sem título'}</span>
    </button>
  )
}

function SectionTitle({ children }) {
  return (
    <p className="px-3 py-1 text-xs font-semibold tracking-widest uppercase" style={{ color: T.textoSuave }}>{children}</p>
  )
}

// ─── Sidebar (componente raiz) ────────────────────────────────────

export default function Sidebar({ onNewPage, onNewDatabase }) {
  const {
    sidebarOpen, toggleSidebar, pageTree, pages, databases, favorites,
    sidebarSearch, setSidebarSearch, sidebarFiltered,
  } = useNavigation()

  const shelves    = databases.map(d => ({ id: d.folderId, title: d.schema.title, icon: d.schema.icon, type: 'database' }))
  const favEntries = favorites.map(id => pages.find(p => p.id === id)).filter(Boolean)

  if (!sidebarOpen) {
    return (
      <div
        className="flex flex-col items-center pt-2 gap-3 shrink-0"
        style={{ width: 40, background: T.superficie, borderRight: `1px solid ${T.borda}` }}
      >
        <button
          onClick={toggleSidebar}
          title="Abrir índice"
          className="p-2 rounded hover:bg-white/10 transition-colors"
          style={{ color: T.textoSuave }}
        >
          <PanelLeftOpen size={16} />
        </button>
      </div>
    )
  }

  return (
    <>
    {/* No celular a barra abre por cima do conteúdo */}
    <div className="md:hidden fixed inset-0 z-30 bg-black/50" onClick={toggleSidebar} />
    <aside
      className="flex flex-col h-full shrink-0 overflow-hidden max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-40"
      style={{ width: 240, background: T.superficie, borderRight: `1px solid ${T.borda}` }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between px-3 py-3"
        style={{ borderBottom: `1px solid ${T.borda}` }}
      >
        <span className="font-serif font-semibold text-sm" style={{ color: T.ouro }}>
          📚 Índice Geral
        </span>
        <button
          onClick={toggleSidebar}
          title="Fechar índice"
          className="p-1 rounded hover:bg-white/10 transition-colors"
          style={{ color: T.textoSuave }}
        >
          <PanelLeftClose size={15} />
        </button>
      </div>

      {/* Busca */}
      <div className="px-2 py-2" style={{ borderBottom: `1px solid ${T.borda}` }}>
        <div className="flex items-center gap-2 px-2 py-1.5 rounded-md" style={{ background: `${T.fundo}88` }}>
          <Search size={12} style={{ color: T.textoSuave }} />
          <input
            type="text"
            value={sidebarSearch}
            onChange={e => setSidebarSearch(e.target.value)}
            placeholder="Filtrar índice…"
            className="flex-1 min-w-0 bg-transparent text-sm outline-none font-serif"
            style={{ color: T.card }}
          />
          {sidebarSearch && (
            <button onClick={() => setSidebarSearch('')} style={{ color: T.textoSuave }}>
              <X size={11} />
            </button>
          )}
        </div>
      </div>

      {/* Conteúdo */}
      <div className="flex-1 overflow-y-auto py-2" style={{ scrollbarWidth: 'thin' }}>
        {sidebarFiltered ? (
          sidebarFiltered.length === 0
            ? <p className="px-3 py-2 text-sm font-serif" style={{ color: T.textoSuave }}>Nada encontrado.</p>
            : sidebarFiltered.map(e => <PlainRow key={e.id} entry={e} />)
        ) : (
          <>
            {favEntries.length > 0 && (
              <div className="mb-3 pb-2" style={{ borderBottom: `1px solid ${T.borda}` }}>
                <SectionTitle>Favoritos</SectionTitle>
                {favEntries.map(e => <PlainRow key={e.id} entry={e} starred />)}
              </div>
            )}
            {pageTree.length > 0 && (
              <div className="mb-3">
                <SectionTitle>Páginas</SectionTitle>
                <SidebarLevel pages={pageTree} />
              </div>
            )}
            {shelves.length > 0 && (
              <div className="mb-2">
                <SectionTitle>Estantes</SectionTitle>
                {shelves.map(e => <PlainRow key={e.id} entry={e} />)}
              </div>
            )}
          </>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center gap-1 px-2 py-2" style={{ borderTop: `1px solid ${T.borda}` }}>
        <button
          onClick={() => onNewPage()}
          className="flex-1 flex items-center gap-1.5 px-2 py-1.5 rounded-md hover:bg-white/10 transition-colors text-left"
          style={{ color: T.textoSuave }}
          title="Nova página"
        >
          <Plus size={13} />
          <span className="text-xs font-serif">Nova página</span>
        </button>
        <button
          onClick={() => onNewDatabase()}
          className="flex items-center gap-1.5 px-2 py-1.5 rounded-md hover:bg-white/10 transition-colors"
          style={{ color: T.textoSuave }}
          title="Nova estante"
        >
          <Database size={13} />
        </button>
      </div>
    </aside>
    </>
  )
}
