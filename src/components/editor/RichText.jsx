/**
 * RichText.jsx — Campo de texto com formatação (contentEditable ⇄ segments)
 *
 * O DOM é do navegador enquanto se digita; o React só o reescreve quando os
 * segments mudam por fora (desfazer, formatação, dividir bloco), e nesse
 * caso devolve o cursor ao lugar.
 */

import React, { useCallback, useLayoutEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  segmentsToHtml, domToSegments, getSelectionOffsets, setSelectionOffsets,
} from '../../lib/richText.js'
import { insertSegments, marksInRange, removeRange, segmentsText, setMark } from '../../lib/blocks.js'

const SHORTCUTS = { b: 'bold', i: 'italic', u: 'underline', e: 'code' }

/**
 * Liga/desliga uma mark na seleção. value: undefined alterna; null remove;
 * outro valor aplica (cor, link). Retorna false se não há texto selecionado.
 */
export function applyMark(el, type, value, offsets = getSelectionOffsets(el)) {
  if (!el?.richText || !offsets || offsets.start === offsets.end) return false
  const segments = el.richText.get()
  const active   = marksInRange(segments, offsets.start, offsets.end)[type]
  el.richText.set(setMark(segments, offsets.start, offsets.end, type, value === undefined ? !active : value))
  return true
}

export function RichTextEditor({
  segments = [], onChange, onKeyDown, onPasteLines, onPasteFiles,
  placeholder = '', className = '', style,
}) {
  const ref       = useRef(null)
  const last      = useRef(null)     // segments que o DOM mostra agora
  const composing = useRef(false)
  const navigate  = useNavigate()

  useLayoutEffect(() => {
    const el = ref.current
    if (segments === last.current) return
    last.current = segments
    const html = segmentsToHtml(segments)
    if (el.innerHTML === html) return
    const caret = document.activeElement === el ? getSelectionOffsets(el) : null
    el.innerHTML = html
    if (caret) setSelectionOffsets(el, caret.start, caret.end)
  }, [segments])

  const emit = useCallback((next) => { onChange(next) }, [onChange])

  // Acesso para a barra de formatação e o menu "/"
  useLayoutEffect(() => {
    ref.current.richText = { get: () => last.current ?? [], set: emit }
  }, [emit])

  function handleInput() {
    if (composing.current) return
    const el   = ref.current
    const next = domToSegments(el)
    if (next.length === 0 && el.innerHTML) el.innerHTML = ''   // remove <br> residual
    last.current = next
    emit(next)
  }

  function handleKeyDown(e) {
    if (e.nativeEvent.isComposing) return
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const key  = e.key.toLowerCase()
      const mark = e.shiftKey ? (key === 's' ? 'strikethrough' : null) : SHORTCUTS[key]
      if (mark && applyMark(ref.current, mark)) { e.preventDefault(); return }
      if (mark === 'code') e.preventDefault()
    }
    onKeyDown?.(e)
  }

  function handlePaste(e) {
    const el    = ref.current
    const files = [...e.clipboardData.files]
    const text  = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n')
    e.preventDefault()
    if (files.length && !text && onPasteFiles) { onPasteFiles(files); return }

    const sel = getSelectionOffsets(el)
    if (!sel || !text) return
    const url = /^https?:\/\/\S+$/.test(text.trim()) ? text.trim() : null

    if (url && sel.start !== sel.end) { applyMark(el, 'link', url, sel); return }
    if (text.trim().includes('\n') && onPasteLines) { onPasteLines(text, sel); return }

    const clean = text.replace(/\n+$/, '')
    const base  = removeRange(last.current, sel.start, sel.end)
    const next  = insertSegments(base, sel.start, [{ text: clean, marks: url ? [{ type: 'link', value: url }] : [] }])
    // Escreve direto no DOM para o cursor ficar depois do texto colado
    el.innerHTML = segmentsToHtml(next)
    last.current = next
    setSelectionOffsets(el, sel.start + clean.length)
    emit(next)
  }

  function handleClick(e) {
    const link = e.target.closest('a[href]')
    if (!link || !window.getSelection()?.isCollapsed) return
    e.preventDefault()
    const href = link.getAttribute('href')
    if (href.startsWith('/')) navigate(href)
    else window.open(href, '_blank', 'noopener')
  }

  return (
    <div
      ref={ref}
      data-rich
      role="textbox"
      aria-multiline="true"
      aria-label={placeholder}
      contentEditable
      suppressContentEditableWarning
      onInput={handleInput}
      onKeyDown={handleKeyDown}
      onPaste={handlePaste}
      onClick={handleClick}
      onCompositionStart={() => { composing.current = true }}
      onCompositionEnd={() => { composing.current = false; handleInput() }}
      data-placeholder={segmentsText(segments) ? undefined : placeholder}
      className={className}
      style={{ minHeight: '1.5em', ...style }}
    />
  )
}
