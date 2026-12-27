/**
 * AdvancedBlocks.jsx — Toggle, colunas e equação (KaTeX)
 */
import React, { useEffect, useState } from 'react'
import { RichTextEditor } from '../RichText.jsx'
import { BlockList } from '../BlockList.jsx'

// ─── Toggle ───────────────────────────────────────────────────────

export function ToggleBlock({ block, onChange, richProps }) {
  const open = Boolean(block.props?.open)
  return (
    <div>
      <div className="flex items-start gap-1">
        <button
          type="button" aria-expanded={open} aria-label={open ? 'Recolher' : 'Expandir'}
          onMouseDown={e => e.preventDefault()}
          onClick={() => onChange({ props: { ...block.props, open: !open } })}
          className="mt-1 w-6 h-6 text-xs text-texto-suave hover:text-destaque shrink-0 transition-transform"
          style={{ transform: open ? 'rotate(90deg)' : 'none' }}
        >▶</button>
        <RichTextEditor {...richProps} placeholder="Toggle" className="flex-1 min-w-0 text-editor-body font-serif font-medium text-texto" />
      </div>
      {open && (
        <div className="ml-3 pl-10 mt-1 border-l border-borda/40">
          <BlockList blocks={block.children ?? []} parentId={block.id} />
        </div>
      )}
    </div>
  )
}

// ─── Colunas ──────────────────────────────────────────────────────

export function ColumnListBlock({ block }) {
  const columns = block.children ?? []
  return (
    <div className="grid gap-x-12 gap-y-4 max-sm:!grid-cols-1" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}>
      {columns.map(col => (
        <div key={col.id} className="min-w-0">
          <BlockList blocks={col.children ?? []} parentId={col.id} />
        </div>
      ))}
    </div>
  )
}

// ─── Equação ──────────────────────────────────────────────────────

let katexPromise = null
/** O KaTeX só é baixado quando a página tem uma equação. */
function loadKatex() {
  katexPromise ??= Promise.all([import('katex'), import('katex/dist/katex.min.css')]).then(([m]) => m.default)
  return katexPromise
}

export function EquationBlock({ block, onChange }) {
  const latex = (block.segments ?? []).map(s => s.text).join('') || block.props?.latex || ''
  const [editing, setEditing] = useState(!latex)
  const [html, setHtml]       = useState(null)

  useEffect(() => {
    let alive = true
    if (latex) {
      loadKatex()
        .then(katex => { if (alive) setHtml(katex.renderToString(latex, { throwOnError: false, displayMode: true })) })
        .catch(() => { katexPromise = null })
    } else setHtml(null)
    return () => { alive = false }
  }, [latex])

  function commit(value) {
    const val = value.trim()
    if (val !== latex) onChange({ segments: val ? [{ text: val, marks: [] }] : [] })
    if (val) setEditing(false)
  }

  if (editing) {
    return (
      <div className="border border-borda/60 rounded p-3 bg-black/5">
        <p className="text-xs font-sans text-texto-suave mb-1">Equação em LaTeX</p>
        <textarea
          data-local autoFocus defaultValue={latex} spellCheck={false}
          onBlur={e => commit(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Escape' || (e.key === 'Enter' && e.shiftKey)) { e.preventDefault(); commit(e.currentTarget.value) }
          }}
          placeholder="\int_0^\infty e^{-x^2} dx = \frac{\sqrt{\pi}}{2}"
          className="escuro w-full bg-fundo text-card font-mono text-sm p-2 rounded outline-none resize-y min-h-[60px]"
        />
        <p className="text-[11px] font-sans text-texto-suave mt-1">Shift+Enter ou Esc para mostrar</p>
      </div>
    )
  }

  return (
    <button
      type="button" title="Clique para editar" onClick={() => setEditing(true)}
      className="w-full text-center py-2 text-texto hover:bg-black/5 rounded transition-colors overflow-x-auto"
    >
      {html
        ? <span dangerouslySetInnerHTML={{ __html: html }} />
        : <code className="font-mono text-sm text-texto-suave">{latex || 'Clique para adicionar a equação'}</code>}
    </button>
  )
}
