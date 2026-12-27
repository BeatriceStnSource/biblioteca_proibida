import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { GOOGLE_CLIENT_ID, DRIVE_SCOPE } from '../lib/constants.js'
import {
  initTokenClient, requestToken, setAccessToken, onSessionExpired, rejectPendingAuth,
} from '../lib/drive.js'
import { clearAll } from '../lib/cache.js'

const AuthContext = createContext(null)

const TOKEN_KEY   = 'biblioteca_token'
const EXPIRES_KEY = 'biblioteca_token_expires'
const USER_KEY    = 'biblioteca_user'
const LEGACY_KEYS = ['biblioteca_token_time']
const RENEW_BEFORE_MS = 3 * 60 * 1000   // avisa 3min antes de expirar

const ERROR_MESSAGES = {
  popup_failed_to_open: 'O navegador bloqueou a janela do Google. Libere pop-ups para este site e tente de novo.',
  popup_closed:         'A janela do Google foi fechada antes de concluir.',
  access_denied:        'Você precisa autorizar o acesso ao Google Drive para usar a Biblioteca.',
  missing_scope:        'Marque a permissão do Google Drive na tela de autorização para continuar.',
}

const store = {
  get(key)        { try { return localStorage.getItem(key) } catch { return null } },
  set(key, value) { try { localStorage.setItem(key, value) } catch { /* sem armazenamento */ } },
  del(key)        { try { localStorage.removeItem(key) } catch { /* sem armazenamento */ } },
}

function readSavedSession() {
  const token   = store.get(TOKEN_KEY)
  const expires = Number(store.get(EXPIRES_KEY) ?? 0)
  let user = null
  try { user = JSON.parse(store.get(USER_KEY)) } catch { /* ignora */ }
  return token && expires > Date.now() ? { token, expires, user } : { token: null, expires: 0, user }
}

export function AuthProvider({ children }) {
  // A sessão salva vale na hora: se o token já não servir, o Drive responde
  // 401 e o aviso de reconexão aparece, sem piscar a tela de login.
  const [saved] = useState(() => {
    const s = readSavedSession()
    if (s.token) setAccessToken(s.token)
    return s
  })
  const [user, setUser]         = useState(saved.token ? saved.user : null)
  const [token, setToken]       = useState(saved.token)
  const [expiresAt, setExpires] = useState(saved.expires)
  const [expired, setExpired]   = useState(false)
  const [gisReady, setGisReady] = useState(false)
  const [error, setError]       = useState(null)
  const hintRef                 = useRef(saved.user?.email)

  const fetchUserInfo = useCallback(async (accessToken) => {
    try {
      const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      if (!res.ok) return
      const data = await res.json()
      if (!data.sub) return
      const u = { googleId: data.sub, name: data.name ?? data.email, email: data.email, picture: data.picture }
      hintRef.current = u.email
      setUser(u)
      store.set(USER_KEY, JSON.stringify(u))
    } catch (err) {
      console.error('[Auth] Erro ao buscar userinfo:', err)
    }
  }, [])

  // ── Carrega o Google Identity Services ─────────────────────────
  useEffect(() => {
    let timer
    let cancelled = false
    const startedAt = Date.now()
    LEGACY_KEYS.forEach(store.del)

    function onSuccess(response) {
      if (response.scope && !response.scope.includes('drive.file')) {
        setError(ERROR_MESSAGES.missing_scope)
        return
      }
      const expires = Date.now() + (Number(response.expires_in) || 3600) * 1000
      store.set(TOKEN_KEY, response.access_token)
      store.set(EXPIRES_KEY, String(expires))
      setAccessToken(response.access_token)   // libera chamadas que esperavam reconexão
      setToken(response.access_token)
      setExpires(expires)
      setExpired(false)
      setError(null)
      fetchUserInfo(response.access_token)
    }

    function load() {
      if (cancelled) return
      if (!window.google?.accounts?.oauth2) {
        if (Date.now() - startedAt > 15_000) {
          setError('Não foi possível carregar o login do Google. Verifique a conexão ou bloqueadores de anúncio e recarregue a página.')
          return
        }
        timer = setTimeout(load, 150)
        return
      }
      initTokenClient(GOOGLE_CLIENT_ID, DRIVE_SCOPE, onSuccess, code =>
        setError(ERROR_MESSAGES[code] ?? `Não foi possível entrar (${code}).`))
      setGisReady(true)
    }
    load()

    onSessionExpired(() => setExpired(true))
    if (saved.token) fetchUserInfo(saved.token)

    return () => { cancelled = true; clearTimeout(timer); onSessionExpired(null) }
  }, [fetchUserInfo, saved.token])

  // ── Avisa pouco antes de o token expirar ───────────────────────
  useEffect(() => {
    if (!token || !expiresAt) return
    const t = setTimeout(() => setExpired(true), Math.max(expiresAt - Date.now() - RENEW_BEFORE_MS, 0))
    return () => clearTimeout(t)
  }, [token, expiresAt])

  const signIn = useCallback(() => {
    setError(null)
    try {
      requestToken({ loginHint: hintRef.current })
    } catch (err) {
      setError(err.message)
    }
  }, [])

  const signOut = useCallback(() => {
    if (token) window.google?.accounts?.oauth2?.revoke(token, () => {})
    ;[TOKEN_KEY, EXPIRES_KEY, USER_KEY].forEach(store.del)
    hintRef.current = undefined
    setAccessToken(null)
    rejectPendingAuth()
    setUser(null)
    setToken(null)
    setExpired(false)
    clearAll()   // o conteúdo em cache pertence à conta que saiu
  }, [token])

  // Formato usado por comentários e presença
  const currentUser = useMemo(() => user && {
    id: user.googleId, name: user.name, email: user.email, avatarUrl: user.picture,
  }, [user])

  const value = useMemo(() => ({
    user, currentUser, token, expired, error, signIn, signOut,
    isAuthenticated: Boolean(token),
    loading: !gisReady && !error,
  }), [user, currentUser, token, expired, error, signIn, signOut, gisReady])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider')
  return ctx
}
