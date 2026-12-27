/**
 * InlineToolbar.jsx — Barra flutuante ao selecionar texto
 *
 * Aplica as marks direto nos segments do bloco (applyMark), sem execCommand,
 * para que tachado, código e cores sejam sempre gravados.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { applyMark } from './RichText.jsx'
import { TEXT_COLORS, BG_COLORS, getSelectionOffsets, setSelectionOffsets } from '../../lib/richText.js'
import { marksInRange } from '../../lib/blocks.js'
import { safeUrl } from '../../lib/url.js'

const COLOR_NAMES = Object.keys(TEXT_COLORS).filter(n => n !== 'default')
const HALF_WIDTH  = 140

const BUTTONS = [
  { type: 'bold',          title: 'Negrito (Ctrl+B)',      label: <strong>B</strong> },
  { type: 'italic',        title: 'Itálico (Ctrl+I)',      label: <em>I</em> },
  { type: 'underline',     title: 'Sublinhado (Ctrl+U)',   label: <u>U</u> },
  { type: 'strikethrough', title: 'Tachado (Ctrl+Shift+S)', label: <s>S</s> },
  { type: 'code',          title: 'Código (Ctrl+E)',       label: '</>' },
]

function ToolBtn({ active, children, ...props }) {
  return (
    <button
      type="button" aria-pressed={Boolean(active)} {...props}
      className={`w-7 h-7 flex items-center justify-center rounded text-xs font-medium transition-colors ${
        active ? 'bg-ouro text-texto' : 'text-card hover:bg-white/15'}`}
    >
      {children}
    </button>
  )
}

function Swatches({ title, palette, active, onPick }) {
  return (
    <>
      <p className="text-xs text-texto-suave font-sans mb-1 px-1">{title}</p>
      <div className="flex flex-wrap gap-1 mb-2">
        {COLOR_NAMES.map(name => (
          <button
            key={name} type="button" title={name} onClick={() => onPick(name)}
            className={`w-5 h-5 rounded border hover:scale-110 transition-transform ${active === name ? 'border-ouro ring-1 ring-ouro' : 'border-white/20'}`}
            style={{ backgroundColor: palette[name] }}
          />
        ))}
        <button
          type="button" title="Remover" onClick={() => onPick(null)}
          className="w-5 h-5 rounded border border-white/20 text-[9px] text-texto-suave hover:bg-white/10"
        >✕</button>
      </div>
    </>
  )
}

export function InlineToolbar({ editorRef }) {
  const [target, setTarget] = useState(null)   // { el, offsets, rect, marks }
  const [panel, setPanel]   = useState(null)   // 'colors' | 'link' | null
  const [linkUrl, setLinkUrl] = useState('')
  const panelRef = useRef(panel)
  panelRef.current = panel

  const update = useCallback(() => {
    if (panelRef.current === 'link') return    // o foco está no campo do link
    const sel = window.getSelection()
    const el  = sel?.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement)?.closest('[data-rich]')
    const offsets = el && editorRef.current?.contains(el) ? getSelectionOffsets(el) : null
    if (!offsets || offsets.start === offsets.end) { setTarget(null); setPanel(null); return }
    setTarget({
      el, offsets,
      rect:  sel.getRangeAt(0).getBoundingClientRect(),
      marks: marksInRange(el.richText.get(), offsets.start, offsets.end),
    })
  }, [editorRef])

  useEffect(() => {
    document.addEventListener('selectionchange', update)
    window.addEventListener('scroll', update, true)
    return () => {
      document.removeEventListener('selectionchange', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [update])

  if (!target) return null
  const { el, offsets, rect, marks } = target

  function apply(type, value) {
    applyMark(el, type, value, offsets)
    // Depois do render: devolve o foco (vindo do campo de link) e a seleção
    requestAnimationFrame(() => {
      if (!el.isConnected) return
      el.focus()
      setSelectionOffsets(el, offsets.start, offsets.end)
      update()
    })
  }

  function closeLink() {
    panelRef.current = null
    setPanel(null)
  }

  function submitLink(e) {
    e.preventDefault()
    const url = safeUrl(linkUrl)
    closeLink()
    apply('link', url || null)
  }

  const above = rect.top > 60
  return createPortal(
    <div
      className="escuro fixed z-[55]"
      style={{
        left: Math.max(HALF_WIDTH + 8, Math.min(rect.left + rect.width / 2, window.innerWidth - HALF_WIDTH - 8)),
        top:  above ? rect.top - 8 : rect.bottom + 8,
        transform: `translate(-50%, ${above ? '-100%' : '0'})`,
      }}
      onMouseDown={e => { if (e.target.tagName !== 'INPUT') e.preventDefault() }}
    >
      <div role="toolbar" aria-label="Formatação" className="flex items-center gap-0.5 bg-superficie border border-borda rounded shadow-livro px-1 py-0.5">
        {BUTTONS.map(b => (
          <ToolBtn key={b.type} title={b.title} active={marks[b.type]} onClick={() => apply(b.type)}>{b.label}</ToolBtn>
        ))}
        <div className="w-px h-4 bg-borda mx-0.5" />
        <ToolBtn title="Link" active={marks.link || panel === 'link'} onClick={() => {
          setLinkUrl(marks.link ?? '')
          setPanel(p => (p === 'link' ? null : 'link'))
        }}>🔗</ToolBtn>
        <ToolBtn title="Cor" active={marks.color || marks.bg || panel === 'colors'} onClick={() => setPanel(p => (p === 'colors' ? null : 'colors'))}>
          <span className="font-bold">A</span>
        </ToolBtn>
      </div>

      {panel === 'colors' && (
        <div className="absolute top-full left-1/2 -translate-x-1/2 mt-1 bg-superficie border border-borda rounded shadow-livro p-2 w-48">
          <Swatches title="Cor do texto" palette={TEXT_COLORS} active={marks.color} onPick={c => { setPanel(null); apply('color', c) }} />
          <Swatches title="Fundo" palette={BG_COLORS} active={marks.bg} onPick={c => { setPanel(null); apply('bg', c) }} />
        </div>
      )}

      {panel === 'link' && (
        <form onSubmit={submitLink} className="absolute top-full left-1/2 -translate-x-1/2 mt-1 flex gap-1 bg-superficie border border-borda rounded shadow-livro p-2">
          <input
            autoFocus value={linkUrl} onChange={e => setLinkUrl(e.target.value)}
            onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeLink(); apply('link', marks.link ?? null) } }}
            placeholder="https://… (vazio remove)" aria-label="Endereço do link"
            className="input-biblioteca text-xs w-56 py-1"
          />
          <button className="btn-primario text-xs py-1 px-2">OK</button>
        </form>
      )}
    </div>,
    document.body,
  )
}
