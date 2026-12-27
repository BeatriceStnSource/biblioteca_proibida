/**
 * BlockList.jsx — Lista de blocos irmãos (página, toggle ou coluna)
 *
 * Arrastar para reordenar, dividir, juntar, colar e numeração automática.
 * Toda alteração passa por editor.apply, que recebe a árvore mais recente.
 */

import React, { useMemo } from 'react'
import {
  DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors,
} from '@dnd-kit/core'
import {
  SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy, arrayMove,
} from '@dnd-kit/sortable'
import { restrictToVerticalAxis } from '@dnd-kit/modifiers'

import { Block } from './Block.jsx'
import { useEditor } from './EditorContext.js'
import {
  createBlock, updateBlock, isRichBlock, isListBlock, segmentsText,
  splitSegments, compactSegments, insertSegments, removeRange,
} from '../../lib/blocks.js'
import { markdownToBlocks } from '../../lib/importExport.js'
import { BLOCK_TYPES as B } from '../../lib/constants.js'

/** Número de cada item de lista numerada, por nível; reinicia fora da lista. */
function numberBlocks(blocks) {
  const counters = []
  return blocks.map(b => {
    if (!isListBlock(b.type)) { counters.length = 0; return undefined }
    const level = b.props?.level ?? 0
    counters.length = Math.min(counters.length, level + 1)
    if (b.type !== B.NUMBERED) { counters.length = Math.min(counters.length, level); return undefined }
    counters[level] = (counters[level] ?? 0) + 1
    return counters[level]
  })
}

export function BlockList({ blocks, parentId = null }) {
  const editor = useEditor()
  const { apply, focusBlock } = editor

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const ops = useMemo(() => {
    /** Aplica fn à lista de irmãos deste nível. */
    const siblings = (fn) => apply(root => {
      if (parentId === null) return fn(root)
      return updateParent(root, parentId, fn)
    })
    const insertAt = (list, i, ...items) => [...list.slice(0, i), ...items, ...list.slice(i)]

    return {
      siblings,

      insertAfter(id, block) {
        siblings(list => insertAt(list, list.findIndex(b => b.id === id) + 1, block))
        focusBlock(block.id, 'start')
      },

      replaceWith(id, items) {
        siblings(list => list.flatMap(b => (b.id === id ? items : [b])))
        focusBlock(items.at(-1).id, 'start')
      },

      split(block, { start, end }) {
        const [left]    = splitSegments(block.segments, start)
        const [, right] = splitSegments(block.segments, end)

        // Enter em toggle aberto escreve dentro dele
        if (block.type === B.TOGGLE && block.props?.open) {
          const child = createBlock(B.TEXT, right)
          siblings(list => list.map(b => (b.id === block.id ? { ...b, segments: left, children: [child, ...(b.children ?? [])] } : b)))
          focusBlock(child.id, 'start')
          return
        }

        const list  = isListBlock(block.type)
        const type  = list ? block.type : B.TEXT
        const props = list ? { level: block.props?.level ?? 0 } : {}

        // No começo de um bloco com texto: abre linha acima e mantém o tipo
        if (start === 0 && end === 0 && right.length) {
          const above = createBlock(type, '', props)
          siblings(l => insertAt(l, l.findIndex(b => b.id === block.id), above))
          focusBlock(block.id, 'start')
          return
        }
        const next = createBlock(type, right, props)
        siblings(l => insertAt(l.map(b => (b.id === block.id ? { ...b, segments: left } : b)), l.findIndex(b => b.id === block.id) + 1, next))
        focusBlock(next.id, 'start')
      },

      mergeWithPrevious(block) {
        siblings(list => {
          const i = list.findIndex(b => b.id === block.id)
          const prev = list[i - 1]
          if (!prev) {
            if (list.length > 1 && !segmentsText(block.segments)) {
              focusBlock(list[1].id, 'start')
              return list.slice(1)
            }
            return list
          }
          if (isRichBlock(prev.type)) {
            focusBlock(prev.id, segmentsText(prev.segments).length)
            return list.flatMap(b => {
              if (b.id === prev.id) return [{ ...b, segments: compactSegments([...b.segments, ...block.segments]) }]
              return b.id === block.id ? [] : [b]
            })
          }
          if (prev.type === B.DIVIDER) {
            focusBlock(block.id, 'start')
            return list.filter(b => b.id !== prev.id)
          }
          // Antes há mídia ou código: apaga só o parágrafo, se vazio
          if (segmentsText(block.segments)) return list
          focusBlock(prev.id, 'end')
          return list.filter(b => b.id !== block.id)
        })
      },

      /** Delete no fim: puxa o próximo bloco. Retorna true se tratou. */
      mergeNext(block) {
        const next = blocks[blocks.findIndex(b => b.id === block.id) + 1]
        if (!next) return true
        if (next.type === B.DIVIDER) { siblings(list => list.filter(b => b.id !== next.id)); return true }
        if (!isRichBlock(next.type) || next.children?.length) return true
        siblings(list => list.flatMap(b => {
          if (b.id === block.id) return [{ ...b, segments: compactSegments([...b.segments, ...next.segments]) }]
          return b.id === next.id ? [] : [b]
        }))
        return true
      },

      /** Desfaz um toggle sem perder o que está dentro. */
      unwrap(block) {
        siblings(list => list.flatMap(b => (b.id === block.id ? [{ ...b, type: B.TEXT, props: {}, children: [] }, ...b.children] : [b])))
      },

      /** Colar várias linhas: cada uma vira um bloco (entende Markdown). */
      pasteLines(block, text, { start, end }) {
        const pasted = markdownToBlocks(text)
        if (!pasted.length) return
        const base    = removeRange(block.segments, start, end)
        const isEmpty = !segmentsText(base)
        siblings(list => list.flatMap(b => {
          if (b.id !== block.id) return [b]
          if (isEmpty) return pasted
          const [first, ...rest] = pasted
          if (!isRichBlock(first.type)) return [{ ...b, segments: base }, ...pasted]
          return [{ ...b, segments: insertSegments(base, start, first.segments) }, ...rest]
        }))
        focusBlock((isEmpty || pasted.length > 1 ? pasted.at(-1) : block).id, 'end')
      },
    }
  }, [apply, focusBlock, parentId, blocks])

  function handleDragEnd({ active, over }) {
    if (!over || active.id === over.id) return
    ops.siblings(list => {
      const from = list.findIndex(b => b.id === active.id)
      const to   = list.findIndex(b => b.id === over.id)
      return from === -1 || to === -1 ? list : arrayMove(list, from, to)
    })
  }

  if (!blocks.length) {
    return (
      <button
        type="button"
        className="w-full text-left text-editor-body font-serif text-texto-suave/70 py-1"
        onClick={() => {
          const b = createBlock()
          ops.siblings(list => [...list, b])
          focusBlock(b.id, 'start')
        }}
      >
        Clique para começar a escrever…
      </button>
    )
  }

  const numbers = numberBlocks(blocks)
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis]} onDragEnd={handleDragEnd}>
      <SortableContext items={blocks.map(b => b.id)} strategy={verticalListSortingStrategy}>
        <div className="flex flex-col gap-0.5">
          {blocks.map((block, i) => <Block key={block.id} block={block} number={numbers[i]} ops={ops} />)}
        </div>
      </SortableContext>
    </DndContext>
  )
}

function updateParent(root, parentId, fn) {
  let children = null
  const find = list => list.some(b => (b.id === parentId ? (children = b.children ?? [], true) : find(b.children ?? [])))
  if (!find(root)) return root
  const next = fn(children)
  return next === children ? root : updateBlock(root, parentId, { children: next })
}
