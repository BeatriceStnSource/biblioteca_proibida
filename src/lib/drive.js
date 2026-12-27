/**
 * drive.js — Wrapper para Google Drive API v3 (REST via fetch)
 *
 * Todas as operações passam por driveFetch(), que anexa o token, repete
 * chamadas em erros temporários e, em 401, avisa o app que a sessão expirou
 * e espera o usuário reconectar antes de tentar de novo.
 *
 * Nunca chame a API do Drive diretamente fora deste módulo.
 */

const API    = 'https://www.googleapis.com/drive/v3'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3'
const FOLDER_MIME = 'application/vnd.google-apps.folder'

const RECONNECT_TIMEOUT_MS = 10 * 60 * 1000

// ─── Token store (em memória) ─────────────────────────────────────
let _accessToken = null
let _tokenClient = null
let _onExpired   = null
let _waiters     = []

export function setAccessToken(token) {
  _accessToken = token
  if (token) {
    const waiting = _waiters
    _waiters = []
    waiting.forEach(w => w.resolve(token))
  }
}

export function getAccessToken() {
  return _accessToken
}

/** Registra o callback chamado quando o Drive responde 401. */
export function onSessionExpired(fn) {
  _onExpired = fn
}

/** Cancela quem está esperando reconexão (usado ao sair da conta). */
export function rejectPendingAuth() {
  const waiting = _waiters
  _waiters = []
  waiting.forEach(w => w.reject(new Error('Sessão encerrada.')))
}

function waitForNewToken() {
  return new Promise((resolve, reject) => {
    const waiter = { resolve, reject }
    _waiters.push(waiter)
    setTimeout(() => {
      _waiters = _waiters.filter(w => w !== waiter)
      reject(new Error('Sessão expirada. Reconecte-se ao Google.'))
    }, RECONNECT_TIMEOUT_MS)
  })
}

// ─── Inicialização OAuth ──────────────────────────────────────────
export function initTokenClient(clientId, scope, onSuccess, onError) {
  _tokenClient = window.google.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope,
    callback: (response) => {
      if (response.error || !response.access_token) {
        onError?.(response.error ?? 'unknown')
        return
      }
      onSuccess?.(response)
    },
    // Popup bloqueado ou fechado pelo usuário
    error_callback: (err) => onError?.(err?.type ?? 'unknown'),
  })
  return _tokenClient
}

/**
 * Abre o popup do Google. Chame sempre a partir de um clique:
 * sem gesto do usuário os navegadores bloqueiam a janela.
 */
export function requestToken({ prompt = '', loginHint } = {}) {
  if (!_tokenClient) throw new Error('Login do Google ainda não carregou.')
  _tokenClient.requestAccessToken({ prompt, ...(loginHint ? { login_hint: loginHint } : {}) })
}

// ─── Interceptor central ──────────────────────────────────────────

const sleep = ms => new Promise(r => setTimeout(r, ms))

async function isRateLimit(res) {
  if (res.status !== 403) return false
  try {
    const body = await res.clone().json()
    return /rateLimit/i.test(body?.error?.errors?.[0]?.reason ?? '')
  } catch { return false }
}

/**
 * @param {string} url
 * @param {RequestInit} [options]
 * @param {{ background?: boolean }} [cfg] — background: em 401 falha na hora,
 *        sem esperar reconexão (polling de presença/comentários).
 */
export async function driveFetch(url, options = {}, { background = false } = {}) {
  // Criações não são repetidas em erro de servidor, para não duplicar arquivos
  const retriable = (options.method ?? 'GET') !== 'POST'

  for (let attempt = 0; ; attempt++) {
    const tokenUsed = _accessToken
    let res
    try {
      res = await fetch(url, {
        ...options,
        headers: { ...(options.headers ?? {}), Authorization: `Bearer ${tokenUsed}` },
      })
    } catch (err) {
      if (retriable && attempt < 2) { await sleep(500 * 2 ** attempt); continue }
      throw err
    }

    if (res.ok) return res

    if (res.status === 401) {
      // Outra chamada pode já ter recebido um token novo
      if (tokenUsed !== _accessToken && _accessToken) continue
      _onExpired?.()
      if (!background) { await waitForNewToken(); continue }
    }

    const limited = res.status === 429 || await isRateLimit(res)
    if ((limited || (retriable && res.status >= 500)) && attempt < 3) {
      await sleep(600 * 2 ** attempt)
      continue
    }

    const error = new Error(`Erro ${res.status} no Google Drive`)
    error.status = res.status
    throw error
  }
}

async function driveJSON(url, options, cfg) {
  const res = await driveFetch(url, options, cfg)
  if (res.status === 204) return null
  const text = await res.text()
  return text ? JSON.parse(text) : null
}

const qs  = params => `?${new URLSearchParams(params)}`
const esc = s => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")

/** Executa fn sobre os itens com no máximo `limit` chamadas simultâneas. */
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i], i)
    }
  }))
  return out
}

// ─── API pública ──────────────────────────────────────────────────

/** Lista TODOS os arquivos de uma pasta (segue a paginação do Drive). */
export async function listFiles(folderId, mimeType = null, cfg) {
  let q = `'${esc(folderId)}' in parents and trashed = false`
  if (mimeType) q += ` and mimeType = '${mimeType}'`

  const files = []
  let pageToken
  do {
    const data = await driveJSON(`${API}/files${qs({
      q,
      fields:   'nextPageToken, files(id, name, mimeType, createdTime, modifiedTime)',
      pageSize: 1000,
      orderBy:  'modifiedTime desc',
      ...(pageToken ? { pageToken } : {}),
    })}`, undefined, cfg)
    files.push(...(data.files ?? []))
    pageToken = data.nextPageToken
  } while (pageToken)
  return files
}

export async function listFolders(parentId) {
  return listFiles(parentId, FOLDER_MIME)
}

/** Procura um arquivo pelo nome dentro de uma pasta. */
export async function findFile(folderId, name, cfg) {
  const data = await driveJSON(`${API}/files${qs({
    q: `name = '${esc(name)}' and '${esc(folderId)}' in parents and trashed = false`,
    fields: 'files(id, name, modifiedTime)',
  })}`, undefined, cfg)
  return data.files?.[0] ?? null
}

/** Lê o conteúdo JSON de um arquivo. */
export async function readFile(fileId, cfg) {
  return driveJSON(`${API}/files/${fileId}?alt=media`, undefined, cfg)
}

/** Lê um arquivo binário (imagem, anexo) como Blob. */
export async function readBlob(fileId) {
  const res = await driveFetch(`${API}/files/${fileId}?alt=media`, undefined, { background: true })
  return res.blob()
}

function multipart(metadata, content, contentType) {
  const boundary = `biblioteca-${crypto.randomUUID()}`
  return {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary="${boundary}"` },
    body: new Blob([
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,
      JSON.stringify(metadata),
      `\r\n--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`,
      content,
      `\r\n--${boundary}--`,
    ]),
  }
}

const UPLOAD_FIELDS = { uploadType: 'multipart', fields: 'id,name,mimeType,createdTime,modifiedTime' }

/** Cria um novo arquivo JSON em uma pasta. */
export async function createFile(folderId, name, data, cfg) {
  return driveJSON(`${UPLOAD}/files${qs(UPLOAD_FIELDS)}`, multipart(
    { name, mimeType: 'application/json', parents: [folderId] },
    JSON.stringify(data, null, 2),
    'application/json; charset=UTF-8',
  ), cfg)
}

/** Atualiza o conteúdo de um arquivo JSON existente. */
export async function updateFile(fileId, data, cfg) {
  return driveJSON(`${UPLOAD}/files/${fileId}${qs({ uploadType: 'media', fields: 'id,modifiedTime' })}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify(data, null, 2),
  }, cfg)
}

/** Move um arquivo ou pasta para a lixeira do Drive (recuperável por 30 dias). */
export async function trashFile(fileId) {
  return driveJSON(`${API}/files/${fileId}?fields=id`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trashed: true }),
  })
}

export async function renameFile(fileId, name) {
  return driveJSON(`${API}/files/${fileId}?fields=id,name`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  })
}

export async function createFolder(parentId, name) {
  return driveJSON(`${API}/files?fields=id,name`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: FOLDER_MIME, parents: [parentId] }),
  })
}

/** Devolve o ID da subpasta, criando-a se não existir. */
export async function ensureFolder(parentId, name) {
  const found = await findFile(parentId, name)
  return (found ?? await createFolder(parentId, name)).id
}

/**
 * Envia um arquivo (imagem, anexo) para uma pasta.
 * O arquivo continua privado: o app o exibe com o token do usuário
 * (veja useDriveSrc), sem criar link público.
 */
export async function uploadAsset(folderId, file) {
  const ext  = file.name.includes('.') ? file.name.split('.').pop() : 'bin'
  const mime = file.type || 'application/octet-stream'
  const res  = await driveJSON(`${UPLOAD}/files${qs(UPLOAD_FIELDS)}`, multipart(
    { name: `${crypto.randomUUID()}.${ext}`, mimeType: mime, parents: [folderId] },
    file,
    mime,
  ))
  return { url: `drive:${res.id}`, name: file.name, size: file.size, mime }
}

// ─── Permissões (compartilhamento) ────────────────────────────────

const permUrl = (fileId, id = '') => `${API}/files/${fileId}/permissions${id ? `/${id}` : ''}`
const jsonBody = (method, data) => ({
  method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
})

export async function listPermissions(fileId, cfg) {
  const data = await driveJSON(
    `${permUrl(fileId)}?fields=permissions(id,emailAddress,role,displayName,type)`, undefined, cfg)
  return data.permissions ?? []
}
export const createPermission = (fileId, data)     => driveJSON(permUrl(fileId), jsonBody('POST', data))
export const patchPermission  = (fileId, id, role) => driveJSON(permUrl(fileId, id), jsonBody('PATCH', { role }))
export const deletePermission = (fileId, id)       => driveJSON(permUrl(fileId, id), { method: 'DELETE' })
