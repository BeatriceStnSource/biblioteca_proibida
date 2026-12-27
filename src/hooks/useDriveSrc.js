import { useEffect, useState } from 'react'
import { readBlob } from '../lib/drive.js'
import { driveFileId, safeUrl } from '../lib/url.js'

const blobUrls = new Map() // fileId → Promise<objectURL>

/** Object URL de um arquivo do Drive, baixado uma única vez por sessão. */
export function driveObjectUrl(fileId) {
  if (!blobUrls.has(fileId)) {
    const promise = readBlob(fileId).then(b => URL.createObjectURL(b))
    promise.catch(() => blobUrls.delete(fileId))
    blobUrls.set(fileId, promise)
  }
  return blobUrls.get(fileId)
}

/**
 * Resolve o src de uma mídia. Arquivos do Drive são baixados com o token do
 * usuário; se o app não tiver acesso, cai na miniatura pública do Google.
 */
export function useDriveSrc(src) {
  const id = driveFileId(src)
  const [resolved, setResolved] = useState(null)

  useEffect(() => {
    if (!id) return
    let alive = true
    setResolved(null)
    driveObjectUrl(id)
      .catch(() => `https://drive.google.com/thumbnail?id=${id}&sz=w1600`)
      .then(url => { if (alive) setResolved(url) })
    return () => { alive = false }
  }, [id])

  return id ? resolved : (safeUrl(src) || null)
}
