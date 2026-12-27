/**
 * PageEditorShell.jsx — Barra do editor de página
 *
 * Breadcrumb, estado do salvamento, histórico de versões, exportação,
 * favoritos, "salvar como modelo" e exclusão.
 */

import { useEffect, useRef, useState } from 'react'
import {
  History, Download, FileText, FileCode2,
  BookMarked, PanelRight, MoreHorizontal, FilePlus2, Trash2,
} from 'lucide-react'
import Breadcrumb             from '../breadcrumb/Breadcrumb.jsx'
import VersionHistoryPanel    from '../history/VersionHistory.jsx'
import { exportPageAsMarkdown, exportPageAsHTML }  from '../../lib/importExport.js'
import { saveAsTemplate }     from '../templates/PageTemplates.jsx'
import { useNavigation }      from '../../contexts/NavigationContext.jsx'
import { useShell }           from '../../contexts/ShellContext.js'
import { useToast }           from '../ui/Toast.jsx'
import { CurrentPagePresence } from '../presence/PresenceBar.jsx'

const T = {
  fundo:      '#1C1610',
  superficie: '#2A1F14',
  card:       '#F5EDD6',
  textoSuave: '#B8A088',
  ouro:       '#C9A84C',
  borda:      '#5C3D1E',
}

// ─── ExportMenu ───────────────────────────────────────────────────

function ExportMenu({ page, blocks, onClose }) {
  return (
    <div
      className="absolute right-0 top-full mt-1 w-52 rounded-lg shadow-xl z-50 overflow-hidden"
      style={{ background: T.superficie, border: `1px solid ${T.borda}` }}
    >
      <p
        className="px-3 py-2 text-xs uppercase tracking-widest font-semibold"
        style={{ color: T.textoSuave, borderBottom: `1px solid ${T.borda}` }}
      >
        Exportar página
      </p>
      <button
        onClick={() => { exportPageAsMarkdown(page, blocks); onClose() }}
        className="w-full flex items-center gap-2.5 px-3 py-2.5 text-left hover:bg-white/5 transition-colors"
        style={{ color: T.card }}
      >
        <FileText size={14} style={{ color: T.textoSuave }} />
        <div>
          <p className="text-sm font-serif">Markdown (.md)</p>
          <p className="text-xs" style={{ color: T.textoSuave }}>Para editores de texto</p>
        </div>
      </button>
      <button
        onClick={() => { exportPageAsHTML(page, blocks); onClose() }}
        className="w-full flex items-center gap-2.5 px-3 py-2.5 text-left hover:bg-white/5 transition-colors"
        style={{ color: T.card }}
      >
        <FileCode2 size={14} style={{ color: T.textoSuave }} />
        <div>
          <p className="text-sm font-serif">HTML (.html)</p>
          <p className="text-xs" style={{ color: T.textoSuave }}>Estilizado, abre no navegador</p>
        </div>
      </button>
    </div>
  )
}

const STATUS_TEXT = {
  idle: '', dirty: 'Editando…', saving: 'Salvando…',
  error: 'Não salvo no Drive — tentando de novo ao editar ou com Ctrl+S',
}

function MenuItem({ icon: Icon, onClick, danger, children }) {
  return (
    <button
      onClick={onClick}
      className="w-full flex items-center gap-2.5 px-3 py-2.5 text-left hover:bg-white/5 transition-colors"
      style={{ color: danger ? '#f09090' : T.card }}
    >
      <Icon size={14} style={{ color: danger ? '#f09090' : T.textoSuave }} />
      <span className="text-sm font-serif">{children}</span>
    </button>
  )
}

// ─── PageEditorShell ──────────────────────────────────────────────

export default function PageEditorShell({
  pageId, page, libraryTitle, status, lastSaved, onSave, onRestore, onDelete, children,
}) {
  const { isFavorite, toggleFavorite } = useNavigation()
  const { newPage } = useShell()
  const toast  = useToast()
  const blocks = page.blocks

  const [panel, setPanel] = useState(null)   // 'history' | 'export' | 'more' | null
  const toggle = name => setPanel(p => (p === name ? null : name))
  const close  = () => setPanel(null)
  const showHistory = panel === 'history'
  const showExport  = panel === 'export'
  const showMore    = panel === 'more'

  const saveRef = useRef(onSave)
  saveRef.current = onSave
  useEffect(() => {
    function onKey(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveRef.current() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const statusText = status === 'saved' && lastSaved
    ? `Salvo às ${lastSaved.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
    : STATUS_TEXT[status]
  const fav = isFavorite(pageId)

  // ─── Render ───────────────────────────────────────────────────

  return (
    <div className="flex flex-col h-full" style={{ background: T.fundo }}>
      {/* Topo: breadcrumb + presença + ações */}
      <div
        className="flex items-center justify-between"
        style={{ borderBottom: `1px solid ${T.borda}` }}
      >
        <div className="flex-1 min-w-0">
          <Breadcrumb libraryTitle={libraryTitle} />
        </div>

        <CurrentPagePresence pageId={pageId} />

        {/* Ações */}
        <div className="flex items-center gap-1 px-3 shrink-0">
          <span
            className="text-xs font-sans mr-1" data-testid="save-status" aria-live="polite"
            style={{ color: status === 'error' ? '#f09090' : T.textoSuave }}
          >
            {statusText}
          </span>

          <button
            onClick={() => toggle('history')}
            title="Histórico de versões"
            className="p-1.5 rounded hover:bg-white/10 transition-colors"
            style={{ color: showHistory ? T.ouro : T.textoSuave }}
          >
            <History size={15} />
          </button>

          <div className="relative">
            <button
              onClick={() => toggle('export')}
              title="Exportar"
              className="p-1.5 rounded hover:bg-white/10 transition-colors"
              style={{ color: showExport ? T.ouro : T.textoSuave }}
            >
              <Download size={15} />
            </button>
            {showExport && (
              <>
                <div className="fixed inset-0 z-40" onClick={close} />
                <ExportMenu page={page} blocks={blocks} onClose={close} />
              </>
            )}
          </div>

          <div className="relative">
            <button
              onClick={() => toggle('more')}
              title="Mais ações"
              className="p-1.5 rounded hover:bg-white/10 transition-colors"
              style={{ color: showMore ? T.ouro : T.textoSuave }}
            >
              <MoreHorizontal size={15} />
            </button>
            {showMore && (
              <>
                <div className="fixed inset-0 z-40" onClick={close} />
                <div
                  className="absolute right-0 top-full mt-1 w-52 rounded-lg shadow-xl z-50 overflow-hidden"
                  style={{ background: T.superficie, border: `1px solid ${T.borda}` }}
                >
                  <MenuItem icon={BookMarked} onClick={() => { toggleFavorite(pageId); close() }}>
                    {fav ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
                  </MenuItem>
                  <MenuItem icon={FilePlus2} onClick={() => { close(); newPage(pageId) }}>Nova subpágina</MenuItem>
                  <MenuItem icon={PanelRight} onClick={() => {
                    close()
                    if (saveAsTemplate(page.title, page.icon, blocks)) toast.success('Modelo salvo. Ele aparece ao criar uma página.')
                    else toast.error('Não foi possível salvar o modelo neste navegador.')
                  }}>Salvar como modelo</MenuItem>
                  <MenuItem icon={Trash2} danger onClick={() => { close(); onDelete() }}>Excluir página</MenuItem>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Área principal: editor + painel lateral */}
      <div className="flex flex-1 overflow-hidden">
        <div className="flex-1 overflow-y-auto min-w-0">
          {children}
        </div>

        {showHistory && (
          <div
            className="shrink-0 border-l overflow-hidden max-md:absolute max-md:inset-y-0 max-md:right-0 max-md:z-20"
            style={{ width: 300, borderColor: T.borda }}
          >
            <VersionHistoryPanel
              pageId={pageId}
              currentBlocks={blocks}
              onRestore={onRestore}
              onClose={close}
            />
          </div>
        )}
      </div>
    </div>
  )
}
