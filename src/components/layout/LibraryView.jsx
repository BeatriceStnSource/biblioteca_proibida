/**
 * LibraryView.jsx — Início de uma biblioteca: estantes e páginas
 */

import React, { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Trash2 } from 'lucide-react'
import { useLibrary } from '../../contexts/LibraryContext.jsx'
import { useNavigation } from '../../contexts/NavigationContext.jsx'
import { useShell } from '../../contexts/ShellContext.js'
import { useToast } from '../ui/Toast.jsx'
import { formatDateBR } from '../../lib/dates.js'

// ─── Linha (página ou estante) ────────────────────────────────────

function Row({ icon, title, detail, badge, onOpen, onDelete, deleteLabel }) {
  return (
    <div className="flex items-center rounded hover:bg-superficie/60 transition-colors group">
      <button onClick={onOpen} className="flex-1 min-w-0 flex items-center gap-3 px-4 py-3 text-left">
        <span className="text-xl shrink-0">{icon}</span>
        <span className="flex-1 min-w-0">
          <span className="block font-serif text-card text-sm font-medium truncate group-hover:text-ouro transition-colors">{title || 'Sem título'}</span>
          {badge && <span className="block text-xs font-sans text-texto-suave">{badge}</span>}
        </span>
        <span className="text-xs font-sans text-texto-suave shrink-0">{detail}</span>
      </button>
      <button
        onClick={onDelete} title={deleteLabel} aria-label={deleteLabel}
        className="p-2 mr-2 rounded text-texto-suave hover:text-vermelho-erro opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
      >
        <Trash2 size={15} />
      </button>
    </div>
  )
}

const TABS = [
  { key: 'all',       label: 'Tudo' },
  { key: 'pages',     label: 'Páginas' },
  { key: 'databases', label: 'Estantes' },
]

export default function LibraryView() {
  const { meta, pages, databases, deletePage, deleteDatabase } = useLibrary()
  const { openPage, openDatabase } = useNavigation()
  const shell    = useShell()
  const navigate = useNavigate()
  const toast    = useToast()
  const [tab, setTab] = useState('all')

  const recent = useMemo(
    () => [...pages].sort((a, b) => String(b.modifiedTime).localeCompare(String(a.modifiedTime))),
    [pages])

  const showPages     = tab !== 'databases'
  const showDatabases = tab !== 'pages'
  const isEmpty = (!showPages || pages.length === 0) && (!showDatabases || databases.length === 0)

  async function confirmDelete(what, name, action) {
    if (!window.confirm(`Mover ${what} "${name || 'Sem título'}" para a lixeira do Google Drive?\n\nVocê pode recuperar por lá em até 30 dias.`)) return
    try {
      await action()
      toast.info('Movido para a lixeira do Drive.')
    } catch (err) {
      console.error('[LibraryView] Erro ao excluir:', err)
      toast.error('Não foi possível excluir.')
    }
  }

  return (
    <div className="h-full overflow-y-auto bg-fundo">
      <header className="border-b border-borda bg-superficie/50 px-6 py-4 flex items-center gap-4">
        <button onClick={() => navigate('/')} className="text-texto-suave hover:text-card transition-colors font-sans text-sm">
          ← Bibliotecas
        </button>
        <h1 className="font-serif text-lg text-card font-semibold truncate">
          <span className="mr-2">{meta?.icon ?? '📚'}</span>{meta?.name ?? 'Biblioteca'}
        </h1>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
        <div className="flex flex-wrap items-center gap-y-2 mb-6 border-b border-borda/50">
          {TABS.map(t => (
            <button
              key={t.key} onClick={() => setTab(t.key)}
              className={`px-4 py-2 text-sm font-sans border-b-2 transition-colors -mb-px ${
                tab === t.key ? 'border-ouro text-ouro' : 'border-transparent text-texto-suave hover:text-card'}`}
            >
              {t.label}
            </button>
          ))}
          <div className="ml-auto flex items-center gap-2 pb-1.5">
            <button onClick={() => shell.newPage()} className="btn-primario py-1.5">+ Nova página</button>
            <button onClick={() => shell.newDatabase()} className="btn-secundario py-1.5">+ Nova estante</button>
          </div>
        </div>

        {showDatabases && databases.length > 0 && (
          <section className="mb-6">
            {tab === 'all' && <h2 className="text-xs font-sans text-texto-suave uppercase tracking-wide px-4 mb-1">Estantes</h2>}
            <div className="flex flex-col divide-y divide-borda/30">
              {databases.map(db => (
                <Row
                  key={db.folderId} icon={db.schema.icon ?? '🗂️'} title={db.schema.title}
                  badge={`Estante · ${db.itemCount ?? 0} ${db.itemCount === 1 ? 'item' : 'itens'}`}
                  onOpen={() => openDatabase(db.folderId)} deleteLabel="Excluir estante"
                  onDelete={() => confirmDelete('a estante', db.schema.title, () => deleteDatabase(db.folderId))}
                />
              ))}
            </div>
          </section>
        )}

        {showPages && pages.length > 0 && (
          <section>
            {tab === 'all' && databases.length > 0 && <h2 className="text-xs font-sans text-texto-suave uppercase tracking-wide px-4 mb-1">Páginas</h2>}
            <div className="flex flex-col divide-y divide-borda/30">
              {recent.map(page => (
                <Row
                  key={page.id} icon={page.icon ?? '📄'} title={page.title}
                  detail={formatDateBR(page.modifiedTime, { day: '2-digit', month: 'short' })}
                  onOpen={() => openPage(page.id)} deleteLabel="Excluir página"
                  onDelete={() => confirmDelete('a página', page.title, () => deletePage(page.id))}
                />
              ))}
            </div>
          </section>
        )}

        {isEmpty && (
          <div className="text-center py-20">
            <span className="text-5xl block mb-3">📭</span>
            <p className="font-serif text-lg text-card/80">
              {tab === 'databases' ? 'Nenhuma estante ainda' : tab === 'pages' ? 'Nenhuma página ainda' : 'Biblioteca vazia'}
            </p>
            <p className="font-sans text-sm text-texto-suave mt-1">
              Páginas guardam textos; estantes guardam coleções, como livros lidos ou personagens.
            </p>
          </div>
        )}
      </main>
    </div>
  )
}
