/**
 * blocks.js — Fábrica e utilitários de blocos
 *
 * Todos os blocos usam o schema com `segments` ([{ text, marks }]).
 * Blocos legados com `content: string` são convertidos por normalizeBlocks
 * ao carregar. As funções de árvore percorrem também os filhos (toggle,
 * colunas), então valem para blocos em qualquer nível.
 */

import { BLOCK_TYPES as B } from './constants.js'

// ─── Fábrica ──────────────────────────────────────────────────────

export function createBlock(type = B.TEXT, content = '', props = {}, children = []) {
  return {
    id: crypto.randomUUID(),
    type,
    segments: Array.isArray(content) ? content : content ? [{ text: content, marks: [] }] : [],
    props,
    children,
  }
}

export function createColumns(count) {
  return createBlock(B.COLUMN_LIST, '', {}, Array.from({ length: count }, () =>
    createBlock(B.COLUMN, '', {}, [createBlock()])))
}

/** Cópia profunda com IDs novos (duplicar bloco, aplicar modelo). */
export function cloneBlocks(blocks = []) {
  return blocks.map(b => ({
    ...structuredClone(b),
    id: crypto.randomUUID(),
    children: cloneBlocks(b.children),
  }))
}

// ─── Normalização retrocompatível ─────────────────────────────────

export function normalizeBlocks(blocks) {
  return (Array.isArray(blocks) ? blocks : []).filter(Boolean).map(({ content, ...b }) => ({
    ...b,
    id:       b.id ?? crypto.randomUUID(),
    type:     b.type ?? B.TEXT,
    segments: b.segments
      ? b.segments.map(s => ({ text: s.text ?? '', marks: s.marks ?? [] }))
      : content ? [{ text: content, marks: [] }] : [],
    props:    b.props ?? {},
    children: normalizeBlocks(b.children),
  }))
}

// ─── Tipos ────────────────────────────────────────────────────────

/** Blocos editados com RichTextEditor (código usa textarea). */
const RICH_TYPES = new Set([
  B.TEXT, B.H1, B.H2, B.H3, B.BULLET, B.NUMBERED, B.TODO, B.QUOTE, B.CALLOUT, B.TOGGLE,
])
export const isRichBlock = type => RICH_TYPES.has(type)
export const isListBlock = type => type === B.BULLET || type === B.NUMBERED || type === B.TODO

// ─── Texto ────────────────────────────────────────────────────────

export const segmentsText = (segments = []) => segments.map(s => s.text).join('')
export const blockToText  = block => segmentsText(block.segments)

/** Texto de toda a página, para busca. */
export function blocksToText(blocks = []) {
  return blocks.map(b => [blockToText(b), b.props?.caption, blocksToText(b.children)].filter(Boolean).join('\n')).join('\n')
}

// ─── Árvore ───────────────────────────────────────────────────────

export function findBlock(blocks, id) {
  for (const b of blocks) {
    if (b.id === id) return b
    const inner = b.children?.length ? findBlock(b.children, id) : null
    if (inner) return inner
  }
  return null
}

/** Troca um bloco pelo que fn devolver: um bloco, vários ou [] para remover. */
export function replaceBlock(blocks, id, fn) {
  let changed = false
  const out = []
  for (const b of blocks) {
    if (b.id === id) {
      changed = true
      out.push(...[fn(b)].flat())
    } else if (b.children?.length) {
      const children = replaceBlock(b.children, id, fn)
      if (children !== b.children) { changed = true; out.push({ ...b, children }) } else out.push(b)
    } else {
      out.push(b)
    }
  }
  return changed ? out : blocks
}

export const updateBlock = (blocks, id, patch) => replaceBlock(blocks, id, b => ({ ...b, ...patch }))

// ─── Segmentos ────────────────────────────────────────────────────

const sameMarks = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/** Junta segmentos vizinhos com a mesma formatação e remove vazios. */
export function compactSegments(segments) {
  const out = []
  for (const s of segments) {
    if (!s.text) continue
    const last = out[out.length - 1]
    if (last && sameMarks(last.marks, s.marks)) out[out.length - 1] = { ...last, text: last.text + s.text }
    else out.push(s)
  }
  return out
}

/** Divide em [antes, depois] na posição (em caracteres). */
export function splitSegments(segments, offset) {
  const left = []
  const right = []
  let pos = 0
  for (const s of segments) {
    const cut = Math.max(0, Math.min(s.text.length, offset - pos))
    if (cut > 0) left.push({ ...s, text: s.text.slice(0, cut) })
    if (cut < s.text.length) right.push({ ...s, text: s.text.slice(cut) })
    pos += s.text.length
  }
  return [left, right]
}

export function removeRange(segments, start, end) {
  const [left] = splitSegments(segments, start)
  const [, right] = splitSegments(segments, end)
  return compactSegments([...left, ...right])
}

export function insertSegments(segments, offset, inserted) {
  const [left, right] = splitSegments(segments, offset)
  return compactSegments([...left, ...inserted, ...right])
}

const markType = m => (typeof m === 'string' ? m : m.type)

/** Marks presentes em TODO o intervalo: { bold: true, link: 'https://…' } */
export function marksInRange(segments, start, end) {
  const inside = splitSegments(splitSegments(segments, end)[0], start)[1]
  if (inside.length === 0) return {}
  const common = inside[0].marks.filter(m => inside.every(s => s.marks.some(x => sameMarks(x, m))))
  return Object.fromEntries(common.map(m => [markType(m), typeof m === 'string' ? true : m.value]))
}

/** Aplica (value) ou remove (value = null/false) uma mark no intervalo. */
export function setMark(segments, start, end, type, value) {
  const [before, rest] = splitSegments(segments, start)
  const [inside, after] = splitSegments(rest, end - start)
  const updated = inside.map(s => {
    const marks = s.marks.filter(m => markType(m) !== type)
    if (value) marks.push(value === true ? type : { type, value })
    return { ...s, marks }
  })
  return compactSegments([...before, ...updated, ...after])
}
