/**
 * Testes das regras puras (sem navegador). Rodar com: npm test
 */
process.env.TZ = 'America/Sao_Paulo'

import test from 'node:test'
import assert from 'node:assert/strict'

import { parseDate, toISODate, parseLooseDate, diffDays } from '../src/lib/dates.js'
import { calculate, evaluateFormula, evaluateRollup, evaluateConditionalColor } from '../src/lib/formula.js'
import { applyFilters, applySorts, applyGrouping, groupDefaults, calcFooter, computeDerivedValues, takeUniqueId } from '../src/lib/database.js'
import { formatPropertyValue } from '../src/lib/propValue.js'
import { safeUrl, driveFileId } from '../src/lib/url.js'
import { segmentsToHtml } from '../src/lib/richText.js'
import {
  normalizeBlocks, splitSegments, setMark, marksInRange, removeRange, replaceBlock, findBlock, cloneBlocks,
  createColumns, blockToText, blocksToText,
} from '../src/lib/blocks.js'
import {
  parseCSV, csvToItems, databaseToCSV, markdownToBlocks, blocksToMarkdown, blocksToHTML, parseInline,
  parseLooseNumber, safeFilename,
} from '../src/lib/importExport.js'

const schema = {
  id: 'db', title: 'Livros', _nextUniqueId: 7,
  properties: [
    { id: 't', name: 'Nome', type: 'title' },
    { id: 'n', name: 'Páginas', type: 'number' },
    { id: 's', name: 'Gênero', type: 'select', options: [{ id: 'z9', name: 'Terror', color: 'roxo' }, { id: 'a1', name: 'Drama', color: 'azul' }] },
    { id: 'd', name: 'Lido em', type: 'date' },
    { id: 'c', name: 'Lido?', type: 'checkbox' },
    { id: 'm', name: 'Tags', type: 'multiselect', options: [{ id: 'm1', name: 'clássico' }] },
    { id: 'cr', name: 'Criado', type: 'created_time' },
    { id: 'f', name: 'Metade', type: 'formula', formula: 'prop("Páginas") / 2' },
    { id: 'u', name: 'ID', type: 'unique_id', prefix: 'LIV' },
  ],
}
const item = (id, vals, createdAt = '2026-11-01T12:00:00Z') => ({
  id, createdAt,
  properties: Object.fromEntries(Object.entries(vals).map(([k, value]) => [k, { value }])),
})
const items = [
  item('1', { t: 'Drácula', n: 418, s: 'z9', d: '2026-12-01', c: true }),
  item('2', { t: 'dom casmurro', n: 256, s: 'a1', d: '2026-12-15' }, '2026-11-02T12:00:00Z'),
  item('3', { t: 'Átomo', n: null }, '2026-11-03T12:00:00Z'),
]
const ids = list => list.map(i => i.id).join('')
const P = id => schema.properties.find(p => p.id === id)

test('datas não perdem um dia no fuso do Brasil', () => {
  assert.equal(toISODate(parseDate('2026-12-27')), '2026-12-27')
  assert.match(formatPropertyValue('2026-12-27', { type: 'date' }), /^27/)
  assert.equal(parseLooseDate('27/12/2026'), '2026-12-27')
  assert.equal(parseLooseDate('2026-12-27'), '2026-12-27')
  assert.equal(parseLooseDate('31/02/2026'), null)
  assert.equal(diffDays(parseDate('2026-03-01'), parseDate('2026-02-28')), 1)
})

test('fórmulas: aritmética, texto, condicional e datas', () => {
  const f = s => calculate(s, items[0], schema)
  assert.equal(f('1 + 2 * 3 - 4 / 2'), 5)
  assert.equal(f('(1 + 2) * 3 % 5'), 4)
  assert.equal(f('prop("Páginas") * 2'), 836)
  assert.equal(f('if(prop("Lido?"), "✓ Concluído", "Em andamento")'), '✓ Concluído')
  assert.equal(f('prop("Lido?") ? "sim" : "não"'), 'sim')
  assert.equal(f('prop("Gênero") == "Terror" && !false'), true)
  assert.equal(f('"Livro " + prop("Nome")'), 'Livro Drácula')
  assert.equal(f('dateBetween("2026-12-10", prop("Lido em"), "days") + " dias"'), '9 dias')
  assert.equal(f('formatDate(dateAdd(prop("Lido em"), 1, "months"))'), '01/01/2027')
  assert.equal(f('prop("Lido em") < "2026-12-02"'), true)
  assert.equal(f('round(10 / 3, 2)'), 3.33)
  assert.equal(f('prop("Metade") + 1'), 210)
  assert.equal(f('length(prop("Nome")) == prop("Nome").length'), true)
  assert.equal(f('1 / 0'), null)
})

test('fórmulas não executam código e explicam o erro', () => {
  for (const evil of ['window.alert(1)', 'constructor("x")()', 'fetch("https://x")', '(() => 1)()', '__proto__()'])
    assert.equal(evaluateFormula(evil, items[0], schema), null)
  assert.throws(() => calculate('Páginas * 2', items[0], schema), /use prop\("Páginas"\)/)
  assert.throws(() => calculate('prop("Nada")', items[0], schema), /não encontrada/)
  const loop = { properties: [{ id: 'x', name: 'X', type: 'formula', formula: 'prop("X")' }] }
  assert.throws(() => calculate('prop("X")', items[0], loop), /circular/)
})

test('rollup encontra itens relacionados gravados como { id, title }', () => {
  const owner = item('a', { r: [{ id: '1', title: 'Drácula' }, { id: '2', title: 'Dom' }] })
  const roll = (fn, target = 'n') => evaluateRollup({ relationPropId: 'r', targetPropertyId: target, function: fn }, owner, items, schema)
  assert.equal(roll('count'), 2)
  assert.equal(roll('sum'), 674)
  assert.equal(roll('average'), 337)
  assert.equal(roll('list', 's'), 'Terror, Drama')
  assert.equal(roll('checked', 'c'), '50%')
  assert.equal(toISODate(roll('max', 'd')), '2026-12-15')
  assert.equal(roll('sum', 'f'), 337)
})

test('filtros', () => {
  const run = (...filters) => ids(applyFilters(items, filters, schema.properties))
  assert.equal(run({ propertyId: 't', operator: 'contains', value: 'd' }), '12')
  assert.equal(run({ propertyId: 't', operator: 'is', value: '' }), '123')        // incompleto não esconde nada
  assert.equal(run({ propertyId: 'n', operator: 'gt', value: '300' }), '1')
  assert.equal(run({ propertyId: 's', operator: 'is', value: 'a1' }), '2')
  assert.equal(run({ propertyId: 'c', operator: 'is_not_checked' }), '23')
  assert.equal(run({ propertyId: 'd', operator: 'is', value: '2026-12-01' }), '1')
  assert.equal(run({ propertyId: 'd', operator: 'is_empty' }), '3')
  assert.equal(run({ propertyId: 'cr', operator: 'after', value: '2026-11-01' }), '23')
  assert.equal(run({ propertyId: 'n', operator: 'gt', value: 300 }, { propertyId: 's', operator: 'is', value: 'a1', conjunction: 'or' }), '12')
})

test('ordenação: acentos, ordem das opções e vazios no fim', () => {
  const run = (propertyId, direction) => ids(applySorts(items, [{ propertyId, direction }], schema.properties))
  assert.equal(run('t', 'asc'), '321')
  assert.equal(run('n', 'asc'), '213')
  assert.equal(run('n', 'desc'), '123')
  assert.equal(run('s', 'asc'), '123')   // Terror antes de Drama, como nas opções
  assert.equal(run('cr', 'desc'), '321')
})

test('agrupamento mantém a ordem das opções e preenche itens novos', () => {
  assert.deepEqual(applyGrouping(items, 's', schema.properties).map(g => [g.label, ids(g.items)]), [['Terror', '1'], ['Drama', '2'], ['Sem Gênero', '3']])
  assert.deepEqual(groupDefaults(P('c'), 'checked'), { c: { type: 'checkbox', value: true } })
  assert.deepEqual(groupDefaults(P('m'), 'm1'), { m: { type: 'multiselect', value: ['m1'] } })
  assert.deepEqual(groupDefaults(P('d'), '2026-12'), { d: { type: 'date', value: '2026-12-01' } })
  assert.deepEqual(groupDefaults(P('s'), '__empty__'), {})
})

test('rodapé, ID único e cores condicionais', () => {
  assert.equal(calcFooter(items, P('n'), 'sum'), '674')
  assert.equal(calcFooter(items, P('n'), 'count_empty'), '1')
  assert.equal(calcFooter(items, P('c'), 'percent_checked'), '33%')
  assert.deepEqual(takeUniqueId(schema), { propId: 'u', cell: { type: 'unique_id', value: 'LIV-007' }, nextUniqueId: 8 })
  assert.equal(computeDerivedValues(items[0], schema)._computed.f, 209)
  const rule = { propertyId: 'n', operator: 'gte', value: 418, colorId: 'verde' }
  assert.equal(evaluateConditionalColor(items[0], [rule], schema)?.id, 'verde')
  assert.equal(evaluateConditionalColor(items[1], [rule], schema), null)
})

test('CSV: ; do Excel, aspas, quebra de linha, CRLF, datas BR e opções novas', () => {
  const rows = parseCSV('\uFEFFNome;Páginas;Gênero;Lido em;Lido?;Editora\r\n"Drácula; o conde";1.234,5;Horror;27/12/2026;Sim;"Dark\nSide"\r\n;;;;;\r\n')
  assert.equal(rows.length, 2)
  const out = csvToItems(rows, schema)
  const [row] = out.items
  assert.equal(row.t.value, 'Drácula; o conde')
  assert.equal(row.n.value, 1234.5)
  assert.equal(row.d.value, '2026-12-27')
  assert.equal(row.c.value, true)
  assert.deepEqual(out.newProperties, ['Editora'])
  const genero = out.schema.properties.find(p => p.id === 's')
  assert.equal(genero.options.find(o => o.id === row.s.value).name, 'Horror')
  assert.equal(P('s').options.length, 2)   // schema original intacto
  assert.equal(parseLooseNumber('R$ 1.234.567,89'), 1234567.89)
  assert.equal(parseLooseNumber('1,234.50'), 1234.5)
})

test('CSV exportado volta igual', () => {
  const again = csvToItems(parseCSV(databaseToCSV(schema, items)), schema).items
  assert.equal(again[0].t.value, 'Drácula')
  assert.equal(again[0].d.value, '2026-12-01')
  assert.equal(again[0].s.value, 'z9')
  assert.equal(again[1].n.value, 256)
})

test('Markdown ida e volta', () => {
  const md = '## Título\n\ntexto **forte** e *leve* com `x*y` e [link](https://a.com/b_c_d)\n\n- um\n  - dois\n- [x] feito\n1. a\n2. b\n\n> cita\n\n```js\nlet a = 1\n\n# não é título\n```\n\n---\n\n![cap](https://a.com/i.png)'
  const blocks = markdownToBlocks(md)
  assert.deepEqual(blocks.map(b => b.type), ['h2', 'text', 'bullet', 'bullet', 'todo', 'numbered', 'numbered', 'quote', 'code', 'divider', 'image'])
  assert.equal(blocks[3].props.level, 1)
  assert.equal(blocksToMarkdown(blocks), md)
  assert.deepEqual(parseInline('snake_case_name 2 * 3 * 4'), [{ text: 'snake_case_name 2 * 3 * 4', marks: [] }])
  assert.equal(safeFilename('Ação & Emoção!'), 'acao-emocao')
})

test('HTML exportado escapa conteúdo e aninha listas', () => {
  const html = blocksToHTML(markdownToBlocks('- a\n  - b\n- c\n\n<img src=x onerror=alert(1)>'))
  assert.equal(html.replace(/\n/g, ''), '<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul><p>&lt;img src=x onerror=alert(1)&gt;</p>')
})

test('URLs perigosas são bloqueadas', () => {
  assert.equal(safeUrl('javascript:alert(1)'), '')
  assert.equal(safeUrl(' data:text/html,x'), '')
  assert.equal(safeUrl('exemplo.com/a'), 'https://exemplo.com/a')
  assert.equal(safeUrl('localhost:3000/x'), 'https://localhost:3000/x')
  assert.equal(driveFileId('https://drive.google.com/file/d/abc-1/view'), 'abc-1')
  assert.equal(driveFileId('drive:xyz'), 'xyz')
  assert.ok(!segmentsToHtml([{ text: 'x', marks: [{ type: 'link', value: 'javascript:alert(1)' }] }]).includes('javascript'))
})

test('segmentos e árvore de blocos', () => {
  const segs = [{ text: 'Era ', marks: [] }, { text: 'uma vez', marks: ['bold'] }]
  const [a, b] = splitSegments(segs, 7)
  assert.equal(a.map(s => s.text).join('|'), 'Era |uma')
  assert.equal(b[0].text, ' vez')
  const italic = setMark(segs, 0, 7, 'italic', true)
  assert.deepEqual(marksInRange(italic, 4, 7), { bold: true, italic: true })
  assert.deepEqual(marksInRange(setMark(italic, 0, 11, 'italic', false), 0, 3), {})
  assert.equal(removeRange(segs, 3, 7).map(s => s.text).join(''), 'Era vez')

  const legacy = normalizeBlocks([{ type: 'h1', content: 'Oi' }, null])
  assert.equal(blockToText(legacy[0]), 'Oi')
  assert.ok(legacy[0].id)

  const cols = createColumns(2)
  const inner = cols.children[1].children[0]
  const next = replaceBlock([cols], inner.id, x => [{ ...x, segments: [{ text: 'dentro', marks: [] }] }])
  assert.equal(blockToText(findBlock(next, inner.id)), 'dentro')
  assert.match(blocksToText(next), /dentro/)
  assert.notEqual(cloneBlocks([cols])[0].children[0].id, cols.children[0].id)
})
