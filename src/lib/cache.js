/**
 * cache.js — Cache local usando IndexedDB via idb-keyval
 *
 * page:<id>      última cópia da página; pending=true quando há edição
 *                que ainda não chegou ao Drive (rascunho)
 * meta:<id>      título, ícone e texto da página, válidos enquanto o
 *                modifiedTime do Drive não mudar
 * versions:<id>  histórico local de versões
 *
 * Falhas de IndexedDB (aba anônima, disco cheio) nunca quebram o app.
 */

import { get, set, del, clear } from 'idb-keyval'

async function safe(fn, fallback = null) {
  try { return await fn() } catch { return fallback }
}

export const cachePage      = (fileId, data, pending = false) =>
  safe(() => set(`page:${fileId}`, { data, pending, savedAt: Date.now() }))
export const getCachedPage  = async (fileId) => {
  const entry = await safe(() => get(`page:${fileId}`))
  if (!entry) return null
  // Formato antigo guardava a página direto, sem envelope
  return entry.data ? entry : { data: entry, pending: false }
}
export const invalidatePage = (fileId) => safe(() => del(`page:${fileId}`))

export const cacheMeta     = (fileId, meta) => safe(() => set(`meta:${fileId}`, meta))
export const getCachedMeta = (fileId) => safe(() => get(`meta:${fileId}`))

export const saveVersions = (pageId, list) => safe(() => set(`versions:${pageId}`, list))
export const loadVersions = async (pageId) => (await safe(() => get(`versions:${pageId}`))) ?? []

export const clearAll = () => safe(() => clear())
