/**
 * GlobalSearch.jsx — Fase 5
 *
 * Busca global acionada por Ctrl+K / Cmd+K.
 *
 * Features:
 *  - Busca em tempo real enquanto digita
 *  - Procura no título e no texto das páginas e nas propriedades dos itens
 *  - Filtrar por tipo (página, database, item)
 *  - Histórico de buscas recentes (localStorage)
 *  - Destaque do termo encontrado
 *  - Navegação por teclado (↑↓ Enter Esc)
 *
 * Compatível com GitHub Pages (sem backend).
 */

import { useState, useEffect, useMemo, useRef } from 'react'
import { Search, Clock, FileText, Database, Hash, X, ChevronRight } from 'lucide-react'
import { useNavigation } from '../../contexts/NavigationContext.jsx'
import { listDatabaseItems, getItemTitle, getPropValue, formatPropertyValue } from '../../lib/database.js'
import { mapLimit } from '../../lib/drive.js'
import { useLibrary } from '../../contexts/LibraryContext.jsx'
import Modal from '../ui/Modal.jsx'

const T = {
  fundo:      '#1C1610',
  superficie: '#2A1F14',
  card:       '#F5EDD6',
  textoSuave: '#B8A088',
  destaque:   '#8B4513',
  ouro:       '#C9A84C',
  borda:      '#5C3D1E',
  texto:      '#2C1810',
}

const MAX_RECENT  = 8

// ─── Destaque de termo ────────────────────────────────────────────

function Highlight({ text = '', query = '' }) {
  if (!query.trim()) return <span>{text}</span>
  const parts = text.split(new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'))
  return (
    <span>
      {parts.map((part, i) =>
        part.toLowerCase() === query.toLowerCase()
          ? <mark key={i} style={{ background: `${T.ouro}44`, color: T.ouro, borderRadius: 2 }}>{part}</mark>
          : <span key={i}>{part}</span>
      )}
    </span>
  )
}

// ─── Tipos de resultado ───────────────────────────────────────────

const TYPE_META = {
  page:     { icon: <FileText size={14} />, label: 'Página' },
  database: { icon: <Database size={14} />, label: 'Estante' },
  item:     { icon: <Hash size={14} />,     label: 'Item' },
}

// ─── Índice dos itens das estantes ────────────────────────────────

const INDEX_TTL_MS = 2 * 60_000
const indexes = new Map()   // folderId → { at, promise }

/** Itens de uma estante em forma pesquisável, relidos no máximo a cada 2min. */
function indexDatabase(db) {
  const cached = indexes.get(db.folderId)
  if (cached && Date.now() - cached.at < INDEX_TTL_MS) return cached.promise
  const promise = listDatabaseItems(db.folderId).then(items => items.map(item => ({
    id: item.id, type: 'item', folderId: db.folderId,
    title: getItemTitle(item, db.schema.properties),
    icon: db.schema.icon ?? '🗂️',
    dbTitle: db.schema.title,
    text: db.schema.properties.filter(p => p.type !== 'title')
      .map(p => formatPropertyValue(getPropValue(item, p), p)).filter(Boolean).join(' · '),
  })))
  promise.catch(() => indexes.delete(db.folderId))
  indexes.set(db.folderId, { at: Date.now(), promise })
  return promise
}

/** Trecho do texto em volta do termo. */
function snippet(text, q) {
  const i = text.toLowerCase().indexOf(q)
  if (i === -1) return null
  const start = Math.max(0, i - 30)
  return `${start ? '…' : ''}${text.slice(start, i + q.length + 60).replace(/\s+/g, ' ')}…`
}

// ─── GlobalSearch ─────────────────────────────────────────────────

export default function GlobalSearch({ onClose }) {
  const { pages, databases, openPage, openDatabase } = useNavigation()
  const RECENT_KEY = `search:recent:${useLibrary().libId}`

  const [query, setQuery]         = useState('')
  const [filter, setFilter]       = useState('all')  // 'all' | 'page' | 'database' | 'item'
  const [items, setItems]         = useState([])
  const [indexing, setIndexing]   = useState(databases.length > 0)
  const [activeIdx, setActiveIdx] = useState(0)
  const [recent, setRecent]       = useState(() => {
    try { return JSON.parse(localStorage.getItem(RECENT_KEY)) ?? [] } catch { return [] }
  })
  const listRef = useRef(null)

  // As estantes são indexadas quando a busca abre
  useEffect(() => {
    let alive = true
    mapLimit(databases, 2, async db => {
      try {
        const list = await indexDatabase(db)
        if (alive) setItems(prev => [...prev.filter(i => i.folderId !== db.folderId), ...list])
      } catch (err) { console.error('[Busca] Estante não indexada:', err) }
    }).then(() => { if (alive) setIndexing(false) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ─── Resultados: título primeiro, depois conteúdo ─────────────

  const q = query.trim().toLowerCase()
  const searchResults = useMemo(() => {
    if (!q) return []
    const all = [
      ...pages.map(p => ({ id: p.id, type: 'page', title: p.title || 'Sem título', icon: p.icon || '📄', text: p.text ?? '' })),
      ...databases.map(d => ({ id: d.folderId, type: 'database', title: d.schema.title, icon: d.schema.icon || '🗂️', text: '' })),
      ...items,
    ].filter(r => filter === 'all' || r.type === filter)

    const byTitle = all.filter(r => (r.title ?? '').toLowerCase().includes(q))
    const byText  = all.filter(r => !byTitle.includes(r))
      .map(r => ({ ...r, snippet: snippet(r.text, q) })).filter(r => r.snippet)
    return [...byTitle, ...byText].slice(0, 40)
  }, [q, filter, pages, databases, items])

  const showRecent  = !q && recent.length > 0
  const showResults = q.length > 0
  const visible     = showResults ? searchResults : recent

  function handleKeyDown(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIdx(i => Math.min(i + 1, visible.length - 1)) }
    if (e.key === 'ArrowUp')   { e.preventDefault(); setActiveIdx(i => Math.max(i - 1, 0)) }
    if (e.key === 'Enter' && visible[activeIdx]) { e.preventDefault(); selectResult(visible[activeIdx]) }
  }

  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [activeIdx])

  function saveRecent(next) {
    setRecent(next)
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)) } catch { /* sem armazenamento */ }
  }

  function selectResult({ id, type, title, icon, folderId, dbTitle }) {
    saveRecent([{ id, type, title, icon, folderId, dbTitle }, ...recent.filter(r => r.id !== id)].slice(0, MAX_RECENT))
    onClose()
    if (type === 'page') openPage(id)
    else if (type === 'database') openDatabase(id)
    else openDatabase(folderId, id)
  }

  const clearRecent = () => saveRecent([])

  // ─── Render ───────────────────────────────────────────────────

  return (
      <Modal onClose={onClose} align="top">
        {/* Modal */}
        <div
          className="relative w-full max-w-xl rounded-xl shadow-2xl overflow-hidden"
          style={{ background: T.superficie, border: `1px solid ${T.borda}` }}
        >
          {/* Input de busca */}
          <div
            className="flex items-center gap-3 px-4 py-3"
            style={{ borderBottom: `1px solid ${T.borda}` }}
          >
            <Search size={18} style={{ color: T.textoSuave, flexShrink: 0 }} />
            <input
              autoFocus
              type="text"
              value={query}
              onChange={e => { setQuery(e.target.value); setActiveIdx(0) }}
              onKeyDown={handleKeyDown}
              placeholder="Buscar páginas, estantes, itens…"
              className="flex-1 bg-transparent text-base outline-none font-serif"
              style={{ color: T.card }}
            />
            {query && (
              <button onClick={() => setQuery('')} style={{ color: T.textoSuave }}>
                <X size={14} />
              </button>
            )}
            <kbd
              className="hidden sm:flex items-center gap-1 px-2 py-0.5 rounded text-xs"
              style={{ background: `${T.fundo}88`, color: T.textoSuave, border: `1px solid ${T.borda}` }}
            >
              Esc
            </kbd>
          </div>

          {/* Filtros de tipo */}
          {showResults && (
            <div
              className="flex items-center gap-1 px-3 py-1.5"
              style={{ borderBottom: `1px solid ${T.borda}` }}
            >
              {[['all', 'Tudo'], ['page', 'Páginas'], ['database', 'Estantes'], ['item', 'Itens']].map(([val, label]) => (
                <button
                  key={val}
                  onClick={() => { setFilter(val); setActiveIdx(0) }}
                  className="px-2.5 py-0.5 rounded-full text-xs font-serif transition-colors"
                  style={{
                    background: filter === val ? T.ouro : 'transparent',
                    color: filter === val ? T.texto : T.textoSuave,
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {/* Lista de resultados */}
          <div className="max-h-80 overflow-y-auto" ref={listRef} style={{ scrollbarWidth: 'thin' }}>
            {/* Histórico recente */}
            {showRecent && (
              <>
                <div
                  className="flex items-center justify-between px-4 py-1.5"
                >
                  <span className="text-xs uppercase tracking-widest font-semibold" style={{ color: T.textoSuave }}>
                    Recentes
                  </span>
                  <button onClick={clearRecent} className="text-xs hover:opacity-70" style={{ color: T.textoSuave }}>
                    Limpar
                  </button>
                </div>
                {recent.map((r, idx) => (
                  <ResultRow
                    key={r.id}
                    result={r}
                    query=""
                    isActive={idx === activeIdx}
                    onSelect={() => selectResult(r)}
                    isRecent
                  />
                ))}
              </>
            )}

            {/* Resultados de busca */}
            {showResults && searchResults.length === 0 && (
              <p className="px-4 py-6 text-sm font-serif text-center" style={{ color: T.textoSuave }}>
                {indexing ? 'Procurando nas estantes…' : <>Nenhum resultado para “<strong style={{ color: T.card }}>{query}</strong>”</>}
              </p>
            )}
            {showResults && searchResults.map((r, idx) => (
              <ResultRow
                key={r.id}
                result={r}
                query={query.trim()}
                isActive={idx === activeIdx}
                onSelect={() => selectResult(r)}
              />
            ))}

            {/* Placeholder vazio */}
            {!showRecent && !showResults && (
              <p className="px-4 py-6 text-sm font-serif text-center" style={{ color: T.textoSuave }}>
                Digite para buscar em toda a biblioteca…
              </p>
            )}
          </div>

          {/* Footer com dicas */}
          <div
            className="flex items-center gap-4 px-4 py-2 text-xs"
            style={{ borderTop: `1px solid ${T.borda}`, color: T.textoSuave }}
          >
            <span>↑↓ navegar</span>
            <span>↵ abrir</span>
            <span>Esc fechar</span>
          </div>
        </div>
      </Modal>
  )
}

// ─── ResultRow ────────────────────────────────────────────────────

function ResultRow({ result, query, isActive, onSelect, isRecent = false }) {
  const meta = TYPE_META[result.type] ?? TYPE_META.page

  return (
    <button
      onClick={onSelect}
      data-active={isActive}
      className="w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors"
      style={{
        background: isActive ? `${T.ouro}18` : 'transparent',
        color: T.card,
      }}
    >
      {/* Ícone de tipo */}
      <span style={{ color: T.textoSuave, flexShrink: 0 }}>
        {isRecent ? <Clock size={14} /> : meta.icon}
      </span>

      {/* Ícone + título */}
      <span className="flex-1 min-w-0">
        <span className="mr-1.5">{result.icon}</span>
        <span className="text-sm font-serif">
          <Highlight text={result.title} query={query} />
        </span>
        {result.dbTitle && (
          <span className="ml-2 text-xs" style={{ color: T.textoSuave }}>
            em {result.dbTitle}
          </span>
        )}
        {result.snippet && (
          <span className="block text-xs truncate" style={{ color: T.textoSuave }}>
            <Highlight text={result.snippet} query={query} />
          </span>
        )}
      </span>

      {/* Badge de tipo */}
      <span
        className="shrink-0 text-xs px-1.5 py-0.5 rounded-full"
        style={{ background: `${T.borda}66`, color: T.textoSuave }}
      >
        {meta.label}
      </span>

      <ChevronRight size={12} style={{ color: T.textoSuave, flexShrink: 0 }} />
    </button>
  )
}

