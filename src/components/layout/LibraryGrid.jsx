/**
 * LibraryGrid.jsx
 *
 * Tela inicial: exibe todas as bibliotecas do usuário (pastas no Drive raiz),
 * com cards no estilo capa de livro. Permite criar nova biblioteca.
 */

import React, { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Settings2 } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext.jsx'
import { useToast } from '../ui/Toast.jsx'
import Modal from '../ui/Modal.jsx'
import {
  listFolders, createFolder, createFile, readFile, updateFile, findFile, renameFile, trashFile, mapLimit,
} from '../../lib/drive.js'
import { DRIVE_CONCURRENCY, DRIVE_FILE_NAMES, DRIVE_FOLDER_NAMES } from '../../lib/constants.js'
import { safeUrl } from '../../lib/url.js'

const COVER_COLORS = ['#8B4513', '#7A2E2E', '#2F5D50', '#2E4A6B', '#5B3F73', '#8A6A1F', '#3D3A36']

// ─── Card de biblioteca (capa de livro) ───────────────────────────

function LibraryCard({ library, onClick, onEdit }) {
  const icon  = library.meta?.icon  ?? '📚'
  const color = library.meta?.color ?? '#8B4513'

  return (
    <div className="card-livro group">
    <button
      onClick={onClick}
      className="absolute inset-0 w-full flex flex-col items-center justify-end p-3 text-center"
      title={library.name}
    >
      {/* Área de imagem / cor */}
      <div
        className="absolute inset-0"
        style={{
          background: library.meta?.cover
            ? `url("${encodeURI(safeUrl(library.meta.cover))}") center/cover no-repeat`
            : `linear-gradient(160deg, ${color}cc 0%, ${color}44 100%)`,
        }}
      />

      {/* Sobreposição de papel */}
      <div className="absolute inset-0 bg-gradient-to-t from-card/90 via-card/20 to-transparent" />

      {/* Conteúdo */}
      <div className="relative z-10">
        <span className="text-2xl block mb-1">{icon}</span>
        <p className="font-serif text-sm font-semibold text-texto leading-tight truncar-2">
          {library.name || 'Sem título'}
        </p>
        {library.meta?.description && (
          <p className="font-sans text-[10px] text-texto-suave mt-0.5 truncar-2">
            {library.meta.description}
          </p>
        )}
      </div>
    </button>
    <button
      onClick={onEdit}
      title="Editar biblioteca" aria-label={`Editar ${library.name}`}
      className="absolute top-2 right-2 z-10 p-1.5 rounded-full bg-fundo/80 text-card opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
    >
      <Settings2 size={13} />
    </button>
    </div>
  )
}

// ─── Modal de criar / editar biblioteca ────────────────────────────

function LibraryModal({ library, onSave, onDelete, onClose }) {
  const [name, setName]   = useState(library?.name ?? '')
  const [icon, setIcon]   = useState(library?.meta?.icon ?? '📚')
  const [color, setColor] = useState(library?.meta?.color ?? COVER_COLORS[0])
  const [busy, setBusy]   = useState(false)

  async function submit(e) {
    e.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true)
    await onSave({ name: name.trim(), icon: icon.trim() || '📚', color })
    setBusy(false)
  }

  return (
    <Modal onClose={onClose}>
      <form onSubmit={submit} className="bg-card text-texto rounded shadow-livro p-8 w-full max-w-sm flex flex-col gap-5">
        <h2 className="font-serif text-xl font-bold">{library ? 'Editar biblioteca' : 'Nova biblioteca'}</h2>

        <div className="flex items-center gap-3">
          <input
            type="text" value={icon} onChange={e => setIcon(e.target.value)} aria-label="Ícone"
            className="w-12 h-12 text-2xl text-center bg-superficie/10 border border-borda rounded outline-none focus:ring-1 focus:ring-ouro"
            maxLength={8}
          />
          <input
            autoFocus type="text" value={name} onChange={e => setName(e.target.value)}
            placeholder="Nome da biblioteca…"
            className="flex-1 min-w-0 px-3 py-2 bg-superficie/10 border border-borda rounded font-serif text-texto outline-none focus:ring-1 focus:ring-ouro placeholder:text-texto-suave/60 text-sm"
          />
        </div>

        <div className="flex gap-2" role="group" aria-label="Cor da capa">
          {COVER_COLORS.map(c => (
            <button
              key={c} type="button" onClick={() => setColor(c)} aria-label={`Cor ${c}`} aria-pressed={color === c}
              className={`w-7 h-7 rounded-full transition-transform ${color === c ? 'ring-2 ring-offset-2 ring-ouro ring-offset-card' : 'hover:scale-110'}`}
              style={{ background: c }}
            />
          ))}
        </div>

        <div className="flex gap-2 items-center">
          {library && (
            <button type="button" onClick={onDelete} className="text-xs font-sans text-vermelho-erro hover:underline mr-auto">
              Mover para a lixeira
            </button>
          )}
          <button type="button" onClick={onClose} className="ml-auto px-3 py-1.5 rounded text-sm font-sans text-texto-suave hover:bg-black/5">Cancelar</button>
          <button disabled={!name.trim() || busy} className="btn-primario">
            {busy ? 'Salvando…' : library ? 'Salvar' : 'Criar'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ─── Componente principal ──────────────────────────────────────────

export default function LibraryGrid() {
  const { user, signOut }     = useAuth()
  const navigate              = useNavigate()
  const toast                 = useToast()
  const [libraries, setLibraries] = useState([])
  const [loading, setLoading]     = useState(true)
  const [editing, setEditing]     = useState(null) // biblioteca | 'new' | null

  // ── Carrega bibliotecas (pastas no root do Drive) ──────────────
  const loadLibraries = useCallback(async () => {
    setLoading(true)
    try {
      const folders = await listFolders('root')
      setLibraries(await mapLimit(folders, DRIVE_CONCURRENCY, async folder => {
        try {
          const metaFile = await findFile(folder.id, DRIVE_FILE_NAMES.META)
          const meta     = metaFile ? await readFile(metaFile.id) : null
          return { id: folder.id, name: meta?.name ?? folder.name, metaFileId: metaFile?.id, meta }
        } catch {
          return { id: folder.id, name: folder.name, meta: null }
        }
      }))
    } catch (err) {
      console.error('[LibraryGrid] Erro ao carregar bibliotecas:', err)
      toast.error('Erro ao carregar bibliotecas.')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => { loadLibraries() }, [loadLibraries])

  // ── Criar / editar / excluir ───────────────────────────────────
  async function handleSave({ name, icon, color }) {
    const library = editing === 'new' ? null : editing
    const now = new Date().toISOString()
    try {
      if (library) {
        // Relê antes de gravar para não perder a ordem das páginas
        const current = library.metaFileId ? await readFile(library.metaFileId) : { id: library.id, createdAt: now }
        const meta = { ...current, name, icon, color, updatedAt: now }
        if (library.metaFileId) await updateFile(library.metaFileId, meta)
        else await createFile(library.id, DRIVE_FILE_NAMES.META, meta)
        if (name !== library.name) await renameFile(library.id, name)
      } else {
        const folder = await createFolder('root', name)
        await Promise.all(Object.values(DRIVE_FOLDER_NAMES).map(sub => createFolder(folder.id, sub)))
        await createFile(folder.id, DRIVE_FILE_NAMES.META, {
          id: folder.id, name, icon, color, description: '', cover: null, createdAt: now, updatedAt: now,
        })
        toast.success(`Biblioteca "${name}" criada!`)
      }
      setEditing(null)
      loadLibraries()
    } catch (err) {
      console.error('[LibraryGrid] Erro ao salvar biblioteca:', err)
      toast.error('Não foi possível salvar a biblioteca.')
    }
  }

  async function handleDelete() {
    if (!window.confirm(`Mover "${editing.name}" e todo o seu conteúdo para a lixeira do Google Drive?\n\nVocê pode recuperar por lá em até 30 dias.`)) return
    try {
      await trashFile(editing.id)
      setLibraries(prev => prev.filter(l => l.id !== editing.id))
      setEditing(null)
      toast.info('Biblioteca movida para a lixeira do Drive.')
    } catch (err) {
      console.error('[LibraryGrid] Erro ao excluir:', err)
      toast.error('Não foi possível excluir a biblioteca.')
    }
  }

  // ── Render ─────────────────────────────────────────────────────
  return (
    <div className="min-h-dvh bg-fundo">
      {/* Header */}
      <header className="border-b border-borda bg-superficie/50 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-2xl">📚</span>
          <h1 className="font-serif text-xl text-card font-bold">Biblioteca</h1>
        </div>
        <div className="flex items-center gap-3">
          {user?.picture && (
            <img src={user.picture} alt={user.name} referrerPolicy="no-referrer" className="w-8 h-8 rounded-full border-2 border-borda" />
          )}
          <span className="text-sm font-sans text-texto-suave hidden sm:inline">{user?.name}</span>
          <button onClick={signOut} className="btn-ghost text-sm">Sair</button>
        </div>
      </header>

      {/* Conteúdo */}
      <main className="max-w-5xl mx-auto px-6 py-10">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h2 className="font-serif text-2xl text-card font-semibold">Suas Bibliotecas</h2>
            <p className="font-sans text-sm text-texto-suave mt-1">
              {libraries.length} {libraries.length === 1 ? 'biblioteca' : 'bibliotecas'}
            </p>
          </div>
          <button onClick={() => setEditing('new')} className="btn-primario flex items-center gap-2">
            <span>+</span> Nova Biblioteca
          </button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <span className="text-4xl animate-pulse">📚</span>
          </div>
        ) : libraries.length === 0 ? (
          <div className="text-center py-20">
            <span className="text-6xl block mb-4">📭</span>
            <p className="font-serif text-xl text-card/70 mb-2">Nenhuma biblioteca ainda</p>
            <p className="font-sans text-sm text-texto-suave mb-6">
              Crie sua primeira biblioteca para começar a escrever
            </p>
            <button onClick={() => setEditing('new')} className="btn-primario">
              + Criar primeira biblioteca
            </button>
          </div>
        ) : (
          /* Prateleira */
          <div className="prateleira pb-8">
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-4 pt-4">
              {libraries.map(lib => (
                <LibraryCard
                  key={lib.id}
                  library={lib}
                  onClick={() => navigate(`/biblioteca/${lib.id}`)}
                  onEdit={() => setEditing(lib)}
                />
              ))}
              {/* Card de nova biblioteca */}
              <button
                onClick={() => setEditing('new')}
                className="
                  aspect-[2/3] border-2 border-dashed border-borda/40
                  rounded flex flex-col items-center justify-center gap-2
                  hover:border-ouro/60 hover:bg-white/5
                  transition-colors text-texto-suave hover:text-ouro
                "
              >
                <span className="text-3xl">+</span>
                <span className="text-xs font-sans">Nova</span>
              </button>
            </div>
          </div>
        )}
      </main>

      {editing && (
        <LibraryModal
          library={editing === 'new' ? null : editing}
          onSave={handleSave}
          onDelete={handleDelete}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}
