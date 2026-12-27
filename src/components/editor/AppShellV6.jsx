/**
 * AppShellV6.jsx — Moldura de uma biblioteca
 *
 * Barra lateral, barra superior, painel de comentários e janelas globais
 * (busca, modelos, importação, compartilhamento). A tela aberta entra como
 * `children` e usa useShell() para acionar essas partes.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useMatch, useNavigate } from 'react-router-dom'
import { Search, Upload, Share2, MessageSquare } from 'lucide-react'
import { useAuth }               from '../../contexts/AuthContext.jsx'
import { useLibrary }            from '../../contexts/LibraryContext.jsx'
import { NavigationProvider }    from '../../contexts/NavigationContext.jsx'
import { CollaborationProvider, useCollaboration } from '../../contexts/CollaborationContext.jsx'
import { ShellContext }          from '../../contexts/ShellContext.js'
import { useToast }              from '../ui/Toast.jsx'
import Loading                   from '../ui/Loading.jsx'
import Sidebar                   from '../sidebar/Sidebar.jsx'
import GlobalSearch              from '../search/GlobalSearch.jsx'
import ImportModal               from '../search/ImportModal.jsx'
import TemplatePickerModal       from '../templates/PageTemplates.jsx'
import NewDatabaseModal          from '../layout/NewDatabaseModal.jsx'
import SharingModal              from '../sharing/SharingModal.jsx'
import CommentsPanel             from '../comments/CommentsPanel.jsx'
import PresenceBar               from '../presence/PresenceBar.jsx'

const isMac = /Mac|iPhone|iPad/.test(navigator.platform ?? '')

function TopButton({ icon: Icon, label, active, children, ...props }) {
  return (
    <button
      {...props}
      aria-label={label}
      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs hover:bg-white/10 transition-colors font-serif ${active ? 'text-ouro' : 'text-texto-suave'}`}
    >
      <Icon size={13} />
      <span className="max-lg:hidden">{label}</span>
      {children}
    </button>
  )
}

// ─── Inner — acessa os contextos de navegação e colaboração ───────

function ShellInner({ activePageId, children }) {
  const { libId, meta, createPage, createDatabase } = useLibrary()
  const { currentUser } = useAuth()
  const { getComments } = useCollaboration()
  const navigate = useNavigate()
  const toast    = useToast()

  const [modal, setModal]           = useState(null)   // 'search' | 'import' | 'share' | 'database' | { template: parentId }
  const [commentsOpen, setComments] = useState(false)
  const [commentTarget, setCommentTarget] = useState(null)   // { blockId, text }
  const [csvTarget, setCsvTarget]   = useState(null)

  const close = useCallback(() => setModal(null), [])
  const openCount = activePageId ? getComments(activePageId).filter(c => !c.resolved).length : 0

  useEffect(() => { setCommentTarget(null) }, [activePageId])

  useEffect(() => {
    function onKey(e) {
      if (!(e.ctrlKey || e.metaKey)) return
      const key = e.key.toLowerCase()
      if (key === 'k' && !e.shiftKey) { e.preventDefault(); setModal('search') }
      if (key === 'm' && e.shiftKey)  { e.preventDefault(); setComments(o => !o) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const handleNewPage = useCallback(async (options) => {
    try {
      const id = await createPage(options)
      navigate(`/biblioteca/${libId}/pagina/${id}`)
    } catch (err) {
      console.error('[Shell] Erro ao criar página:', err)
      toast.error('Não foi possível criar a página.')
    }
  }, [createPage, libId, navigate, toast])

  async function handleNewDatabase(options) {
    try {
      const db = await createDatabase(options)
      setModal(null)
      navigate(`/biblioteca/${libId}/database/${db.folderId}`)
    } catch (err) {
      console.error('[Shell] Erro ao criar estante:', err)
      toast.error('Não foi possível criar a estante.')
    }
  }

  const shell = useMemo(() => ({
    newPage:     (parentId = null) => setModal({ template: parentId }),
    newDatabase: () => setModal('database'),
    openComments: (target = null) => { setCommentTarget(target); setComments(true) },
    setCsvTarget,
  }), [])

  return (
    <ShellContext.Provider value={shell}>
      <div className="flex h-dvh overflow-hidden bg-fundo">
        <Sidebar onNewPage={shell.newPage} onNewDatabase={shell.newDatabase} />

        <div className="flex-1 flex flex-col overflow-hidden min-w-0">
          <div className="flex items-center justify-between gap-2 px-3 py-1 shrink-0 bg-superficie border-b border-borda">
            <PresenceBar currentUser={currentUser} />
            <div className="flex items-center gap-1">
              {activePageId && (
                <TopButton
                  icon={MessageSquare} label="Comentários" active={commentsOpen}
                  onClick={() => setComments(o => !o)} title={`Comentários (${isMac ? '⌘' : 'Ctrl'}+Shift+M)`}
                >
                  {openCount > 0 && <span className="px-1.5 rounded-full bg-destaque text-card">{openCount}</span>}
                </TopButton>
              )}
              <TopButton icon={Share2} label="Compartilhar" onClick={() => setModal('share')} title="Compartilhar biblioteca" />
              <TopButton icon={Upload} label="Importar" onClick={() => setModal('import')} title="Importar Markdown ou CSV" />
              <TopButton icon={Search} label="Buscar" onClick={() => setModal('search')} title="Buscar em toda a biblioteca">
                <kbd className="max-lg:hidden ml-1 px-1 py-0.5 rounded bg-fundo/60 border border-borda">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
              </TopButton>
            </div>
          </div>

          <div className="flex flex-1 overflow-hidden relative">
            <div className="flex-1 overflow-hidden min-w-0">{children}</div>
            {commentsOpen && activePageId && (
              <div className="shrink-0 border-l border-borda overflow-hidden w-80 max-md:absolute max-md:inset-y-0 max-md:right-0 max-md:z-20">
                <CommentsPanel
                  key={activePageId} pageId={activePageId} currentUser={currentUser}
                  target={commentTarget} onClearTarget={() => setCommentTarget(null)}
                  onClose={() => { setComments(false); setCommentTarget(null) }}
                />
              </div>
            )}
          </div>
        </div>

        {modal === 'search' && <GlobalSearch onClose={close} />}
        {modal === 'share' && <SharingModal onClose={close} libraryTitle={meta?.name} />}
        {modal === 'database' && <NewDatabaseModal onConfirm={handleNewDatabase} onClose={close} />}
        {modal === 'import' && (
          <ImportModal
            onClose={close}
            csvTarget={csvTarget}
            onImportPage={({ title, blocks }) => handleNewPage({ title, blocks })}
          />
        )}
        {modal?.template !== undefined && (
          <TemplatePickerModal
            onClose={close}
            onSelect={tpl => {
              close()
              handleNewPage({ icon: tpl.icon, blocks: tpl.blocks, parentId: modal.template })
            }}
          />
        )}
      </div>
    </ShellContext.Provider>
  )
}

export default function AppShellV6({ children }) {
  const { libId, pages, databases, loading, error, pagesFolderId, reload, savePageTree } = useLibrary()
  const { currentUser } = useAuth()
  const navigate = useNavigate()

  const pageId = useMatch('/biblioteca/:libId/pagina/:pageId')?.params.pageId ?? null
  const dbId   = useMatch('/biblioteca/:libId/database/:dbId')?.params.dbId ?? null

  if (loading) return <Loading full />

  if (error) {
    return (
      <div className="min-h-dvh bg-fundo flex flex-col items-center justify-center gap-4 p-6 text-center">
        <span className="text-5xl">📭</span>
        <p className="font-serif text-card text-lg">{error}</p>
        <div className="flex gap-2">
          <button onClick={reload} className="btn-primario">Tentar de novo</button>
          <button onClick={() => navigate('/')} className="btn-secundario">← Suas bibliotecas</button>
        </div>
      </div>
    )
  }

  return (
    <NavigationProvider
      libraryId={libId}
      activeId={pageId ?? dbId}
      pages={pages}
      databases={databases}
      onPagesChange={savePageTree}
    >
      <CollaborationProvider
        libraryId={libId}
        pagesFolderId={pagesFolderId}
        currentUser={currentUser}
        activePageId={pageId}
      >
        <ShellInner activePageId={pageId}>{children}</ShellInner>
      </CollaborationProvider>
    </NavigationProvider>
  )
}
