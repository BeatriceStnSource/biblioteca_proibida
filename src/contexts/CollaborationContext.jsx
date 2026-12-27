/**
 * CollaborationContext.jsx — Fase 6: Colaboração
 *
 * Gerencia colaboração sem backend próprio — tudo via Google Drive + polling.
 *
 * ┌─────────────────────────────────────────────────────────────────┐
 * │  DECISÃO DE ARQUITETURA — GitHub Pages sem backend              │
 * │                                                                 │
 * │  Optamos por NÃO exigir servidor externo nesta fase, usando:   │
 * │                                                                 │
 * │  1. Compartilhamento: Drive Permissions API (nativo, sem back)  │
 * │  2. Comentários: arquivo _comments.json no Drive + polling      │
 * │     (30s por padrão). Não é tempo real de verdade, mas         │
 * │     funciona sem WebSocket ou servidor coordenador.            │
 * │  3. Presença: arquivo _presence.json no Drive + polling 15s.   │
 * │     Cada usuário atualiza seu próprio registro; os outros veem  │
 * │     quem está "online" nos últimos 45s.                        │
 * │                                                                 │
 * │  Limitação conhecida: latência de ~15-30s para ver mudanças    │
 * │  de outros usuários. Aceitável para um documento colaborativo   │
 * │  leve; não adequado para edição simultânea com merge CRDT.     │
 * │                                                                 │
 * │  Se no futuro quiser real-time de verdade: adicionar           │
 * │  Cloudflare Workers + Durable Objects ou Supabase Realtime,    │
 * │  sem mudar a interface pública deste contexto.                 │
 * └─────────────────────────────────────────────────────────────────┘
 *
 * Estrutura no Drive:
 *   [uuid-biblioteca]/
 *     _meta.json              ← permissões da biblioteca
 *     pages/
 *       [uuid-page].json      ← conteúdo
 *       [uuid-page]_comments.json  ← comentários da página
 *     _presence.json          ← quem está online agora
 */

import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from 'react'
import {
  readFile, createFile, updateFile, findFile,
  listPermissions, createPermission, patchPermission, deletePermission,
} from '../lib/drive.js'
import {
  DRIVE_FILE_NAMES, PRESENCE_POLL_MS, COMMENTS_POLL_MS, PRESENCE_TTL_MS, MAX_COMMENTS_FILE,
} from '../lib/constants.js'

const CollaborationContext = createContext(null)

export function useCollaboration() {
  const ctx = useContext(CollaborationContext)
  if (!ctx) throw new Error('useCollaboration deve ser usado dentro de CollaborationProvider')
  return ctx
}

// Polling não espera reconexão: se a sessão expirou, tenta no próximo ciclo
const BG = { background: true }

const isAlive = u => Date.now() - new Date(u.lastSeen).getTime() < PRESENCE_TTL_MS

/** Guarda o ID de um arquivo auxiliar; só cria o arquivo ao escrever. */
function useSideFiles() {
  const ids = useRef({})
  return useMemo(() => ({
    async find(name, folderId) {
      if (!ids.current[name]) ids.current[name] = (await findFile(folderId, name, BG))?.id
      return ids.current[name] ?? null
    },
    async write(name, folderId, data, cfg) {
      const id = await this.find(name, folderId)
      if (id) await updateFile(id, data, cfg)
      else ids.current[name] = (await createFile(folderId, name, data, cfg)).id
    },
  }), [])
}

// ─── Provider ──────────────────────────────────────────────────────

export function CollaborationProvider({
  libraryId,      // ID da pasta da biblioteca no Drive
  pagesFolderId,  // ID da pasta pages/ no Drive
  currentUser,    // { id, name, email, avatarUrl } | null
  activePageId,   // página aberta | null
  children,
}) {
  const files = useSideFiles()

  // ═══════════════════════════════════════════════════════════════
  // COMPARTILHAMENTO (Drive Permissions API)
  // ═══════════════════════════════════════════════════════════════

  const [permissions, setPermissions]   = useState([])
  const [shared, setShared]             = useState(false)
  const [sharingError, setSharingError] = useState(null)

  const loadPermissions = useCallback(async () => {
    try {
      const list = await listPermissions(libraryId, BG)
      setPermissions(list)
      setShared(list.length > 1)
    } catch (err) {
      // Só quem é convidado não pode ler as permissões: há mais gente aqui
      if (err.status === 403) setShared(true)
      else console.error('[Colaboração] Erro ao carregar permissões:', err)
    }
  }, [libraryId])

  useEffect(() => { loadPermissions() }, [loadPermissions])

  const changeSharing = useCallback(async (action, fallbackMessage) => {
    setSharingError(null)
    try {
      await action()
      await loadPermissions()
    } catch (err) {
      console.error('[Colaboração]', err)
      setSharingError(err.status === 403 ? 'Você não tem permissão para alterar o compartilhamento desta biblioteca.' : fallbackMessage)
      throw err
    }
  }, [loadPermissions])

  /** role: 'reader' | 'commenter' | 'writer' */
  const shareWithEmail = (email, role = 'reader') => changeSharing(
    () => createPermission(libraryId, { role, type: 'user', emailAddress: email }),
    'Não foi possível compartilhar. Confira o e-mail e tente novamente.')

  const setPublicLink = (enabled) => changeSharing(async () => {
    if (enabled) return createPermission(libraryId, { role: 'reader', type: 'anyone' })
    const anyone = permissions.find(p => p.type === 'anyone')
    if (anyone) await deletePermission(libraryId, anyone.id)
  }, 'Não foi possível alterar o link público.')

  const updatePermission = (id, role) => changeSharing(
    () => patchPermission(libraryId, id, role), 'Não foi possível alterar a permissão.')

  const removePermission = (id) => changeSharing(
    () => deletePermission(libraryId, id), 'Não foi possível remover o acesso.')

  const getPublicLink = () => `https://drive.google.com/drive/folders/${libraryId}?usp=sharing`

  // ═══════════════════════════════════════════════════════════════
  // COMENTÁRIOS (arquivo [página]_comments.json + polling)
  // ═══════════════════════════════════════════════════════════════

  const [commentsByPage, setCommentsByPage]   = useState({})
  const [loadingComments, setLoadingComments] = useState(false)
  const [savingComment, setSavingComment]     = useState(false)
  const writing = useRef(false)

  const fetchComments = useCallback(async (pageId) => {
    if (!pagesFolderId) return []
    const id = await files.find(`${pageId}_comments.json`, pagesFolderId)
    return id ? (await readFile(id, BG))?.comments ?? [] : []
  }, [files, pagesFolderId])

  const loadComments = useCallback(async (pageId) => {
    setLoadingComments(true)
    try {
      const list = await fetchComments(pageId)
      if (!writing.current) setCommentsByPage(prev => ({ ...prev, [pageId]: list }))
    } catch (err) {
      console.error('[Colaboração] Erro ao carregar comentários:', err)
    } finally {
      setLoadingComments(false)
    }
  }, [fetchComments])

  useEffect(() => {
    if (!activePageId || !pagesFolderId) return
    loadComments(activePageId)
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') loadComments(activePageId)
    }, COMMENTS_POLL_MS)
    return () => clearInterval(timer)
  }, [activePageId, pagesFolderId, loadComments])

  /**
   * Relê o arquivo, aplica a mudança e grava. Reler antes evita apagar
   * comentários que outra pessoa fez desde a última atualização.
   */
  const mutateComments = useCallback(async (pageId, change) => {
    setSavingComment(true)
    writing.current = true
    try {
      const next = change(await fetchComments(pageId)).slice(-MAX_COMMENTS_FILE)
      await files.write(`${pageId}_comments.json`, pagesFolderId, { comments: next })
      setCommentsByPage(prev => ({ ...prev, [pageId]: next }))
    } finally {
      writing.current = false
      setSavingComment(false)
    }
  }, [fetchComments, files, pagesFolderId])

  const newEntry = (text) => ({
    id: crypto.randomUUID(),
    text: text.trim(),
    author: currentUser ?? { id: null, name: 'Você' },
    createdAt: new Date().toISOString(),
  })

  /** target: { targetType: 'page' | 'block', targetId, selectedText } */
  const addComment = (pageId, { text, targetType = 'page', targetId = null, selectedText = null }) =>
    mutateComments(pageId, list => [...list, {
      ...newEntry(text), pageId, targetType, targetId, selectedText, resolved: false, replies: [],
    }])

  const patchComment = (pageId, id, fn) =>
    mutateComments(pageId, list => list.map(c => (c.id === id ? fn(c) : c)))

  const replyToComment = (pageId, id, text) =>
    patchComment(pageId, id, c => ({ ...c, replies: [...(c.replies ?? []), newEntry(text)] }))

  const resolveComment = (pageId, id, resolved = true) =>
    patchComment(pageId, id, c => ({ ...c, resolved, resolvedAt: resolved ? new Date().toISOString() : null }))

  const deleteComment = (pageId, id) =>
    mutateComments(pageId, list => list.filter(c => c.id !== id))

  const getComments = (pageId) => commentsByPage[pageId] ?? []

  const getBlockCommentCount = (pageId, blockId) =>
    getComments(pageId).filter(c => c.targetId === blockId && !c.resolved).length

  // ═══════════════════════════════════════════════════════════════
  // PRESENÇA (_presence.json + heartbeat)
  // ═══════════════════════════════════════════════════════════════

  const [onlineUsers, setOnlineUsers] = useState([])
  const userId = currentUser?.id
  const userRef = useRef(currentUser)
  userRef.current = currentUser

  // Só roda em bibliotecas compartilhadas e com a aba visível
  useEffect(() => {
    if (!shared || !userId) { setOnlineUsers([]); return }
    let stopped = false

    async function heartbeat() {
      if (document.visibilityState !== 'visible') return
      try {
        const id = await files.find(DRIVE_FILE_NAMES.PRESENCE, libraryId)
        const data = id ? await readFile(id, BG) : null
        const others = (data?.users ?? []).filter(u => u.userId !== userId && isAlive(u))
        if (stopped) return
        setOnlineUsers(others)
        const { name, avatarUrl } = userRef.current
        await files.write(DRIVE_FILE_NAMES.PRESENCE, libraryId, {
          users: [...others, { userId, name, avatarUrl, pageId: activePageId, lastSeen: new Date().toISOString() }],
        }, BG)
      } catch { /* presença é best-effort: leitores não podem gravar */ }
    }

    heartbeat()
    const timer = setInterval(heartbeat, PRESENCE_POLL_MS)
    return () => { stopped = true; clearInterval(timer) }
  }, [shared, userId, libraryId, activePageId, files])

  // ─── Context value ────────────────────────────────────────────

  const value = {
    permissions, isPublic: permissions.some(p => p.type === 'anyone'), sharingError,
    shareWithEmail, setPublicLink, updatePermission, removePermission, getPublicLink, loadPermissions,

    loadingComments, savingComment, canComment: Boolean(pagesFolderId),
    loadComments, addComment, replyToComment, resolveComment, deleteComment,
    getComments, getBlockCommentCount,

    onlineUsers,
  }

  return (
    <CollaborationContext.Provider value={value}>
      {children}
    </CollaborationContext.Provider>
  )
}
