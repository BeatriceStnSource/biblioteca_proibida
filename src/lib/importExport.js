/**
 * importExport.js — Import e export de conteúdo, tudo no navegador
 *
 * EXPORT
 *   exportPageAsMarkdown(page, blocks) → baixa .md
 *   exportPageAsHTML(page, blocks)     → baixa .html estilizado (imagens embutidas)
 *   exportDatabaseAsCSV(schema, items) → baixa .csv
 *
 * IMPORT
 *   importMarkdownAsPage(file)         → Promise<{ title, blocks }>
 *   importCSVAsDatabase(file, schema)  → Promise<{ items, schema, newProperties }>
 *
 * As funções puras (blocksToMarkdown, markdownToBlocks, parseCSV…) também
 * são usadas ao colar texto no editor e nos testes.
 */

import { PROPERTY_TYPES as P, BLOCK_TYPES as B } from './constants.js'
import { createBlock, blockToText } from './blocks.js'
import { createProperty, createSelectOption } from './database.js'
import { READONLY_TYPES, getPropValue, formatPropertyValue, isEmptyValue } from './propValue.js'
import { parseDate, parseLooseDate, toISODate } from './dates.js'
import { TEXT_COLORS, BG_COLORS } from './richText.js'
import { safeUrl, driveFileId } from './url.js'
import { readBlob } from './drive.js'

// ─── Utilitários ──────────────────────────────────────────────────

export function downloadBlob(content, filename, mime = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type: mime }))
  const a   = document.createElement('a')
  a.href     = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** "Ação & Emoção!" → "acao-emocao" */
export function safeFilename(title = 'pagina') {
  return String(title)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60) || 'pagina'
}

// ─── Blocks → Markdown ───────────────────────────────────────────

function segmentToMarkdown({ text, marks = [] }) {
  // Espaços ficam fora dos marcadores: "** texto **" não é negrito em Markdown
  const [, lead, core, trail] = text.match(/^(\s*)([\s\S]*?)(\s*)$/)
  if (!core) return text
  const has = m => marks.includes(m)
  let t = core
  if (has('code'))          t = `\`${t}\``
  if (has('bold'))          t = `**${t}**`
  if (has('italic'))        t = `*${t}*`
  if (has('strikethrough')) t = `~~${t}~~`
  const link = marks.find(m => m?.type === 'link')
  if (link) t = `[${t}](${link.value})`
  return lead + t + trail
}

const inlineMarkdown = block => (block.segments ?? []).map(segmentToMarkdown).join('')

function blockToMarkdown(block, number) {
  const text   = inlineMarkdown(block)
  const indent = '  '.repeat(block.props?.level ?? 0)
  const url    = block.props?.url ?? ''
  const kids   = block.children ?? []

  switch (block.type) {
    case B.H1:       return `# ${text}`
    case B.H2:       return `## ${text}`
    case B.H3:       return `### ${text}`
    case B.BULLET:   return `${indent}- ${text}`
    case B.NUMBERED: return `${indent}${number}. ${text}`
    case B.TODO:     return `${indent}- [${block.props?.checked ? 'x' : ' '}] ${text}`
    case B.QUOTE:    return text.split('\n').map(l => `> ${l}`).join('\n')
    case B.CALLOUT:  return `> ${block.props?.icon ?? '💡'} ${text}`.replace(/\n/g, '\n> ')
    case B.CODE:     return `\`\`\`${block.props?.language ?? ''}\n${blockToText(block)}\n\`\`\``
    case B.EQUATION: return `$$\n${blockToText(block)}\n$$`
    case B.DIVIDER:  return '---'
    case B.IMAGE:    return `![${block.props?.caption ?? ''}](${url})`
    case B.VIDEO: case B.AUDIO: case B.FILE: case B.BOOKMARK: case B.EMBED:
      return url ? `[${block.props?.title || block.props?.name || block.props?.caption || url}](${url})` : ''
    case B.TOGGLE:
      return `<details><summary>${text}</summary>\n\n${blocksToMarkdown(kids)}\n\n</details>`
    case B.COLUMN_LIST: case B.COLUMN:
      return blocksToMarkdown(kids)
    default:         return text
  }
}

const LIST_TYPES = new Set([B.BULLET, B.NUMBERED, B.TODO])

export function blocksToMarkdown(blocks = []) {
  let out = ''
  const counters = {}
  blocks.forEach((block, i) => {
    const level = block.props?.level ?? 0
    if (block.type === B.NUMBERED) counters[level] = (counters[level] ?? 0) + 1
    else if (!LIST_TYPES.has(block.type)) Object.keys(counters).forEach(k => delete counters[k])
    if (i > 0) {
      // Itens de lista ficam juntos; o resto precisa de linha em branco
      const tight = LIST_TYPES.has(block.type) && LIST_TYPES.has(blocks[i - 1].type)
      out += tight ? '\n' : '\n\n'
    }
    out += blockToMarkdown(block, counters[level])
  })
  return out
}

export function exportPageAsMarkdown(page, blocks) {
  const title = page.title || 'Sem título'
  downloadBlob(`# ${title}\n\n${blocksToMarkdown(blocks)}\n`, `${safeFilename(title)}.md`, 'text/markdown;charset=utf-8')
}

// ─── Blocks → HTML ───────────────────────────────────────────────

function escapeHTML(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function inlineHTML(block) {
  return (block.segments ?? []).map(({ text, marks = [] }) => {
    let t = escapeHTML(text).replace(/\n/g, '<br>')
    for (const m of marks) {
      if (m === 'bold')               t = `<strong>${t}</strong>`
      else if (m === 'italic')        t = `<em>${t}</em>`
      else if (m === 'underline')     t = `<u>${t}</u>`
      else if (m === 'strikethrough') t = `<s>${t}</s>`
      else if (m === 'code')          t = `<code>${t}</code>`
      else if (m.type === 'color')    t = `<span style="color:${escapeHTML(TEXT_COLORS[m.value] ?? m.value)}">${t}</span>`
      else if (m.type === 'bg')       t = `<span style="background:${escapeHTML(BG_COLORS[m.value] ?? m.value)}">${t}</span>`
      else if (m.type === 'link' && /^(https?|mailto):/.test(m.value)) t = `<a href="${escapeHTML(m.value)}">${t}</a>`
    }
    return t
  }).join('')
}

function blockToHTML(block, assets) {
  const text  = inlineHTML(block)
  const props = block.props ?? {}
  const url   = escapeHTML(assets[props.url] ?? safeUrl(props.url))
  const cap   = escapeHTML(props.caption)
  const kids  = () => blocksToHTML(block.children, assets)

  switch (block.type) {
    case B.H1: case B.H2: case B.H3: return `<${block.type}>${text}</${block.type}>`
    case B.QUOTE:    return `<blockquote>${text}</blockquote>`
    case B.CALLOUT:  return `<div class="callout"><span class="callout-icon">${escapeHTML(props.icon ?? '💡')}</span><span>${text}</span></div>`
    case B.CODE:     return `<pre><code>${escapeHTML(blockToText(block))}</code></pre>`
    case B.EQUATION: return `<pre><code>${escapeHTML(blockToText(block))}</code></pre>`
    case B.DIVIDER:  return '<hr>'
    case B.IMAGE:    return url ? `<figure><img src="${url}" alt="${cap}">${cap ? `<figcaption>${cap}</figcaption>` : ''}</figure>` : ''
    case B.VIDEO: case B.AUDIO: case B.FILE: case B.BOOKMARK: case B.EMBED:
      return url ? `<p><a href="${url}">${escapeHTML(props.title || props.name || props.caption || props.url)}</a></p>` : ''
    case B.TOGGLE:   return `<details class="toggle" open><summary>${text}</summary><div>${kids()}</div></details>`
    case B.COLUMN_LIST:
      return `<div class="columns">${(block.children ?? []).map(c => `<div>${blocksToHTML(c.children, assets)}</div>`).join('')}</div>`
    default:         return `<p>${text || '&nbsp;'}</p>`
  }
}

export function blocksToHTML(blocks = [], assets = {}) {
  const out = []
  const open = []   // listas abertas, da mais externa à mais interna

  const closeTo = (depth) => { while (open.length > depth) out.push(`</li></${open.pop()}>`) }

  for (const block of blocks) {
    if (!LIST_TYPES.has(block.type)) {
      closeTo(0)
      out.push(blockToHTML(block, assets))
      continue
    }
    const tag   = block.type === B.NUMBERED ? 'ol' : 'ul'
    const depth = Math.min((block.props?.level ?? 0) + 1, open.length + 1)
    const check = block.type === B.TODO ? `<input type="checkbox" ${block.props?.checked ? 'checked ' : ''}disabled> ` : ''
    const item  = `<li${check ? ' class="todo"' : ''}>${check}${inlineHTML(block)}`

    if (depth <= open.length && open[depth - 1] !== tag) closeTo(depth - 1)
    else closeTo(depth)
    if (open.length < depth) { out.push(`<${tag}>${item}`); open.push(tag) } else out.push(`</li>${item}`)
  }
  closeTo(0)
  return out.join('\n')
}

function collectDriveUrls(blocks = []) {
  return blocks.flatMap(b => [
    ...(b.type === B.IMAGE && driveFileId(b.props?.url) ? [b.props.url] : []),
    ...collectDriveUrls(b.children),
  ])
}

const toDataURL = blob => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload  = () => resolve(reader.result)
  reader.onerror = reject
  reader.readAsDataURL(blob)
})

export async function exportPageAsHTML(page, blocks) {
  const title = page.title || 'Sem título'
  // Imagens enviadas ao Drive são privadas: vão embutidas no arquivo
  const assets = {}
  await Promise.all(collectDriveUrls(blocks).map(async url => {
    try { assets[url] = await toDataURL(await readBlob(driveFileId(url))) } catch { assets[url] = '' }
  }))

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHTML(title)}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,700;1,400&family=Lora:ital@0;1&display=swap');
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Lora', Georgia, serif;
      background: #F5EDD6;
      color: #2C1810;
      max-width: 720px;
      margin: 0 auto;
      padding: 60px 40px;
      line-height: 1.75;
    }
    h1, h2, h3 { font-family: 'Playfair Display', Georgia, serif; margin: 1.5em 0 0.5em; color: #1C1610; }
    h1 { font-size: 2.2em; border-bottom: 2px solid #C9A84C; padding-bottom: 0.3em; }
    h2 { font-size: 1.5em; }
    h3 { font-size: 1.2em; }
    p  { margin: 0.75em 0; }
    ul, ol { margin: 0.75em 0; padding-left: 1.5em; }
    li { margin: 0.3em 0; }
    li.todo { list-style: none; margin-left: -1em; }
    blockquote {
      border-left: 4px solid #C9A84C;
      margin: 1em 0;
      padding: 0.5em 1em;
      background: rgba(201,168,76,0.08);
      font-style: italic;
      color: #6B4C3B;
    }
    .callout {
      display: flex; gap: 0.75em; align-items: flex-start;
      background: rgba(44,24,16,0.06);
      border-radius: 6px;
      padding: 0.75em 1em;
      margin: 1em 0;
      border: 1px solid rgba(92,61,30,0.3);
    }
    .callout-icon { font-size: 1.2em; }
    pre { background: #2A1F14; color: #F5EDD6; padding: 1em; border-radius: 6px; overflow-x: auto; margin: 1em 0; }
    code { font-family: 'Courier New', monospace; font-size: 0.9em; }
    p code { background: rgba(44,24,16,0.08); padding: 0.1em 0.3em; border-radius: 3px; }
    hr { border: none; border-top: 2px solid #5C3D1E; margin: 2em 0; }
    figure { margin: 1.5em 0; text-align: center; }
    figure img { max-width: 100%; border-radius: 6px; }
    figcaption { font-size: 0.85em; color: #6B4C3B; margin-top: 0.4em; font-style: italic; }
    .toggle { margin: 0.75em 0; }
    .toggle > div { padding-left: 1.5em; }
    .columns { display: flex; gap: 2em; margin: 1em 0; }
    .columns > div { flex: 1; min-width: 0; }
    a { color: #337EA9; }
    .footer { margin-top: 4em; padding-top: 1em; border-top: 1px solid #5C3D1E; font-size: 0.8em; color: #6B4C3B; }
  </style>
</head>
<body>
  <h1>${escapeHTML(title)}</h1>
  ${blocksToHTML(blocks, assets)}
  <div class="footer">Exportado de Projeto Biblioteca · ${new Date().toLocaleDateString('pt-BR')}</div>
</body>
</html>`

  downloadBlob(html, `${safeFilename(title)}.html`, 'text/html;charset=utf-8')
}

// ─── Markdown → Blocks ────────────────────────────────────────────

const INLINE = /(`+)([\s\S]+?)\1|\*\*([\s\S]+?)\*\*|__([\s\S]+?)__|~~([\s\S]+?)~~|\*([^*\s](?:[^*]*[^*\s])?)\*|(?<![\p{L}\p{N}])_([^_\s](?:[^_]*[^_\s])?)_(?![\p{L}\p{N}])|\[([^\]]+)\]\(([^)\s]+)\)/u

/** Texto com **negrito**, *itálico*, `código`, ~~tachado~~ e [links](url) → segments */
export function parseInline(text, marks = []) {
  const m = text.match(INLINE)
  if (!m) return text ? [{ text, marks }] : []
  const before = text.slice(0, m.index)
  const after  = text.slice(m.index + m[0].length)
  let middle
  if (m[2] != null)                        middle = [{ text: m[2], marks: [...marks, 'code'] }]
  else if (m[3] != null || m[4] != null)   middle = parseInline(m[3] ?? m[4], [...marks, 'bold'])
  else if (m[5] != null)                   middle = parseInline(m[5], [...marks, 'strikethrough'])
  else if (m[6] != null || m[7] != null)   middle = parseInline(m[6] ?? m[7], [...marks, 'italic'])
  else                                     middle = parseInline(m[8], [...marks, { type: 'link', value: safeUrl(m[9]) }])
  return [...(before ? [{ text: before, marks }] : []), ...middle, ...parseInline(after, marks)]
}

const level = spaces => Math.min(Math.floor(spaces.replace(/\t/g, '  ').length / 2), 6)

export function markdownToBlocks(md) {
  const lines  = String(md).replace(/\r\n?/g, '\n').split('\n')
  const blocks = []
  const add = (type, text = '', props = {}) => blocks.push(createBlock(type, parseInline(text), props))

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    let m

    if ((m = line.match(/^\s*```(\S*)/))) {
      const code = []
      while (++i < lines.length && !/^\s*```\s*$/.test(lines[i])) code.push(lines[i])
      blocks.push(createBlock(B.CODE, code.join('\n'), { language: m[1] || 'plain' }))
    }
    else if (/^\s*\$\$\s*$/.test(line)) {
      const latex = []
      while (++i < lines.length && !/^\s*\$\$\s*$/.test(lines[i])) latex.push(lines[i])
      blocks.push(createBlock(B.EQUATION, latex.join('\n')))
    }
    else if (!line.trim()) continue
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line))             add(B.DIVIDER)
    else if ((m = line.match(/^(#{1,6})\s+(.*?)\s*#*$/)))         add([B.H1, B.H2, B.H3][Math.min(m[1].length, 3) - 1], m[2])
    else if ((m = line.match(/^>\s?(.*)$/)))                      add(B.QUOTE, m[1])
    else if ((m = line.match(/^(\s*)[-*+] \[([ xX])\]\s+(.*)$/))) add(B.TODO, m[3], { checked: m[2] !== ' ', level: level(m[1]) })
    else if ((m = line.match(/^(\s*)[-*+•]\s+(.*)$/)))            add(B.BULLET, m[2], { level: level(m[1]) })
    else if ((m = line.match(/^(\s*)\d+[.)]\s+(.*)$/)))           add(B.NUMBERED, m[2], { level: level(m[1]) })
    else if ((m = line.match(/^\s*!\[([^\]]*)\]\(([^)\s]+)[^)]*\)\s*$/)))
      blocks.push(createBlock(B.IMAGE, '', { url: m[2], caption: m[1] }))
    else add(B.TEXT, line.trim())
  }
  return blocks
}

export async function importMarkdownAsPage(file) {
  const blocks = markdownToBlocks(await file.text())
    // Linha que versões antigas do export colocavam no topo
    .filter(b => !(b.type === B.QUOTE && blockToText(b).startsWith('Exportado de Projeto Biblioteca')))

  let title = file.name.replace(/\.(md|markdown|txt)$/i, '') || 'Página importada'
  // O primeiro título vira o título da página, em vez de aparecer duas vezes
  if (blocks[0]?.type === B.H1) title = blockToText(blocks.shift())
  return { title, blocks: blocks.length ? blocks : [createBlock()] }
}

// ─── CSV ──────────────────────────────────────────────────────────

const csvEscape = value => (/[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value)

function toCSVValue(item, prop) {
  const value = getPropValue(item, prop)
  if (prop.type === P.CHECKBOX) return value ? 'Sim' : 'Não'
  if (isEmptyValue(value)) return ''
  switch (prop.type) {
    case P.NUMBER: return String(value)
    case P.DATE:   return String(value)
    case P.CREATED_TIME:
    case P.EDITED_TIME: return toISODate(parseDate(value))
    case P.MULTISELECT: return formatPropertyValue(value, prop).replace(/, /g, '; ')
    default:       return formatPropertyValue(value, prop)
  }
}

export function databaseToCSV(schema, items) {
  const props = schema.properties
  return [
    props.map(p => csvEscape(p.name)).join(','),
    ...items.map(item => props.map(p => csvEscape(toCSVValue(item, p))).join(',')),
  ].join('\r\n')
}

export function exportDatabaseAsCSV(schema, items) {
  // BOM para o Excel reconhecer UTF-8
  downloadBlob(`\uFEFF${databaseToCSV(schema, items)}`, `${safeFilename(schema.title)}.csv`, 'text/csv;charset=utf-8')
}

/** Lê CSV com vírgula, ponto e vírgula ou tab, aspas e quebras dentro de células. */
export function parseCSV(text) {
  const src = text.replace(/^\uFEFF/, '')
  const firstLine = src.slice(0, src.search(/[\r\n]|$/))
  const delim = [',', ';', '\t']
    .map(d => [d, firstLine.split(d).length])
    .sort((a, b) => b[1] - a[1])[0][0]

  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  const endCell = () => { row.push(cell); cell = '' }
  const endRow  = () => { endCell(); if (row.some(c => c.trim())) rows.push(row); row = [] }

  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quoted) {
      if (ch !== '"') cell += ch
      else if (src[i + 1] === '"') { cell += '"'; i++ }
      else quoted = false
    }
    else if (ch === '"' && cell === '') quoted = true
    else if (ch === delim) endCell()
    else if (ch === '\n') endRow()
    else if (ch === '\r') { if (src[i + 1] !== '\n') endRow() }
    else cell += ch
  }
  if (cell || row.length) endRow()
  return rows
}

/** "R$ 1.234,56", "1,234.56", "12%" → número */
export function parseLooseNumber(raw) {
  let s = String(raw).replace(/[^\d.,-]/g, '')
  if (!/\d/.test(s)) return null
  const comma = s.lastIndexOf(',')
  const dot   = s.lastIndexOf('.')
  if (comma > -1 && dot > -1) s = comma > dot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  else if (comma > -1) s = s.replace(/,/g, (_, i) => (i === comma ? '.' : ''))
  else if ((s.match(/\./g) ?? []).length > 1) s = s.replace(/\./g, '')
  const n = Number(s)
  return isNaN(n) ? null : n
}

const norm = s => String(s ?? '').trim().toLowerCase()

/**
 * Converte linhas de CSV em itens da estante.
 * Colunas sem propriedade correspondente viram propriedades de texto e
 * opções de seleção que não existem são criadas, para nada se perder.
 */
export function csvToItems(rows, schema) {
  const [header = [], ...body] = rows
  const properties    = schema.properties.map(p => (p.options ? { ...p, options: [...p.options] } : p))
  const newProperties = []

  const columns = header.map(name => properties.find(p => norm(p.name) === norm(name)) ?? null)
  const titleProp = properties.find(p => p.type === P.TITLE)
  if (titleProp && !columns.includes(titleProp) && columns[0] === null) columns[0] = titleProp

  header.forEach((name, i) => {
    if (columns[i] || !name.trim()) return
    const prop = { ...createProperty(name.trim(), P.TEXT), order: properties.length }
    properties.push(prop)
    newProperties.push(prop.name)
    columns[i] = prop
  })

  function optionId(prop, name) {
    let opt = prop.options.find(o => norm(o.name) === norm(name))
    if (!opt) {
      opt = createSelectOption(name.trim())
      prop.options.push(opt)
    }
    return opt.id
  }

  function convert(prop, raw) {
    const text = raw.trim()
    if (prop.type === P.CHECKBOX) return ['sim', 'yes', 'true', '1', 'x', '✓', 'verdadeiro'].includes(norm(text))
    if (!text) return null
    switch (prop.type) {
      case P.NUMBER:      return parseLooseNumber(text)
      case P.DATE:        return parseLooseDate(text)
      case P.SELECT:
      case P.STATUS:      return optionId(prop, text)
      case P.MULTISELECT: return [...new Set(text.split(/[;,]/).map(s => s.trim()).filter(Boolean).map(s => optionId(prop, s)))]
      default:            return text
    }
  }

  const skip = new Set([...READONLY_TYPES, P.RELATION, P.FILE, P.IMAGE, P.PERSON])
  const items = body.map(cells => {
    const props = {}
    columns.forEach((prop, i) => {
      if (!prop || skip.has(prop.type)) return
      props[prop.id] = { type: prop.type, value: convert(prop, cells[i] ?? '') }
    })
    return props
  })

  return { items, schema: { ...schema, properties }, newProperties }
}

export async function importCSVAsDatabase(file, schema) {
  let text = await file.text()
  // Excel em português costuma salvar em Windows-1252
  if (text.includes('\uFFFD')) text = new TextDecoder('windows-1252').decode(await file.arrayBuffer())
  return csvToItems(parseCSV(text), schema)
}
