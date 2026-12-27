/**
 * BlockEditor.jsx — Editor de blocos completo
 *
 * Usado na página e no conteúdo dos itens de estante. Reúne a lista de
 * blocos, o menu "/", as menções "@", o menu do bloco, a barra de
 * formatação e o desfazer/refazer.
 */

import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { BlockList } from './BlockList.jsx'
import { SlashMenu, BLOCK_CATALOG } from './SlashMenu.jsx'
import { InlineToolbar } from './InlineToolbar.jsx'
import MentionPicker from './MentionPicker.jsx'
import FloatingMenu from './FloatingMenu.jsx'
import { EditorContext } from './EditorContext.js'
import { CALLOUT_COLORS } from './blocks/MediaBlocks.jsx'
import {
  createBlock, cloneBlocks, replaceBlock, updateBlock, findBlock, isRichBlock,
  segmentsText, removeRange, insertSegments, blockToText,
} from '../../lib/blocks.js'
import { getSelectionOffsets, setSelectionOffsets, caretRect } from '../../lib/richText.js'
import { BLOCK_TYPES as B } from '../../lib/constants.js'
import { useLibrary } from '../../contexts/LibraryContext.jsx'
import { useToast } from '../ui/Toast.jsx'

const UNDO_LIMIT  = 100
const COALESCE_MS = 700
const EDITABLE    = '[data-rich], textarea[data-code]'

// Texto entre o gatilho e o cursor: "/tit", "@dra"
const TRIGGERS = [
  { kind: 'slash',   re: /(?:^|\s)\/([^\s/]*(?: [^\s/]+)?)$/ },
  { kind: 'mention', re: /(?:^|\s)@([^@\n]{0,30})$/ },
]

const noComments = () => 0

/**
 * @param {Array} blocks
 * @param {(blocks: Array) => void} onChange
 * @param {(block, resumo: string) => void} [onComment] — habilita "Comentar"
 * @param {(blockId) => number} [commentCount]
 */
export default function BlockEditor({ blocks, onChange, onComment, commentCount = noComments, onOpenComments }) {
  const { uploadAsset } = useLibrary()
  const toast   = useToast()
  const rootRef = useRef(null)

  const blocksRef = useRef(blocks)
  blocksRef.current = blocks
  const changeRef = useRef(onChange)
  changeRef.current = onChange

  // ─── Foco depois do render ──────────────────────────────────────

  const pendingFocus = useRef(null)
  const [, bump] = useState(0)

  const focusBlock = useCallback((id, offset = 'end') => {
    pendingFocus.current = { id, offset }
    bump(n => n + 1)
  }, [])

  useLayoutEffect(() => {
    const target = pendingFocus.current
    if (!target) return
    pendingFocus.current = null
    const el = rootRef.current?.querySelector(`[data-block-id="${CSS.escape(target.id)}"]`)
      ?.querySelector(`${EDITABLE}, input, textarea`)
    if (!el) return
    el.focus()
    if (!el.richText) return
    const length = segmentsText(el.richText.get()).length
    setSelectionOffsets(el, target.offset === 'start' ? 0 : target.offset === 'end' ? length : Math.min(target.offset, length))
    if (el.getBoundingClientRect().bottom > window.innerHeight) el.scrollIntoView({ block: 'nearest' })
  })

  // ─── Alterações e desfazer ──────────────────────────────────────

  const undo = useRef({ past: [], future: [], key: null, at: 0 })

  const caretNow = () => {
    const el = document.activeElement?.closest?.('[data-rich]')
    const id = el?.closest('[data-block-id]')?.dataset.blockId
    return id ? { id, offset: getSelectionOffsets(el)?.start ?? 'end' } : null
  }

  /** key: digitação seguida no mesmo lugar vira um passo só de desfazer. */
  const apply = useCallback((fn, key = null) => {
    const before = blocksRef.current
    const caret  = caretNow()
    const next   = fn(before)
    if (next === before) return
    const u = undo.current
    if (!(key && key === u.key && Date.now() - u.at < COALESCE_MS)) {
      u.past = [...u.past, { blocks: before, caret }].slice(-UNDO_LIMIT)
    }
    Object.assign(u, { future: [], key, at: Date.now() })
    blocksRef.current = next
    changeRef.current(next)
  }, [])

  function travel(from, to) {
    const u = undo.current
    const step = u[from].at(-1)
    if (!step) return
    u[to]   = [...u[to], { blocks: blocksRef.current, caret: caretNow() }]
    u[from] = u[from].slice(0, -1)
    u.key   = null
    blocksRef.current = step.blocks
    changeRef.current(step.blocks)
    if (step.caret) focusBlock(step.caret.id, step.caret.offset)
  }

  function handleKeyDownCapture(e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.target.closest?.('[data-local], input')) return
    const key = e.key.toLowerCase()
    if (key !== 'z' && key !== 'y') return
    e.preventDefault()
    e.stopPropagation()
    if (key === 'y' || e.shiftKey) travel('future', 'past')
    else travel('past', 'future')
  }

  // ─── Navegação entre blocos com as setas ────────────────────────

  const moveFocus = useCallback((el, dir, x) => {
    const list = [...rootRef.current.querySelectorAll(EDITABLE)]
    const next = list[list.indexOf(el) + dir]
    if (!next) return false
    next.focus()
    if (!next.richText) {
      const at = dir > 0 ? 0 : next.value.length
      next.setSelectionRange(at, at)
      return true
    }
    // Tenta manter a coluna do cursor
    const box = next.getBoundingClientRect()
    const y   = dir > 0 ? box.top + 12 : box.bottom - 12
    const hit = x != null ? document.caretRangeFromPoint?.(x, y) : null
    if (hit && next.contains(hit.startContainer)) {
      const sel = window.getSelection()
      sel.removeAllRanges()
      sel.addRange(hit)
    } else setSelectionOffsets(next, dir > 0 ? 0 : segmentsText(next.richText.get()).length)
    return true
  }, [])

  // ─── Menus "/" e "@" ────────────────────────────────────────────

  const [trigger, setTrigger] = useState(null)   // { kind, query, from, to, blockId, rect }
  const dismissed = useRef(null)

  function handleInput(e) {
    const el  = e.target.closest?.('[data-rich]')
    const sel = el && getSelectionOffsets(el)
    if (!sel || sel.start !== sel.end) { setTrigger(null); return }
    const before  = segmentsText(el.richText.get()).slice(0, sel.start)
    const blockId = el.closest('[data-block-id]').dataset.blockId

    for (const { kind, re } of TRIGGERS) {
      const match = before.match(re)
      if (!match) continue
      const from = sel.start - match[1].length - 1
      const key  = `${blockId}:${from}`
      if (dismissed.current === key) return
      setTrigger({ kind, query: match[1], from, to: sel.start, blockId, key, rect: caretRect(el) })
      return
    }
    dismissed.current = null
    setTrigger(null)
  }

  const closeTrigger = useCallback(() => {
    setTrigger(t => { if (t) dismissed.current = t.key; return null })
  }, [])

  const handleSlash = useCallback((item) => {
    const { blockId, from, to } = trigger
    setTrigger(null)
    let focusId = blockId
    apply(bs => replaceBlock(bs, blockId, b => {
      const segments = removeRange(b.segments, from, to)
      const isEmpty  = !segmentsText(segments).trim()
      const rich     = isRichBlock(item.type)
      const props    = item.type === B.TOGGLE ? { open: true } : {}
      const children = item.type === B.TOGGLE ? [createBlock()] : []

      // Bloco vazio vira o tipo escolhido; com texto, o novo entra abaixo
      if (isEmpty && rich) return { ...b, type: item.type, segments: [], props, children: b.children?.length ? b.children : children }
      const fresh  = item.make?.() ?? createBlock(item.type, '', props, children)
      const after  = rich ? [] : [createBlock()]
      focusId = item.type === B.DIVIDER ? after[0].id : item.type === B.COLUMN_LIST ? fresh.children[0].children[0].id : fresh.id
      return [...(isEmpty ? [] : [{ ...b, segments }]), fresh, ...after]
    }))
    focusBlock(focusId, 'start')
  }, [trigger, apply, focusBlock])

  const handleMention = useCallback(({ label, path }) => {
    const { blockId, from, to } = trigger
    setTrigger(null)
    apply(bs => updateBlock(bs, blockId, {
      segments: insertSegments(removeRange(findBlock(bs, blockId).segments, from, to), from, [
        { text: label, marks: [{ type: 'link', value: path }] }, { text: ' ', marks: [] },
      ]),
    }))
    focusBlock(blockId, from + label.length + 1)
  }, [trigger, apply, focusBlock])

  // ─── Menu do bloco (⠿) ──────────────────────────────────────────

  const [menu, setMenu] = useState(null)   // { block, rect }
  const closeMenu = useCallback(() => setMenu(null), [])

  const menuItems = useMemo(() => {
    if (!menu) return []
    const { block } = menu
    return [
      ...(onComment ? [{ key: 'comment', label: 'Comentar', icon: '💬' }] : []),
      { key: 'duplicate', label: 'Duplicar', icon: '⧉' },
      { key: 'delete', label: 'Excluir', icon: '🗑', danger: true },
      ...(block.type === B.CALLOUT ? Object.entries(CALLOUT_COLORS).map(([id, c]) => ({
        key: `color:${id}`, label: c.label, group: 'Cor',
        icon: <span className="w-3 h-3 rounded-full" style={{ background: c.border }} />,
      })) : []),
      ...(isRichBlock(block.type) ? BLOCK_CATALOG
        .filter(i => isRichBlock(i.type) && i.type !== block.type)
        .map(i => ({ key: `type:${i.type}`, label: i.label, icon: i.icon, group: 'Transformar em' })) : []),
    ]
  }, [menu, onComment])

  const handleMenu = useCallback(({ key }) => {
    const { block } = menu
    setMenu(null)
    const [action, value] = key.split(':')
    if (action === 'comment') onComment(block, blockToText(block))
    if (action === 'color')   apply(bs => updateBlock(bs, block.id, { props: { ...block.props, color: value } }))
    if (action === 'duplicate') {
      const [copy] = cloneBlocks([block])
      apply(bs => replaceBlock(bs, block.id, b => [b, copy]))
    }
    if (action === 'delete') {
      apply(bs => {
        const next = replaceBlock(bs, block.id, () => [])
        return next.length ? next : [createBlock()]
      })
    }
    if (action === 'type') {
      apply(bs => replaceBlock(bs, block.id, b => {
        const { level } = b.props ?? {}
        const next = { ...b, type: value, props: { ...(level ? { level } : {}), ...(value === B.TOGGLE ? { open: true } : {}) } }
        // Só o toggle tem filhos: ao virar outro tipo, eles passam para fora
        return b.children?.length && value !== B.TOGGLE ? [{ ...next, children: [] }, ...b.children] : next
      }))
      focusBlock(block.id, 'end')
    }
  }, [menu, apply, focusBlock, onComment])

  // ─── Arquivos colados ou soltos ─────────────────────────────────

  const insertFiles = useCallback(async (afterId, files) => {
    toast.info(files.length === 1 ? 'Enviando arquivo…' : `Enviando ${files.length} arquivos…`)
    for (const file of files) {
      try {
        const media = await uploadAsset(file)
        const type  = { image: B.IMAGE, video: B.VIDEO, audio: B.AUDIO }[file.type.split('/')[0]] ?? B.FILE
        const block = createBlock(type, '', media)
        apply(bs => (afterId && findBlock(bs, afterId) ? replaceBlock(bs, afterId, b => [b, block]) : [...bs, block]))
      } catch (err) {
        console.error('[Editor] Upload falhou:', err)
        toast.error(`Não foi possível enviar "${file.name}".`)
      }
    }
  }, [apply, toast, uploadAsset])

  const editor = useMemo(() => ({
    apply, focusBlock, moveFocus, uploadAsset, insertFiles, commentCount,
    openComments: () => onOpenComments?.(),
    openBlockMenu: (block, rect) => setMenu({ block, rect }),
    addParagraphAfter(id) {
      const p = createBlock()
      apply(bs => replaceBlock(bs, id, b => [b, p]))
      focusBlock(p.id, 'start')
    },
  }), [apply, focusBlock, moveFocus, uploadAsset, insertFiles, commentCount, onOpenComments])

  /** Clique abaixo do último bloco: continua escrevendo ali. */
  function handleTailClick() {
    const last = blocksRef.current.at(-1)
    if (last?.type === B.TEXT && !segmentsText(last.segments)) { focusBlock(last.id, 'end'); return }
    const p = createBlock()
    apply(bs => [...bs, p])
    focusBlock(p.id, 'start')
  }

  return (
    <EditorContext.Provider value={editor}>
      <div
        ref={rootRef} data-block-editor
        onInput={handleInput}
        onKeyDownCapture={handleKeyDownCapture}
        onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault() }}
        onDrop={e => {
          if (!e.dataTransfer.files.length) return
          e.preventDefault()
          insertFiles(e.target.closest('[data-block-id]')?.dataset.blockId, [...e.dataTransfer.files])
        }}
      >
        <BlockList blocks={blocks} />
        <div className="h-24 cursor-text" onClick={handleTailClick} aria-hidden="true" />
      </div>

      {trigger?.kind === 'slash' && (
        <SlashMenu rect={trigger.rect} query={trigger.query} onSelect={handleSlash} onClose={closeTrigger} />
      )}
      {trigger?.kind === 'mention' && (
        <MentionPicker rect={trigger.rect} query={trigger.query} onSelect={handleMention} onClose={closeTrigger} />
      )}
      {menu && <FloatingMenu rect={menu.rect} items={menuItems} title="Opções do bloco" onSelect={handleMenu} onClose={closeMenu} />}
      <InlineToolbar editorRef={rootRef} />
    </EditorContext.Provider>
  )
}
