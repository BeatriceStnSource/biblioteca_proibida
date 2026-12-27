/**
 * LibraryContext.jsx — Dados da biblioteca aberta
 *
 * Carrega uma única vez metadados, páginas e estantes, e mantém tudo em
 * memória enquanto se navega entre páginas da mesma biblioteca.
 *
 * A hierarquia e a ordem das páginas ficam em _meta.json (pageTree), e não
 * dentro de cada página: arrastar na barra lateral nunca reescreve conteúdo.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  listFiles, readFile, createFile, updateFile, trashFile, findFile,
  ensureFolder, uploadAsset as driveUpload, mapLimit,
} from '../lib/drive.js'
import { listDatabases, createDatabase as driveCreateDatabase } from '../lib/database.js'
import { createBlock, cloneBlocks, normalizeBlocks, blocksToText } from '../lib/blocks.js'
import { cacheMeta, getCachedMeta, cachePage, invalidatePage } from '../lib/cache.js'
import { DRIVE_CONCURRENCY, DRIVE_FILE_NAMES, DRIVE_FOLDER_NAMES } from '../lib/constants.js'
import { useWriteQueue } from '../hooks/useWriteQueue.js'
import { useToast } from '../components/ui/Toast.jsx'

const LibraryContext = createContext(null)

export function useLibrary() {
  const ctx = useContext(LibraryContext)
  if (!ctx) throw new Error('useLibrary deve ser usado dentro de LibraryProvider')
  return ctx
}

/** Título, ícone e texto de uma página; só relê do Drive se ela mudou. */
async function readPageSummary(file) {
  const cached = await getCachedMeta(file.id)
  if (cached?.modifiedTime === file.modifiedTime) return cached
  try {
    const data = await readFile(file.id)
    const summary = {
      modifiedTime: file.modifiedTime,
      title: data.title ?? '',
      icon:  data.icon ?? null,
      text:  blocksToText(normalizeBlocks(data.blocks)),
    }
    await cacheMeta(file.id, summary)
    return summary
  } catch (err) {
    console.error('[Library] Página ilegível:', file.name, err)
    return null
  }
}

export function LibraryProvider({ libId, children }) {
  const toast = useToast()

  const [meta, setMeta]           = useState(null)
  const [rawPages, setRawPages]   = useState([])
  const [databases, setDatabases] = useState([])
  const [loading, setLoading]     = useState(true)
  const [error, setError]         = useState(null)
  const [pagesFolderId, setPagesFolderId] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)

  const metaRef    = useRef(null)
  const metaFileId = useRef(null)
  const queue      = useWriteQueue(800, () => toast.error('Não foi possível salvar as alterações da biblioteca.'))

  // ── Carregamento ───────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      setError(null)
      try {
        const files    = await listFiles(libId)
        const metaFile = files.find(f => f.name === DRIVE_FILE_NAMES.META)
        const pagesDir = files.find(f => f.name === DRIVE_FOLDER_NAMES.PAGES)
        const dbsDir   = files.find(f => f.name === DRIVE_FOLDER_NAMES.DATABASES)

        const [metaData, pages, dbs] = await Promise.all([
          metaFile ? readFile(metaFile.id) : null,
          pagesDir ? listFiles(pagesDir.id, 'application/json').then(list => mapLimit(
            list.filter(f => !f.name.endsWith('_comments.json')),
            DRIVE_CONCURRENCY,
            async f => {
              const s = await readPageSummary(f)
              return s && { id: f.id, createdTime: f.createdTime, ...s, modifiedTime: f.modifiedTime }
            },
          )) : [],
          dbsDir ? listDatabases(dbsDir.id) : [],
        ])
        if (cancelled) return

        metaFileId.current = metaFile?.id ?? null
        metaRef.current = metaData ?? { id: libId, name: 'Biblioteca', icon: '📚' }
        setMeta(metaRef.current)
        setPagesFolderId(pagesDir?.id ?? null)
        setRawPages(pages.filter(Boolean))
        setDatabases(dbs)
      } catch (err) {
        console.error('[Library] Erro ao carregar:', err)
        if (!cancelled) setError(err.status === 404
          ? 'Esta biblioteca não existe mais ou você não tem acesso a ela.'
          : 'Não foi possível carregar a biblioteca. Verifique sua conexão.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [libId, reloadKey])

  // ── Metadados da biblioteca ────────────────────────────────────
  const updateMeta = useCallback((patch) => {
    metaRef.current = { ...metaRef.current, ...patch, updatedAt: new Date().toISOString() }
    setMeta(metaRef.current)
    queue.schedule('meta', async () => {
      if (metaFileId.current) await updateFile(metaFileId.current, metaRef.current)
      else metaFileId.current = (await createFile(libId, DRIVE_FILE_NAMES.META, metaRef.current)).id
    })
  }, [libId, queue])

  // ── Páginas (com posição na árvore) ────────────────────────────
  const pages = useMemo(() => {
    const tree = meta?.pageTree ?? {}
    return [...rawPages]
      .sort((a, b) => String(a.createdTime).localeCompare(String(b.createdTime)))
      .map((p, i) => ({ ...p, parentId: tree[p.id]?.parentId ?? null, order: tree[p.id]?.order ?? 1000 + i }))
  }, [rawPages, meta?.pageTree])
  const pagesRef = useRef(pages)
  pagesRef.current = pages

  /** Grava hierarquia e ordem a partir da lista de páginas. */
  const savePageTree = useCallback((list) => {
    updateMeta({ pageTree: Object.fromEntries(list.map(p => [p.id, { parentId: p.parentId ?? null, order: p.order }])) })
  }, [updateMeta])

  const createPage = useCallback(async ({ title = '', icon = '📄', blocks, parentId = null } = {}) => {
    const folder = pagesFolderId ?? await ensureFolder(libId, DRIVE_FOLDER_NAMES.PAGES)
    setPagesFolderId(folder)

    const now  = new Date().toISOString()
    const id   = crypto.randomUUID()
    const data = {
      id, title, icon, cover: null,
      blocks: blocks?.length ? cloneBlocks(normalizeBlocks(blocks)) : [createBlock()],
      createdAt: now, updatedAt: now,
    }
    const file = await createFile(folder, `${id}.json`, data)
    await cachePage(file.id, data)

    const siblings = pagesRef.current.filter(p => p.parentId === parentId)
    const order    = siblings.reduce((max, p) => Math.max(max, p.order), -1) + 1
    setRawPages(prev => [...prev, {
      id: file.id, title, icon, text: blocksToText(data.blocks),
      createdTime: file.createdTime ?? now, modifiedTime: file.modifiedTime ?? now,
    }])
    updateMeta({ pageTree: { ...metaRef.current?.pageTree, [file.id]: { parentId, order } } })
    return file.id
  }, [libId, pagesFolderId, updateMeta])

  /** Reflete na lista o que o editor mudou (o editor é quem grava a página). */
  const patchPage = useCallback((id, patch) => {
    setRawPages(prev => prev.map(p => (p.id === id ? { ...p, ...patch } : p)))
  }, [])

  const deletePage = useCallback(async (id) => {
    await trashFile(id)
    const parentId = pagesRef.current.find(p => p.id === id)?.parentId ?? null
    // Subpáginas sobem um nível em vez de sumir junto
    savePageTree(pagesRef.current.filter(p => p.id !== id).map(p => (p.parentId === id ? { ...p, parentId } : p)))
    setRawPages(prev => prev.filter(p => p.id !== id))
    invalidatePage(id)
    if (pagesFolderId) {
      findFile(pagesFolderId, `${id}_comments.json`, { background: true })
        .then(f => f && trashFile(f.id)).catch(() => {})
    }
  }, [pagesFolderId, savePageTree])

  // ── Estantes ───────────────────────────────────────────────────
  const createDatabase = useCallback(async (options) => {
    const db = await driveCreateDatabase(libId, options)
    setDatabases(prev => [...prev, db])
    return db
  }, [libId])

  const patchDatabase = useCallback((folderId, patch) => {
    setDatabases(prev => prev.map(d => (d.folderId === folderId
      ? { ...d, ...(typeof patch === 'function' ? patch(d) : patch) } : d)))
  }, [])

  const deleteDatabase = useCallback(async (folderId) => {
    await trashFile(folderId)
    setDatabases(prev => prev.filter(d => d.folderId !== folderId))
  }, [])

  // ── Arquivos (imagens, anexos) ─────────────────────────────────
  const assetsFolder = useRef(null)
  const uploadAsset = useCallback(async (file) => {
    assetsFolder.current ??= ensureFolder(libId, DRIVE_FOLDER_NAMES.ASSETS)
    try {
      return await driveUpload(await assetsFolder.current, file)
    } catch (err) {
      assetsFolder.current = null
      throw err
    }
  }, [libId])

  const reload = useCallback(() => setReloadKey(k => k + 1), [])

  const value = useMemo(() => ({
    libId, meta, pages, databases, loading, error, pagesFolderId,
    reload, updateMeta,
    createPage, patchPage, deletePage, savePageTree,
    createDatabase, patchDatabase, deleteDatabase,
    uploadAsset,
  }), [libId, meta, pages, databases, loading, error, pagesFolderId, reload, updateMeta,
    createPage, patchPage, deletePage, savePageTree, createDatabase, patchDatabase, deleteDatabase, uploadAsset])

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>
}
