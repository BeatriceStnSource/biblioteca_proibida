/**
 * richText.js — Conversão entre segments e o DOM do contentEditable
 *
 * Marks: 'bold' | 'italic' | 'underline' | 'strikethrough' | 'code'
 *        { type: 'color' | 'bg', value: nome da paleta }
 *        { type: 'link', value: url }
 */

import { safeUrl } from './url.js'
import { compactSegments } from './blocks.js'

export const TEXT_COLORS = {
  default:  'inherit',
  cinza:    '#979A9B',
  marrom:   '#9F6B53',
  laranja:  '#D9730D',
  amarelo:  '#CB912F',
  verde:    '#448361',
  azul:     '#337EA9',
  roxo:     '#9065B0',
  rosa:     '#C14C8A',
  vermelho: '#D44C47',
}

export const BG_COLORS = {
  default:  'transparent',
  cinza:    '#E3E2E0',
  marrom:   '#EEE0DA',
  laranja:  '#FAD9BC',
  amarelo:  '#FBF3DB',
  verde:    '#DBEDDB',
  azul:     '#D3E5EF',
  roxo:     '#E8DEEE',
  rosa:     '#F5E0EB',
  vermelho: '#FFE2DD',
}

// ─── segments → HTML ──────────────────────────────────────────────

const escapeHtml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const SIMPLE_TAGS = { bold: 'strong', italic: 'em', underline: 'u', strikethrough: 's' }

export function segmentsToHtml(segments = []) {
  const html = segments.map(({ text, marks = [] }) => {
    let out = escapeHtml(text).replace(/\n/g, '<br>')
    for (const mark of [...marks].reverse()) {
      if (SIMPLE_TAGS[mark])          out = `<${SIMPLE_TAGS[mark]}>${out}</${SIMPLE_TAGS[mark]}>`
      else if (mark === 'code')       out = `<code class="rich-code">${out}</code>`
      else if (mark?.type === 'link') out = `<a href="${escapeHtml(safeUrl(mark.value))}" class="rich-link">${out}</a>`
      else if (mark?.type === 'color') out = `<span data-color="${escapeHtml(mark.value)}" style="color:${escapeHtml(TEXT_COLORS[mark.value] ?? mark.value)}">${out}</span>`
      else if (mark?.type === 'bg')   out = `<span data-bg="${escapeHtml(mark.value)}" class="rich-bg" style="background-color:${escapeHtml(BG_COLORS[mark.value] ?? mark.value)}">${out}</span>`
    }
    return out
  }).join('')
  // O navegador só mostra a última quebra de linha se houver algo depois dela
  return html.endsWith('<br>') ? `${html}<br data-filler>` : html
}

// ─── DOM → segments ───────────────────────────────────────────────

const TAG_MARKS = {
  STRONG: 'bold', B: 'bold', EM: 'italic', I: 'italic', U: 'underline',
  S: 'strikethrough', DEL: 'strikethrough', STRIKE: 'strikethrough', CODE: 'code',
}
const BLOCK_TAGS = new Set(['DIV', 'P', 'LI', 'H1', 'H2', 'H3'])

export function domToSegments(root) {
  const out = []

  function walk(node, marks) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent.replace(/\u00a0/g, ' ')
      if (text) out.push({ text, marks })
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    if (node.tagName === 'BR') { out.push({ text: '\n', marks: [] }); return }
    if (BLOCK_TAGS.has(node.tagName) && out.length) out.push({ text: '\n', marks: [] })

    const add = []
    if (TAG_MARKS[node.tagName]) add.push(TAG_MARKS[node.tagName])
    if (node.tagName === 'A' && node.getAttribute('href')) add.push({ type: 'link', value: node.getAttribute('href') })
    if (node.dataset.color) add.push({ type: 'color', value: node.dataset.color })
    if (node.dataset.bg)    add.push({ type: 'bg', value: node.dataset.bg })
    const next = [...marks, ...add.filter(m => typeof m !== 'string' || !marks.includes(m))]
    node.childNodes.forEach(child => walk(child, next))
  }
  root.childNodes.forEach(child => walk(child, []))

  // Desconta a quebra final que o navegador mantém só para posicionar o cursor
  const last = out[out.length - 1]
  if (last?.text === '\n' && root.lastChild?.nodeName === 'BR') out.pop()
  return compactSegments(out)
}

// ─── Cursor (posições em caracteres dentro do bloco) ──────────────

function lengthBefore(root, node, offset) {
  const range = document.createRange()
  range.selectNodeContents(root)
  range.setEnd(node, offset)
  const frag = range.cloneContents()
  let n = 0
  const walker = document.createTreeWalker(frag, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  while (walker.nextNode()) {
    const cur = walker.currentNode
    if (cur.nodeType === Node.TEXT_NODE) n += cur.textContent.length
    else if (cur.tagName === 'BR') n += 1
  }
  return n
}

/** { start, end } da seleção dentro de `el`, ou null. */
export function getSelectionOffsets(el) {
  const sel = window.getSelection()
  if (!el || !sel?.rangeCount) return null
  const r = sel.getRangeAt(0)
  if (!el.contains(r.startContainer) || !el.contains(r.endContainer)) return null
  const start = lengthBefore(el, r.startContainer, r.startOffset)
  return { start, end: r.collapsed ? start : lengthBefore(el, r.endContainer, r.endOffset) }
}

function locate(el, offset) {
  let left = offset
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  while (walker.nextNode()) {
    const node = walker.currentNode
    if (node.nodeType === Node.TEXT_NODE) {
      if (left <= node.textContent.length) return [node, left]
      left -= node.textContent.length
    } else if (node.tagName === 'BR') {
      const idx = [...node.parentNode.childNodes].indexOf(node)
      if (left === 0) return [node.parentNode, idx]
      left -= 1
      if (left === 0 && !node.nextSibling) return [node.parentNode, idx + 1]
    }
  }
  return [el, el.childNodes.length]
}

export function setSelectionOffsets(el, start, end = start) {
  const range = document.createRange()
  range.setStart(...locate(el, start))
  range.setEnd(...locate(el, end))
  const sel = window.getSelection()
  sel.removeAllRanges()
  sel.addRange(range)
}

/** Retângulo do cursor (funciona também em bloco vazio). */
export function caretRect(el) {
  const sel = window.getSelection()
  if (!sel?.rangeCount) return el.getBoundingClientRect()
  const r = sel.getRangeAt(0)
  const rect = r.getClientRects()[0] ?? (r.startContainer.nodeType === Node.ELEMENT_NODE
    ? r.startContainer.childNodes[r.startOffset]?.getBoundingClientRect?.() : null)
  return rect && (rect.height || rect.top) ? rect : el.getBoundingClientRect()
}
