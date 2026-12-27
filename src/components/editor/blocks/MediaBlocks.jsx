/**
 * MediaBlocks.jsx — Destaque, código, divisor, imagem, vídeo, áudio, arquivo,
 * bookmark e embed
 *
 * Uploads vão para a pasta assets/ da biblioteca e ficam privados; o app os
 * mostra com o token do usuário (useDriveSrc).
 */
import React, { useLayoutEffect, useRef, useState } from 'react'
import { RichTextEditor } from '../RichText.jsx'
import { useEditor } from '../EditorContext.js'
import { useDriveSrc } from '../../../hooks/useDriveSrc.js'
import { readBlob } from '../../../lib/drive.js'
import { downloadBlob } from '../../../lib/importExport.js'
import { driveFileId, safeUrl } from '../../../lib/url.js'
import { useToast } from '../../ui/Toast.jsx'

// ─── Destaque ─────────────────────────────────────────────────────

export const CALLOUT_COLORS = {
  default: { label: 'Couro',    bg: 'rgba(139,69,19,0.10)', border: '#8B4513' },
  amarelo: { label: 'Amarelo',  bg: '#FBF3DB', border: '#CB912F' },
  azul:    { label: 'Azul',     bg: '#D3E5EF', border: '#337EA9' },
  verde:   { label: 'Verde',    bg: '#DBEDDB', border: '#448361' },
  vermelho:{ label: 'Vermelho', bg: '#FFE2DD', border: '#D44C47' },
  roxo:    { label: 'Roxo',     bg: '#E8DEEE', border: '#9065B0' },
}

export function CalloutBlock({ block, onChange, richProps }) {
  const icon  = block.props?.icon ?? '💡'
  const theme = CALLOUT_COLORS[block.props?.color] ?? CALLOUT_COLORS.default
  return (
    <div className="flex gap-3 p-3 my-1 rounded border-l-4" style={{ backgroundColor: theme.bg, borderColor: theme.border }}>
      <button
        type="button" title="Trocar emoji" className="text-xl shrink-0 select-none h-7"
        onClick={() => {
          const next = window.prompt('Emoji do destaque:', icon)
          if (next !== null) onChange({ props: { ...block.props, icon: next.trim() || '💡' } })
        }}
      >{icon}</button>
      <RichTextEditor {...richProps} placeholder="Nota de destaque…" className="flex-1 min-w-0 text-editor-body font-serif text-texto" />
    </div>
  )
}

// ─── Código ───────────────────────────────────────────────────────

const LANGUAGES = ['plain','javascript','typescript','python','rust','go','java','c','cpp','css','html','bash','json','sql','yaml','markdown']

export function CodeBlock({ block, onChange }) {
  const editor   = useEditor()
  const toast    = useToast()
  const ref      = useRef(null)
  const caret    = useRef(null)
  const language = block.props?.language ?? 'plain'
  const text     = (block.segments ?? []).map(s => s.text).join('')

  // Altura acompanha o conteúdo; Tab reposiciona o cursor
  useLayoutEffect(() => {
    const el = ref.current
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
    if (caret.current != null) { el.setSelectionRange(caret.current, caret.current); caret.current = null }
  }, [text])

  const setText = value => onChange({ segments: value ? [{ text: value, marks: [] }] : [] }, `text:${block.id}`)

  function handleKeyDown(e) {
    const { selectionStart: start, selectionEnd: end } = e.currentTarget
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault()
      caret.current = start + 2
      setText(`${text.slice(0, start)}  ${text.slice(end)}`)
    }
    else if (e.key === 'Backspace' && !text) {
      e.preventDefault()
      onChange({ type: 'text', props: {} })
      editor.focusBlock(block.id, 'start')
    }
    else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      editor.addParagraphAfter(block.id)
    }
    else if (start === end && ((e.key === 'ArrowUp' && !text.slice(0, start).includes('\n')) || (e.key === 'ArrowDown' && !text.slice(end).includes('\n')))) {
      if (editor.moveFocus(e.currentTarget, e.key === 'ArrowUp' ? -1 : 1)) e.preventDefault()
    }
  }

  return (
    <div className="escuro rounded border border-borda overflow-hidden my-1">
      <div className="flex items-center justify-between bg-fundo px-3 py-1.5 border-b border-borda">
        <select
          value={language} aria-label="Linguagem"
          onChange={e => onChange({ props: { ...block.props, language: e.target.value } })}
          className="text-xs font-mono text-ouro bg-transparent outline-none cursor-pointer"
        >
          {[...new Set([language, ...LANGUAGES])].map(l => <option key={l} value={l}>{l}</option>)}
        </select>
        <button
          type="button" className="text-xs font-sans text-texto-suave hover:text-card transition-colors"
          onClick={() => navigator.clipboard.writeText(text).then(() => toast.success('Código copiado.'), () => toast.error('Não foi possível copiar.'))}
        >Copiar</button>
      </div>
      <textarea
        ref={ref} data-code value={text} spellCheck={false}
        onChange={e => setText(e.target.value)} onKeyDown={handleKeyDown}
        placeholder="// código…  (Ctrl+Enter sai do bloco)"
        className="block w-full px-4 py-3 font-mono text-sm leading-relaxed bg-superficie text-card resize-none outline-none overflow-hidden"
        style={{ tabSize: 2 }}
      />
    </div>
  )
}

// ─── Divisor ──────────────────────────────────────────────────────

export function DividerBlock() {
  return <div className="py-3"><div className="divider-ouro" /></div>
}

// ─── Escolha de mídia: upload ou URL ──────────────────────────────

function MediaPicker({ icon, title, placeholder, accept, upload = false, current = '', busyLabel = 'Enviando…', onPick, onCancel }) {
  const { uploadAsset } = useEditor()
  const toast = useToast()
  const [url, setUrl]   = useState(driveFileId(current) ? '' : current)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef(null)

  async function submit() {
    const safe = safeUrl(url)
    if (!safe) { if (url.trim()) toast.error('Esse endereço não é válido.'); return }
    setBusy(true)
    try { await onPick({ url: safe }) } finally { setBusy(false) }
  }

  async function send(file) {
    if (!file) return
    setBusy(true)
    try {
      await onPick(await uploadAsset(file))
    } catch (err) {
      console.error('[Mídia] Upload falhou:', err)
      toast.error('Não foi possível enviar o arquivo para o Drive.')
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-2 p-4 my-1 border-2 border-dashed border-borda/50 rounded bg-black/5 text-center">
      <p className="text-sm font-sans text-texto-suave"><span className="text-xl mr-1">{icon}</span> {busy ? busyLabel : title}</p>
      <div className="flex flex-wrap gap-2">
        <input
          type="url" data-local value={url} disabled={busy} aria-label={title}
          onChange={e => setUrl(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); submit() } if (e.key === 'Escape') onCancel?.() }}
          placeholder={placeholder} className="input-biblioteca flex-1 min-w-[10rem]"
        />
        <button type="button" onClick={submit} disabled={busy || !url.trim()} className="btn-primario">OK</button>
        {upload && (
          <>
            <button type="button" onClick={() => fileRef.current.click()} disabled={busy} className="px-3 py-2 rounded border border-borda/60 text-sm font-sans text-texto hover:bg-black/5">
              Enviar arquivo
            </button>
            <input ref={fileRef} type="file" accept={accept} className="hidden" onChange={e => send(e.target.files?.[0])} />
          </>
        )}
        {onCancel && <button type="button" onClick={onCancel} className="px-3 text-sm font-sans text-texto-suave">Cancelar</button>}
      </div>
    </div>
  )
}

function Caption({ block, onChange, placeholder }) {
  return (
    <input
      value={block.props?.caption ?? ''} aria-label="Legenda" placeholder={placeholder}
      onChange={e => onChange({ props: { ...block.props, caption: e.target.value } }, `caption:${block.id}`)}
      className="w-full text-xs font-sans text-texto-suave text-center mt-1 bg-transparent outline-none placeholder:text-texto-suave/50"
    />
  )
}

/** Botão discreto para trocar a mídia, visível ao passar o mouse. */
function SwapButton({ onClick }) {
  return (
    <button
      type="button" onClick={onClick}
      className="absolute top-2 right-2 z-10 px-2 py-1 rounded text-xs font-sans bg-black/70 text-white opacity-0 group-hover/media:opacity-100 focus-visible:opacity-100 transition-opacity"
    >Trocar</button>
  )
}

/** Estado comum: mostra o seletor até haver URL ou ao clicar em Trocar. */
function useMedia(block, onChange) {
  const url = block.props?.url ?? ''
  const [editing, setEditing] = useState(false)
  return {
    url, editing: editing || !url,
    edit: () => setEditing(true),
    pickerProps: {
      current: url,
      onCancel: url ? () => setEditing(false) : undefined,
      onPick: media => { onChange({ props: { ...block.props, ...media } }); setEditing(false) },
    },
  }
}

// ─── Imagem ───────────────────────────────────────────────────────

export function ImageBlock({ block, onChange }) {
  const media = useMedia(block, onChange)
  const src   = useDriveSrc(media.url)
  const [failed, setFailed] = useState(null)

  if (media.editing) {
    return <MediaPicker icon="🖼" title="Cole o endereço da imagem ou envie um arquivo" placeholder="https://exemplo.com/imagem.jpg" accept="image/*" upload {...media.pickerProps} />
  }
  return (
    <figure className="my-1 relative group/media">
      <SwapButton onClick={media.edit} />
      {!src && <div className="h-40 rounded bg-black/10 animate-pulse" />}
      {src && failed === src && <p className="p-6 text-center text-sm font-sans text-texto-suave bg-black/5 rounded">Não foi possível carregar esta imagem.</p>}
      {src && failed !== src && (
        <img src={src} alt={block.props?.caption ?? ''} onError={() => setFailed(src)} className="max-w-full mx-auto rounded shadow-pagina" />
      )}
      <Caption block={block} onChange={onChange} placeholder="Legenda da imagem…" />
    </figure>
  )
}

// ─── Vídeo ────────────────────────────────────────────────────────

/** URL de player para YouTube e Vimeo; null para arquivo direto. */
export function getVideoEmbed(url) {
  const yt = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]+)/)
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}`
  const vm = url.match(/vimeo\.com\/(?:video\/)?(\d+)/)
  return vm ? `https://player.vimeo.com/video/${vm[1]}` : null
}

export function VideoBlock({ block, onChange }) {
  const media = useMedia(block, onChange)
  const embed = getVideoEmbed(media.url)
  const src   = useDriveSrc(embed ? null : media.url)

  if (media.editing) {
    return <MediaPicker icon="▶️" title="Link do YouTube, do Vimeo ou arquivo de vídeo" placeholder="https://youtube.com/watch?v=…" accept="video/*" upload {...media.pickerProps} />
  }
  return (
    <figure className="my-1 relative group/media">
      <SwapButton onClick={media.edit} />
      {embed
        ? (
          <iframe
            src={embed} title={block.props?.caption || 'Vídeo'} className="w-full aspect-video rounded"
            allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen
          />
        )
        : src && <video controls src={src} className="w-full rounded bg-black" />}
      <Caption block={block} onChange={onChange} placeholder="Legenda…" />
    </figure>
  )
}

// ─── Áudio ────────────────────────────────────────────────────────

export function AudioBlock({ block, onChange }) {
  const media = useMedia(block, onChange)
  const src   = useDriveSrc(media.url)
  if (media.editing) {
    return <MediaPicker icon="🎵" title="Endereço ou arquivo de áudio" placeholder="https://exemplo.com/audio.mp3" accept="audio/*" upload {...media.pickerProps} />
  }
  return (
    <figure className="my-1 p-3 rounded border border-borda/40 bg-black/5 relative group/media">
      <SwapButton onClick={media.edit} />
      <audio controls src={src ?? undefined} className="w-full" />
      <Caption block={block} onChange={onChange} placeholder="Legenda…" />
    </figure>
  )
}

// ─── Arquivo ──────────────────────────────────────────────────────

const CARD = 'w-full flex items-center gap-3 p-3 my-1 rounded border border-borda/40 bg-black/5 hover:border-ouro transition-colors text-left'

function formatSize(bytes) {
  if (!bytes || typeof bytes !== 'number') return bytes || ''
  const units = ['B', 'KB', 'MB', 'GB']
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), 3)
  return `${(bytes / 1024 ** i).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${units[i]}`
}

export function FileBlock({ block, onChange }) {
  const toast  = useToast()
  const media  = useMedia(block, onChange)
  const fileId = driveFileId(media.url)
  const name   = block.props?.name || decodeURIComponent(media.url.split('/').pop() || '') || 'Arquivo'

  if (media.editing) {
    return <MediaPicker icon="📎" title="Endereço do arquivo ou envie um do computador" placeholder="https://exemplo.com/arquivo.pdf" upload {...media.pickerProps} />
  }

  async function open() {
    if (!fileId) { window.open(safeUrl(media.url), '_blank', 'noopener'); return }
    try { downloadBlob(await readBlob(fileId), name) } catch { toast.error('Não foi possível baixar o arquivo.') }
  }

  return (
    <div className="relative group/media">
      <SwapButton onClick={media.edit} />
      <button type="button" onClick={open} className={CARD}>
        <span className="text-2xl">📎</span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-sans text-texto truncate">{name}</span>
          <span className="block text-xs font-sans text-texto-suave">{formatSize(block.props?.size) || '↓ Baixar'}</span>
        </span>
      </button>
    </div>
  )
}

// ─── Bookmark ─────────────────────────────────────────────────────

/** Lê título, descrição e imagem da página via allorigins (proxy público). */
async function fetchPreview(url) {
  const res = await fetch(`https://api.allorigins.win/get?url=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(8000) })
  const doc  = new DOMParser().parseFromString((await res.json()).contents ?? '', 'text/html')
  const meta = name => doc.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.getAttribute('content') ?? ''
  const image = meta('og:image')
  return {
    title:       meta('og:title') || doc.querySelector('title')?.textContent?.trim() || '',
    description: meta('og:description') || meta('description'),
    image:       image ? new URL(image, url).href : '',
  }
}

export function BookmarkBlock({ block, onChange }) {
  const media = useMedia(block, onChange)
  const { title, description, image } = block.props ?? {}

  if (media.editing) {
    return (
      <MediaPicker
        icon="🔖" title="Endereço do site" placeholder="https://exemplo.com" busyLabel="Buscando prévia…" {...media.pickerProps}
        onPick={async ({ url }) => {
          let preview = { title: '', description: '', image: '' }
          try { preview = await fetchPreview(url) } catch { /* sem prévia, fica só o link */ }
          media.pickerProps.onPick({ url, ...preview })
        }}
      />
    )
  }
  return (
    <div className="relative group/media">
      <SwapButton onClick={media.edit} />
      <a href={safeUrl(media.url)} target="_blank" rel="noopener noreferrer" className={`${CARD} !p-0 overflow-hidden !items-stretch`}>
        <span className="flex-1 p-3 min-w-0">
          <span className="block text-sm font-sans font-medium text-texto truncate">{title || media.url}</span>
          {description && <span className="text-xs font-sans text-texto-suave mt-0.5 line-clamp-2">{description}</span>}
          <span className="block text-xs font-sans text-texto-suave mt-1 truncate">{media.url}</span>
        </span>
        {safeUrl(image) && <img src={safeUrl(image)} alt="" className="w-28 object-cover shrink-0" onError={e => { e.currentTarget.style.display = 'none' }} />}
      </a>
    </div>
  )
}

// ─── Embed ────────────────────────────────────────────────────────

export function EmbedBlock({ block, onChange }) {
  const media = useMedia(block, onChange)
  if (media.editing) {
    return <MediaPicker icon="🔌" title="Endereço para incorporar" placeholder="https://…" {...media.pickerProps} />
  }
  return (
    <div className="rounded border border-borda/40 overflow-hidden my-1 relative group/media">
      <SwapButton onClick={media.edit} />
      <iframe
        src={getVideoEmbed(media.url) ?? safeUrl(media.url)} title="Conteúdo incorporado"
        className="w-full h-[400px] bg-white" sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
      />
    </div>
  )
}
