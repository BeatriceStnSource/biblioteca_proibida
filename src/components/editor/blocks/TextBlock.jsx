/**
 * TextBlock.jsx — Parágrafo, títulos e citação
 */
import React from 'react'
import { RichTextEditor } from '../RichText.jsx'
import { BLOCK_TYPES as B } from '../../../lib/constants.js'

const STYLES = {
  [B.TEXT]:  ['text-editor-body font-serif text-texto', 'Escreva algo ou digite / para comandos…'],
  [B.H1]:    ['text-editor-h1 font-serif text-texto border-b border-borda/30 pb-1 mt-4', 'Título 1'],
  [B.H2]:    ['text-editor-h2 font-serif text-texto mt-3', 'Título 2'],
  [B.H3]:    ['text-editor-h3 font-serif text-texto mt-2', 'Título 3'],
  [B.QUOTE]: ['text-editor-body font-serif italic text-texto-suave border-l-4 border-ouro pl-4', 'Citação…'],
}

export function TextBlock({ block, richProps }) {
  const [className, placeholder] = STYLES[block.type] ?? STYLES[B.TEXT]
  return (
    <div style={{ paddingLeft: (block.props?.level ?? 0) * 24 }}>
      <RichTextEditor {...richProps} placeholder={placeholder} className={className} />
    </div>
  )
}
