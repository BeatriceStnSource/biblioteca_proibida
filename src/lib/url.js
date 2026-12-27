/**
 * url.js — Normalização e segurança de URLs digitadas pelo usuário
 */

/**
 * Devolve uma URL segura para usar em href/src, ou '' se não for aceitável.
 * Completa "exemplo.com" com https:// e bloqueia javascript:, data: etc.
 */
export function safeUrl(raw) {
  const s = String(raw ?? '').trim()
  if (!s) return ''
  if (/^(https?:|mailto:|tel:)/i.test(s)) return s
  if (/^(#\/|\/(?!\/))/.test(s)) return s // rota interna do app
  if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[^/]*:\d+/.test(s)) return ''
  return `https://${s.replace(/^\/\//, '')}`
}

/** Extrai o ID de um arquivo do Drive de "drive:ID" ou de links do Google Drive. */
export function driveFileId(src) {
  const s = String(src ?? '')
  if (s.startsWith('drive:')) return s.slice(6)
  const m = s.match(/drive\.google\.com\/(?:file\/d\/|(?:uc|open|thumbnail)\?(?:.*&)?id=)([\w-]+)/)
  return m ? m[1] : null
}
