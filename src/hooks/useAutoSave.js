import { useCallback, useEffect, useRef, useState } from 'react'
import { updateFile } from '../lib/drive.js'
import { cachePage } from '../lib/cache.js'
import { AUTOSAVE_DEBOUNCE_MS } from '../lib/constants.js'

const DRAFT_DEBOUNCE_MS = 300

/**
 * Salva a página no Drive após uma pausa na digitação.
 *
 * - Só salva quando markDirty() foi chamado: abrir uma página não a modifica.
 * - Cada edição vira um rascunho no IndexedDB antes de ir ao Drive.
 * - Sair da página, trocar de aba ou desmontar salva na hora.
 * - Gravações da mesma página nunca correm em paralelo.
 *
 * @param {string} fileId — ID no Drive (use key={fileId} no componente)
 * @param {{current: Object|null}} dataRef — ref com os dados mais recentes
 * @param {(saved: Object) => void} [onSaved]
 */
export function useAutoSave(fileId, dataRef, onSaved) {
  const [status, setStatus]       = useState('idle') // idle | dirty | saving | saved | error
  const [lastSaved, setLastSaved] = useState(null)

  const dirty      = useRef(false)
  const timer      = useRef(null)
  const draftTimer = useRef(null)
  const running    = useRef(null)
  const mounted    = useRef(true)
  const onSavedRef = useRef(onSaved)
  onSavedRef.current = onSaved

  const report = useCallback((s) => { if (mounted.current) setStatus(s) }, [])

  const flush = useCallback(async () => {
    clearTimeout(timer.current)
    if (running.current) await running.current.catch(() => {})
    if (!dirty.current || !dataRef.current) return

    dirty.current = false
    clearTimeout(draftTimer.current)
    const payload = { ...dataRef.current, updatedAt: new Date().toISOString() }

    running.current = (async () => {
      report('saving')
      await cachePage(fileId, payload, true)
      try {
        await updateFile(fileId, payload)
      } catch (err) {
        dirty.current = true
        report('error')
        throw err
      }
      if (!dirty.current) await cachePage(fileId, payload, false)
      if (mounted.current) setLastSaved(new Date())
      report(dirty.current ? 'dirty' : 'saved')
      onSavedRef.current?.(payload)
    })()

    try { await running.current } finally { running.current = null }
  }, [fileId, dataRef, report])

  const markDirty = useCallback(() => {
    dirty.current = true
    report('dirty')

    clearTimeout(draftTimer.current)
    draftTimer.current = setTimeout(() => cachePage(fileId, dataRef.current, true), DRAFT_DEBOUNCE_MS)

    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      flush().catch(err => console.error('[AutoSave] Erro ao salvar:', err))
    }, AUTOSAVE_DEBOUNCE_MS)
  }, [fileId, dataRef, flush, report])

  useEffect(() => {
    mounted.current = true
    const saveNow = () => flush().catch(() => {})
    const onHide  = () => { if (document.visibilityState === 'hidden') saveNow() }
    const onLeave = (e) => { if (dirty.current || running.current) { saveNow(); e.preventDefault() } }

    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('beforeunload', onLeave)
    window.addEventListener('online', saveNow)
    return () => {
      mounted.current = false
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('beforeunload', onLeave)
      window.removeEventListener('online', saveNow)
      saveNow()
    }
  }, [flush])

  return { status, lastSaved, markDirty, flush }
}
