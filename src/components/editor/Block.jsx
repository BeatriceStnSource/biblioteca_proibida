/**
 * Block.jsx — Um bloco: alça de arrastar/menu, teclado e componente do tipo
 */

import React from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { BLOCK_TYPES as B } from '../../lib/constants.js'
import {
  createBlock, updateBlock, isRichBlock, isListBlock, segmentsText, removeRange,
} from '../../lib/blocks.js'
import { caretRect, getSelectionOffsets } from '../../lib/richText.js'
import { useEditor } from './EditorContext.js'

import { TextBlock }                             from './blocks/TextBlock.jsx'
import { BulletBlock, NumberedBlock, TodoBlock } from './blocks/ListBlocks.jsx'
import {
  CalloutBlock, CodeBlock, DividerBlock, ImageBlock, VideoBlock, AudioBlock,
  FileBlock, BookmarkBlock, EmbedBlock,
} from './blocks/MediaBlocks.jsx'
import { ToggleBlock, EquationBlock, ColumnListBlock } from './blocks/AdvancedBlocks.jsx'

const COMPONENTS = {
  [B.TEXT]: TextBlock, [B.H1]: TextBlock, [B.H2]: TextBlock, [B.H3]: TextBlock, [B.QUOTE]: TextBlock,
  [B.BULLET]: BulletBlock, [B.NUMBERED]: NumberedBlock, [B.TODO]: TodoBlock,
  [B.CALLOUT]: CalloutBlock, [B.CODE]: CodeBlock, [B.DIVIDER]: DividerBlock,
  [B.IMAGE]: ImageBlock, [B.VIDEO]: VideoBlock, [B.AUDIO]: AudioBlock, [B.FILE]: FileBlock,
  [B.BOOKMARK]: BookmarkBlock, [B.EMBED]: EmbedBlock,
  [B.TOGGLE]: ToggleBlock, [B.EQUATION]: EquationBlock, [B.COLUMN_LIST]: ColumnListBlock,
}

// Atalhos de Markdown no começo de um parágrafo
const SHORTCUTS = [
  [/^#\s/, B.H1], [/^##\s/, B.H2], [/^###\s/, B.H3],
  [/^[-*+]\s/, B.BULLET], [/^1[.)]\s/, B.NUMBERED],
  [/^\[\s?\]\s/, B.TODO], [/^\[x\]\s/i, B.TODO, { checked: true }],
  [/^>\s/, B.QUOTE], [/^```/, B.CODE], [/^---$/, B.DIVIDER],
]

const MAX_LEVEL = 6

export function Block({ block, number, ops }) {
  const editor = useEditor()
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: block.id })

  const patch = (p, coalesce) => editor.apply(bs => updateBlock(bs, block.id, p), coalesce)
  const level = block.props?.level ?? 0
  const setLevel = l => patch({ props: { ...block.props, level: Math.max(0, Math.min(l, MAX_LEVEL)) } })

  function handleText(segments) {
    const text = segmentsText(segments)
    const find = t => SHORTCUTS.find(([re]) => re.test(t))
    // Só converte quando o prefixo acabou de ser digitado, não ao editar texto antigo
    const shortcut = block.type === B.TEXT && find(text)
    if (shortcut && !find(segmentsText(block.segments))) {
      const [re, type, props = {}] = shortcut
      const rest = removeRange(segments, 0, text.match(re)[0].length)
      if (type === B.DIVIDER) { ops.replaceWith(block.id, [createBlock(B.DIVIDER), createBlock()]); return }
      patch({ type, segments: rest, props })
      editor.focusBlock(block.id, 'start')
      return
    }
    patch({ segments }, `text:${block.id}`)
  }

  function handleKeyDown(e) {
    const el  = e.currentTarget
    const sel = getSelectionOffsets(el)
    if (!sel) return
    const length = segmentsText(block.segments).length
    const caret  = sel.start === sel.end

    if (e.key === 'Enter') {
      e.preventDefault()
      if (e.shiftKey) { document.execCommand('insertLineBreak'); return }
      if (length === 0 && isListBlock(block.type)) {
        // Enter em item vazio sai da lista
        if (level > 0) setLevel(level - 1)
        else {
          patch({ type: B.TEXT, props: {} })
          editor.focusBlock(block.id, 'start')   // o campo é outro componente
        }
        return
      }
      ops.split(block, sel)
    }
    else if (e.key === 'Backspace' && caret && sel.start === 0) {
      e.preventDefault()
      if (level > 0) setLevel(level - 1)
      else if (block.type !== B.TEXT) {
        if (block.type === B.TOGGLE && block.children?.length) ops.unwrap(block)
        else patch({ type: B.TEXT, props: {} })
        editor.focusBlock(block.id, 'start')
      }
      else ops.mergeWithPrevious(block)
    }
    else if (e.key === 'Delete' && caret && sel.start === length) {
      if (ops.mergeNext(block)) e.preventDefault()
    }
    else if (e.key === 'Tab') {
      e.preventDefault()
      setLevel(level + (e.shiftKey ? -1 : 1))
    }
    else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && caret && !e.shiftKey) {
      const rect = caretRect(el)
      const box  = el.getBoundingClientRect()
      const line = parseFloat(getComputedStyle(el).lineHeight) || 24
      const atEdge = length === 0 || (e.key === 'ArrowUp' ? rect.top - box.top < line * 0.7 : box.bottom - rect.bottom < line * 0.7)
      if (atEdge && editor.moveFocus(el, e.key === 'ArrowUp' ? -1 : 1, length ? rect.left : box.left)) e.preventDefault()
    }
  }

  const Component = COMPONENTS[block.type]
  const comments  = editor.commentCount(block.id)
  const rich      = isRichBlock(block.type)

  return (
    <div
      ref={setNodeRef}
      data-block-id={block.id}
      style={{ transform: CSS.Translate.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }}
      className="group/block relative py-0.5"
    >
      <div className="absolute right-full top-1 pr-1 flex items-center opacity-0 group-hover/block:opacity-100 focus-within:opacity-100 transition-opacity text-texto-suave">
        <button
          type="button" title="Adicionar bloco abaixo" aria-label="Adicionar bloco abaixo"
          onClick={() => ops.insertAfter(block.id, createBlock())}
          className="w-5 h-6 rounded hover:bg-black/10 leading-none"
        >+</button>
        <button
          type="button" {...attributes} {...listeners}
          title="Arraste para mover, clique para opções" aria-label="Opções do bloco"
          onClick={e => editor.openBlockMenu(block, e.currentTarget.getBoundingClientRect())}
          className="w-5 h-6 rounded hover:bg-black/10 leading-none cursor-grab active:cursor-grabbing touch-none"
        >⠿</button>
      </div>

      {comments > 0 && (
        <button
          type="button" title="Ver comentários" onClick={() => editor.openComments()}
          className="absolute left-full top-1 ml-1 text-xs font-sans text-texto-suave hover:text-destaque whitespace-nowrap"
        >💬 {comments}</button>
      )}

      {Component
        ? (
          <Component
            block={block}
            number={number}
            onChange={patch}
            {...(rich ? {
              richProps: {
                segments: block.segments, onChange: handleText, onKeyDown: handleKeyDown,
                onPasteLines: (text, sel) => ops.pasteLines(block, text, sel),
                onPasteFiles: files => editor.insertFiles(block.id, files),
              },
            } : {})}
          />
        )
        : <p className="text-sm font-sans text-texto-suave italic">Bloco de tipo desconhecido: {block.type}</p>}
    </div>
  )
}
