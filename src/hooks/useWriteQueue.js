import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

/**
 * Fila de gravações no Drive com debounce por chave.
 *
 * - Várias edições seguidas da mesma chave viram uma gravação só (a última).
 * - Gravações da mesma chave nunca correm em paralelo.
 * - Trocar de aba ou desmontar grava na hora o que estiver pendente.
 */
export function useWriteQueue(delay, onError) {
  const jobs = useRef(new Map())   // key → { timer, write, running }
  const [pending, setPending] = useState(0)
  const mounted  = useRef(true)
  const errorRef = useRef(onError)
  errorRef.current = onError

  const sync = useCallback(() => { if (mounted.current) setPending(jobs.current.size) }, [])

  const run = useCallback(async (key) => {
    const job = jobs.current.get(key)
    if (!job || job.running || !job.write) return
    clearTimeout(job.timer)
    const write = job.write
    job.write = null
    job.running = true
    try {
      await write()
    } catch (err) {
      console.error('[Drive] Falha ao gravar:', key, err)
      errorRef.current?.(err)
    }
    job.running = false
    if (job.write) run(key)
    else { jobs.current.delete(key); sync() }
  }, [sync])

  const schedule = useCallback((key, write) => {
    const job = jobs.current.get(key) ?? {}
    jobs.current.set(key, job)
    job.write = write
    clearTimeout(job.timer)
    job.timer = setTimeout(() => run(key), delay)
    sync()
  }, [delay, run, sync])

  const cancel = useCallback((key) => {
    const job = jobs.current.get(key)
    if (!job) return
    clearTimeout(job.timer)
    job.write = null
    if (!job.running) { jobs.current.delete(key); sync() }
  }, [sync])

  useEffect(() => {
    mounted.current = true
    const map = jobs.current
    const flush   = () => map.forEach((_, key) => run(key))
    const onHide  = () => { if (document.visibilityState === 'hidden') flush() }
    const onLeave = (e) => { if (map.size) { flush(); e.preventDefault() } }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('beforeunload', onLeave)
    return () => {
      mounted.current = false
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('beforeunload', onLeave)
      flush()
    }
  }, [run])

  return useMemo(() => ({ schedule, cancel, pending }), [schedule, cancel, pending])
}
