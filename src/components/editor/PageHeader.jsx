/**
 * PageHeader.jsx — Capa, ícone e título da página
 */

import React, { useLayoutEffect, useRef, useState } from 'react'
import { useDriveSrc } from '../../hooks/useDriveSrc.js'
import { useLibrary } from '../../contexts/LibraryContext.jsx'
import { useToast } from '../ui/Toast.jsx'
import { safeUrl } from '../../lib/url.js'

const EMOJI_SUGERIDOS = [
  '📖','📝','📚','📄','✍️','🖊️','🗒️','📋','🗂️','📁',
  '🎭','🗺️','🔮','🌟','⚡','🎯','🏆','🌿','🎨','🔬',
  '💡','🔑','🏛️','⚗️','🦋','🌙','🌊','🔥','❄️','🎵',
  '🐉','⚔️','🛡️','👑','🕯️','🦉',
]

function EmojiPicker({ onSelect, onClose }) {
  const [custom, setCustom] = useState('')
  const pick = emoji => { onSelect(emoji); onClose() }
  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div className="absolute z-50 top-full left-0 mt-2 bg-superficie border border-borda rounded shadow-livro p-3 w-64 animate-fade-in">
        <form className="flex gap-1 mb-2" onSubmit={e => { e.preventDefault(); if (custom.trim()) pick(custom.trim()) }}>
          <input
            autoFocus value={custom} onChange={e => setCustom(e.target.value)} maxLength={16}
            onKeyDown={e => { if (e.key === 'Escape') onClose() }}
            placeholder="Digite ou cole um emoji" className="input-biblioteca flex-1 min-w-0 py-1"
          />
          <button className="btn-primario px-2 py-1">OK</button>
        </form>
        <div className="grid grid-cols-8 gap-1">
          {EMOJI_SUGERIDOS.map(emoji => (
            <button key={emoji} type="button" onClick={() => pick(emoji)} className="w-7 h-7 text-lg rounded hover:bg-white/10">{emoji}</button>
          ))}
        </div>
        <button type="button" onClick={() => pick(null)} className="mt-2 w-full text-xs font-sans text-texto-suave hover:text-card py-1">Remover ícone</button>
      </div>
    </>
  )
}

function CoverForm({ onPick, onClose }) {
  const { uploadAsset } = useLibrary()
  const toast   = useToast()
  const fileRef = useRef(null)
  const [url, setUrl]   = useState('')
  const [busy, setBusy] = useState(false)

  async function upload(file) {
    if (!file) return
    setBusy(true)
    try { onPick((await uploadAsset(file)).url) } catch {
      toast.error('Não foi possível enviar a imagem para o Drive.')
      setBusy(false)
    }
  }

  return (
    <form
      className="flex flex-wrap gap-2 mb-3"
      onSubmit={e => { e.preventDefault(); if (safeUrl(url)) onPick(safeUrl(url)) }}
    >
      <input
        autoFocus value={url} onChange={e => setUrl(e.target.value)} disabled={busy}
        onKeyDown={e => { if (e.key === 'Escape') onClose() }}
        placeholder="Endereço da imagem de capa…" className="input-biblioteca flex-1 min-w-[12rem]"
      />
      <button className="btn-primario" disabled={busy || !url.trim()}>OK</button>
      <button type="button" disabled={busy} onClick={() => fileRef.current.click()} className="px-3 py-2 rounded border border-borda/60 text-sm font-sans text-texto hover:bg-black/5">
        {busy ? 'Enviando…' : 'Enviar arquivo'}
      </button>
      <button type="button" onClick={onClose} className="px-2 text-sm font-sans text-texto-suave">Cancelar</button>
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={e => upload(e.target.files?.[0])} />
    </form>
  )
}

export function PageHeader({ icon, cover, title, onIconChange, onCoverChange, onTitleChange, onEnter }) {
  const [showPicker, setShowPicker] = useState(false)
  const [showCover, setShowCover]   = useState(false)
  const titleRef = useRef(null)
  const coverSrc = useDriveSrc(cover)

  // O título cresce conforme quebra linha
  useLayoutEffect(() => {
    const el = titleRef.current
    const fit = () => { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px` }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [title])

  return (
    <div className="mb-6 group/header">
      {cover && (
        <div className="relative h-40 mb-4 rounded overflow-hidden group/cover bg-black/10">
          {coverSrc && <img src={coverSrc} alt="" className="w-full h-full object-cover" />}
          <div className="absolute bottom-2 right-2 flex gap-1 opacity-0 group-hover/cover:opacity-100 focus-within:opacity-100 transition-opacity">
            <button onClick={() => setShowCover(true)} className="px-2 py-1 rounded text-xs font-sans bg-black/70 text-white">Trocar capa</button>
            <button onClick={() => onCoverChange(null)} className="px-2 py-1 rounded text-xs font-sans bg-black/70 text-white">Remover</button>
          </div>
        </div>
      )}

      {showCover && <CoverForm onPick={url => { onCoverChange(url); setShowCover(false) }} onClose={() => setShowCover(false)} />}

      <div className="flex items-start gap-3">
        <div className="relative shrink-0">
          <button
            onClick={() => setShowPicker(v => !v)} title="Alterar ícone da página" aria-label="Alterar ícone da página"
            className={`text-4xl leading-none select-none hover:opacity-80 transition-opacity ${icon ? '' : 'opacity-30'}`}
          >{icon ?? '📄'}</button>
          {showPicker && <EmojiPicker onSelect={onIconChange} onClose={() => setShowPicker(false)} />}
        </div>

        <textarea
          ref={titleRef} rows={1} value={title} aria-label="Título da página" placeholder="Sem título"
          onChange={e => onTitleChange(e.target.value.replace(/\n/g, ' '))}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Enter' || (e.key === 'ArrowDown' && e.currentTarget.selectionStart === title.length)) { e.preventDefault(); onEnter() }
          }}
          className="flex-1 min-w-0 bg-transparent text-3xl leading-tight font-serif font-bold text-texto outline-none resize-none overflow-hidden placeholder:text-texto-suave/40"
        />
      </div>

      {!cover && !showCover && (
        <button
          onClick={() => setShowCover(true)}
          className="mt-1 text-xs font-sans text-texto-suave hover:text-texto opacity-0 group-hover/header:opacity-100 focus-visible:opacity-100 transition-opacity"
        >+ Adicionar capa</button>
      )}
    </div>
  )
}
