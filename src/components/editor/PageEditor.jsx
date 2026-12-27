/**
 * PageEditor.jsx — Carrega, edita e salva uma página
 *
 * Abertura: mostra a cópia local na hora e depois confere o Drive. Um
 * rascunho que não chegou a ser enviado (aba fechada, sem internet) é
 * recuperado; se o Drive tiver algo mais novo, o rascunho vai ao histórico.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

import { PageHeader }  from './PageHeader.jsx'
import BlockEditor     from './BlockEditor.jsx'
import PageEditorShell from './PageEditorShell.jsx'
import Loading         from '../ui/Loading.jsx'

import { useAutoSave }      from '../../hooks/useAutoSave.js'
import { useLibrary }       from '../../contexts/LibraryContext.jsx'
import { useNavigation }    from '../../contexts/NavigationContext.jsx'
import { useCollaboration } from '../../contexts/CollaborationContext.jsx'
import { useShell }         from '../../contexts/ShellContext.js'
import { useToast }         from '../ui/Toast.jsx'
import { readFile }         from '../../lib/drive.js'
import { getCachedPage, cachePage } from '../../lib/cache.js'
import { createBlock, normalizeBlocks, blocksToText } from '../../lib/blocks.js'

function normalize(data) {
  const blocks = normalizeBlocks(data.blocks)
  return { ...data, title: data.title ?? '', blocks: blocks.length ? blocks : [createBlock()] }
}

export default function PageEditor() {
  const { pageId } = useParams()
  return <Editor key={pageId} pageId={pageId} />
}

function Editor({ pageId }) {
  const { libId, meta, patchPage, deletePage } = useLibrary()
  const { saveVersion }          = useNavigation()
  const { getBlockCommentCount } = useCollaboration()
  const shell    = useShell()
  const navigate = useNavigate()
  const toast    = useToast()

  const [page, setPage]   = useState(null)
  const [error, setError] = useState(null)
  const pageRef = useRef(null)
  const edited  = useRef(false)
  const bodyRef = useRef(null)

  const show = useCallback((next) => {
    pageRef.current = next
    setPage(next)
  }, [])

  // ── Salvamento ─────────────────────────────────────────────────
  const { status, lastSaved, markDirty, flush } = useAutoSave(pageId, pageRef, saved => {
    pageRef.current = { ...pageRef.current, updatedAt: saved.updatedAt }
    patchPage(pageId, { text: blocksToText(saved.blocks), modifiedTime: saved.updatedAt })
    saveVersion(pageId, saved.blocks)
  })

  const edit = useCallback((patch) => {
    if (!edited.current) {
      edited.current = true
      saveVersion(pageId, pageRef.current.blocks, { label: 'Antes de editar' })
    }
    show({ ...pageRef.current, ...patch })
    markDirty()
    if ('title' in patch || 'icon' in patch) patchPage(pageId, patch)
  }, [markDirty, pageId, patchPage, saveVersion, show])

  // ── Carregamento ───────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false

    async function load() {
      const cached = await getCachedPage(pageId)
      if (cancelled) return
      if (cached) show(normalize(cached.data))

      let remote
      try {
        remote = normalize(await readFile(pageId))
      } catch (err) {
        console.error('[PageEditor] Erro ao carregar:', err)
        if (cancelled) return
        if (err.status === 404) setError('Esta página não existe mais ou foi para a lixeira.')
        else if (cached) toast.warn('Sem conexão com o Drive. Mostrando a cópia deste navegador.')
        else setError('Não foi possível carregar a página. Verifique sua conexão.')
        return
      }
      if (cancelled) return

      const draft = cached?.pending ? normalize(cached.data) : null
      if (edited.current) {
        // Já começou a editar a cópia local: ela continua valendo
        if (cached.data.updatedAt !== remote.updatedAt) saveVersion(pageId, remote.blocks, { label: 'Versão que estava no Drive', force: true })
        return
      }
      if (draft && String(draft.updatedAt ?? '') >= String(remote.updatedAt ?? '')) {
        edited.current = true
        show(draft)
        markDirty()
        toast.info('Recuperamos alterações que ainda não tinham sido salvas no Drive.')
        return
      }
      if (draft) {
        saveVersion(pageId, draft.blocks, { label: 'Rascunho não enviado', force: true })
        toast.warn('Esta página foi alterada em outro lugar. Seu rascunho está no histórico de versões.', 7000)
      }
      show(remote)
      cachePage(pageId, remote)
    }
    load()
    return () => { cancelled = true }
  }, [pageId, markDirty, saveVersion, show, toast])

  // ── Ações ──────────────────────────────────────────────────────

  async function handleSave() {
    try {
      await flush()
      await saveVersion(pageId, pageRef.current.blocks, { label: 'Salvo manualmente', force: true })
    } catch { toast.error('Não foi possível salvar no Drive. Uma cópia está guardada neste navegador.') }
  }

  async function handleRestore(blocks) {
    await saveVersion(pageId, pageRef.current.blocks, { label: 'Antes de restaurar', force: true })
    edit({ blocks: normalizeBlocks(blocks) })
    toast.success('Versão restaurada.')
  }

  async function handleDelete() {
    if (!window.confirm(`Mover "${page.title || 'Sem título'}" para a lixeira do Google Drive?\n\nVocê pode recuperar por lá em até 30 dias.`)) return
    try {
      await deletePage(pageId)
      toast.info('Página movida para a lixeira do Drive.')
      navigate(`/biblioteca/${libId}`)
    } catch {
      toast.error('Não foi possível excluir a página.')
    }
  }

  const commentCount = useCallback(id => getBlockCommentCount(pageId, id), [getBlockCommentCount, pageId])
  const handleBlocks = useCallback(blocks => edit({ blocks }), [edit])

  // ── Render ─────────────────────────────────────────────────────

  if (error) {
    return (
      <div className="h-full bg-fundo flex flex-col items-center justify-center gap-4 p-6 text-center">
        <span className="text-4xl">⚠️</span>
        <p className="font-serif text-card">{error}</p>
        <button onClick={() => navigate(`/biblioteca/${libId}`)} className="btn-primario">← Voltar à biblioteca</button>
      </div>
    )
  }
  if (!page) return <Loading icon="📖" />

  return (
    <PageEditorShell
      pageId={pageId} page={page} libraryTitle={meta?.name}
      status={status} lastSaved={lastSaved}
      onSave={handleSave} onRestore={handleRestore} onDelete={handleDelete}
    >
      <div className="min-h-full bg-card">
        <div ref={bodyRef} className="max-w-3xl mx-auto px-14 max-sm:px-10 pt-10 pb-24">
          <PageHeader
            icon={page.icon} cover={page.cover} title={page.title}
            onIconChange={icon => edit({ icon })}
            onCoverChange={cover => edit({ cover })}
            onTitleChange={title => edit({ title })}
            onEnter={() => bodyRef.current?.querySelector('[data-rich], textarea[data-code]')?.focus()}
          />
          <BlockEditor
            blocks={page.blocks}
            onChange={handleBlocks}
            commentCount={commentCount}
            onOpenComments={shell.openComments}
            onComment={(block, text) => shell.openComments({ blockId: block.id, text })}
          />
        </div>
      </div>
    </PageEditorShell>
  )
}
