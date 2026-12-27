/**
 * formula.js — Motor de fórmulas, rollups e coloração condicional
 *
 * As fórmulas são interpretadas por um analisador próprio, sem eval nem
 * new Function: uma estante compartilhada ou importada nunca executa código
 * no navegador de quem a abre.
 *
 * Sintaxe:
 *   prop("Nome"), números, "textos", true, false, null
 *   + - * / %   == != < > <= >=   && || !   cond ? a : b   ( )
 *   funções de FORMULA_FUNCTIONS (constants.js)
 *
 * Exemplos:
 *   prop("Capítulos lidos") / prop("Total") * 100
 *   if(prop("Lido?"), "✓ Concluído", "Em andamento")
 *   dateBetween(now(), prop("Comprado em"), "days") + " dias"
 */

import { PROPERTY_TYPES as P, CONDITIONAL_ROW_COLORS } from './constants.js'
import { parseDate, formatDateBR, startOfDay, diffDays } from './dates.js'
import { getPropValue, formatPropertyValue, isEmptyValue } from './propValue.js'
import { testFilter } from './filters.js'

const MAX_DEPTH = 8   // fórmula que usa fórmula que usa fórmula…

// ─── Análise léxica ───────────────────────────────────────────────

const OPERATORS = ['===', '!==', '==', '!=', '<=', '>=', '&&', '||', '+', '-', '*', '/', '%', '<', '>', '!', '?', ':', '(', ')', ',', '.']
const ESCAPES   = { n: '\n', t: '\t' }

function tokenize(src) {
  const tokens = []
  let i = 0
  while (i < src.length) {
    const ch = src[i]
    if (/\s/.test(ch)) { i++; continue }

    if (ch === '"' || ch === "'") {
      let text = ''
      let j = i + 1
      while (j < src.length && src[j] !== ch) {
        if (src[j] === '\\') { j++; text += ESCAPES[src[j]] ?? src[j] ?? '' } else text += src[j]
        j++
      }
      if (j >= src.length) throw new Error('Texto sem aspas de fechamento')
      tokens.push({ t: 'str', v: text })
      i = j + 1
      continue
    }

    const num = src.slice(i).match(/^\d+(\.\d+)?/)
    if (num) { tokens.push({ t: 'num', v: Number(num[0]) }); i += num[0].length; continue }

    const id = src.slice(i).match(/^[\p{L}_][\p{L}\p{N}_]*/u)
    if (id) { tokens.push({ t: 'id', v: id[0] }); i += id[0].length; continue }

    const op = OPERATORS.find(o => src.startsWith(o, i))
    if (!op) throw new Error(`Caractere inesperado: ${ch}`)
    tokens.push({ t: 'op', v: op })
    i += op.length
  }
  return tokens
}

// ─── Análise sintática (texto → árvore) ───────────────────────────

const PRECEDENCE = [
  ['||'], ['&&'], ['==', '!=', '===', '!=='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%'],
]

function parse(src) {
  const tokens = tokenize(src)
  let pos = 0
  const isOp   = v => tokens[pos]?.t === 'op' && tokens[pos].v === v
  const accept = v => isOp(v) && ++pos
  const expect = v => { if (!accept(v)) throw new Error(`Faltou "${v}"`) }

  function ternary() {
    const cond = binary(0)
    if (!accept('?')) return cond
    const yes = ternary()
    expect(':')
    return { k: 'if', args: [cond, yes, ternary()] }
  }

  function binary(level) {
    if (level === PRECEDENCE.length) return unary()
    let left = binary(level + 1)
    while (tokens[pos]?.t === 'op' && PRECEDENCE[level].includes(tokens[pos].v)) {
      const op = tokens[pos++].v
      left = { k: 'bin', op, left, right: binary(level + 1) }
    }
    return left
  }

  function unary() {
    if (accept('!')) return { k: 'not', arg: unary() }
    if (accept('-')) return { k: 'neg', arg: unary() }
    if (accept('+')) return unary()
    let node = primary()
    while (accept('.')) {
      if (tokens[pos]?.v !== 'length') throw new Error('Só ".length" é aceito depois de ponto')
      pos++
      node = { k: 'call', name: 'length', args: [node] }
    }
    return node
  }

  function primary() {
    const tok = tokens[pos++]
    if (!tok) throw new Error('Fórmula incompleta')
    if (tok.t === 'num' || tok.t === 'str') return { k: 'lit', v: tok.v }
    if (tok.t === 'op' && tok.v === '(') {
      const node = ternary()
      expect(')')
      return node
    }
    if (tok.t === 'id') {
      if (tok.v === 'true')  return { k: 'lit', v: true }
      if (tok.v === 'false') return { k: 'lit', v: false }
      if (tok.v === 'null')  return { k: 'lit', v: null }
      if (!accept('(')) throw new Error(`"${tok.v}" não existe. Para propriedades, use prop("${tok.v}")`)
      const args = []
      if (!accept(')')) {
        do args.push(ternary()); while (accept(','))
        expect(')')
      }
      if (tok.v === 'if') return { k: 'if', args }
      return { k: 'call', name: tok.v, args }
    }
    throw new Error(`Símbolo inesperado: ${tok.v}`)
  }

  const tree = ternary()
  if (pos < tokens.length) throw new Error(`Símbolo inesperado: ${tokens[pos].v}`)
  return tree
}

const parsed = new Map()
function parseCached(src) {
  if (!parsed.has(src)) {
    if (parsed.size > 200) parsed.clear()
    parsed.set(src, parse(src))
  }
  return parsed.get(src)
}

// ─── Conversões ───────────────────────────────────────────────────

function toNumber(v) {
  if (v == null || v === '') return 0
  if (typeof v === 'boolean') return v ? 1 : 0
  const n = Number(v)
  return isNaN(n) ? 0 : n
}

function toStr(v) {
  if (v == null) return ''
  if (v instanceof Date) return formatDateBR(v)
  if (Array.isArray(v)) return v.map(toStr).join(', ')
  return String(v)
}

const toDate = v => (typeof v === 'number' ? new Date(v) : parseDate(v))

// ─── Funções disponíveis ──────────────────────────────────────────

const UNIT_MS = { milliseconds: 1, seconds: 1000, minutes: 60000, hours: 3600000 }

function monthsBetween(a, b) {
  const months = (a.getFullYear() - b.getFullYear()) * 12 + a.getMonth() - b.getMonth()
  if (months > 0 && a.getDate() < b.getDate()) return months - 1
  if (months < 0 && a.getDate() > b.getDate()) return months + 1
  return months
}

function dateBetween(a, b, unit = 'days') {
  const da = toDate(a)
  const db = toDate(b)
  if (!da || !db) return null
  if (UNIT_MS[unit]) return Math.floor((da - db) / UNIT_MS[unit])
  switch (unit) {
    case 'weeks':  return Math.trunc(diffDays(da, db) / 7)
    case 'months': return monthsBetween(da, db)
    case 'years':  return Math.trunc(monthsBetween(da, db) / 12)
    default:       return diffDays(da, db)
  }
}

function dateAdd(date, amount, unit = 'days') {
  const d = toDate(date)
  if (!d) return null
  const n = toNumber(amount)
  const r = new Date(d)
  if (UNIT_MS[unit])          r.setTime(r.getTime() + n * UNIT_MS[unit])
  else if (unit === 'weeks')  r.setDate(r.getDate() + n * 7)
  else if (unit === 'months') r.setMonth(r.getMonth() + n)
  else if (unit === 'years')  r.setFullYear(r.getFullYear() + n)
  else                        r.setDate(r.getDate() + n)
  return r
}

function formatDate(date, fmt = 'DD/MM/YYYY') {
  const d = toDate(date)
  if (!d) return ''
  const p = n => String(n).padStart(2, '0')
  const parts = { YYYY: d.getFullYear(), MM: p(d.getMonth() + 1), DD: p(d.getDate()), HH: p(d.getHours()), mm: p(d.getMinutes()) }
  return String(fmt).replace(/YYYY|MM|DD|HH|mm/g, m => parts[m])
}

const nums = args => args.flat().filter(v => !isEmptyValue(v)).map(toNumber)

const FUNCTIONS = {
  now: () => new Date(),
  today: () => startOfDay(new Date()),
  dateBetween, dateAdd, formatDate,
  dateSubtract: (d, n, u) => dateAdd(d, -toNumber(n), u),
  day:    d => toDate(d)?.getDate() ?? null,
  month:  d => { const x = toDate(d); return x ? x.getMonth() + 1 : null },
  year:   d => toDate(d)?.getFullYear() ?? null,
  hour:   d => toDate(d)?.getHours() ?? null,
  minute: d => toDate(d)?.getMinutes() ?? null,

  abs:   n => Math.abs(toNumber(n)),
  ceil:  n => Math.ceil(toNumber(n)),
  floor: n => Math.floor(toNumber(n)),
  round: (n, d = 0) => { const f = 10 ** toNumber(d); return Math.round((toNumber(n) + Number.EPSILON) * f) / f },
  sqrt:  n => Math.sqrt(toNumber(n)),
  pow:   (a, b) => toNumber(a) ** toNumber(b),
  log:   n => Math.log(toNumber(n)),
  mod:   (a, b) => toNumber(a) % toNumber(b),
  min:   (...a) => { const n = nums(a); return n.length ? Math.min(...n) : null },
  max:   (...a) => { const n = nums(a); return n.length ? Math.max(...n) : null },
  sum:      (...a) => nums(a).reduce((s, n) => s + n, 0),
  average:  (...a) => { const n = nums(a); return n.length ? n.reduce((s, x) => s + x, 0) / n.length : null },
  count:    (...a) => a.flat().filter(v => !isEmptyValue(v)).length,
  countAll: (...a) => a.flat().length,

  concat:   (...a) => a.map(toStr).join(''),
  length:   s => (Array.isArray(s) ? s.length : toStr(s).length),
  contains: (s, sub) => (Array.isArray(s) ? s.map(toStr).includes(toStr(sub)) : toStr(s).includes(toStr(sub))),
  replace:  (s, f, r) => toStr(s).replaceAll(toStr(f), toStr(r)),
  upper:    s => toStr(s).toUpperCase(),
  lower:    s => toStr(s).toLowerCase(),
  slice:    (s, a, b) => toStr(s).slice(a, b),
  trim:     s => toStr(s).trim(),
  format:   v => toStr(v),

  and:   (...a) => a.every(Boolean),
  or:    (...a) => a.some(Boolean),
  not:   v => !v,
  empty: v => isEmptyValue(v),
}

// ─── Avaliação da árvore ──────────────────────────────────────────

function comparable(a, b) {
  if (a instanceof Date || b instanceof Date) {
    return [toDate(a)?.getTime() ?? null, toDate(b)?.getTime() ?? null]
  }
  return [a, b]
}

function binaryOp(op, l, r) {
  switch (op) {
    case '+':
      return typeof l === 'string' || typeof r === 'string' || l instanceof Date || r instanceof Date
        ? toStr(l) + toStr(r)
        : toNumber(l) + toNumber(r)
    case '-': return toNumber(l) - toNumber(r)
    case '*': return toNumber(l) * toNumber(r)
    case '/': return toNumber(l) / toNumber(r)
    case '%': return toNumber(l) % toNumber(r)
  }
  const [a, b] = comparable(l, r)
  switch (op) {
    case '==': case '===': return a == b       
    case '!=': case '!==': return a != b       
    case '<':  return a < b
    case '>':  return a > b
    case '<=': return a <= b
    case '>=': return a >= b
  }
  throw new Error(`Operador desconhecido: ${op}`)
}

function run(node, ctx) {
  switch (node.k) {
    case 'lit': return node.v
    case 'not': return !run(node.arg, ctx)
    case 'neg': return -toNumber(run(node.arg, ctx))
    case 'if':  return run(node.args[0], ctx)
      ? run(node.args[1] ?? { k: 'lit', v: null }, ctx)
      : run(node.args[2] ?? { k: 'lit', v: null }, ctx)
    case 'bin': {
      const left = run(node.left, ctx)
      if (node.op === '&&') return left && run(node.right, ctx)
      if (node.op === '||') return left || run(node.right, ctx)
      return binaryOp(node.op, left, run(node.right, ctx))
    }
    case 'call': {
      const args = node.args.map(a => run(a, ctx))
      if (node.name === 'prop') return readProp(args[0], ctx)
      if (!Object.hasOwn(FUNCTIONS, node.name)) throw new Error(`Função desconhecida: ${node.name}`)
      return FUNCTIONS[node.name](...args)
    }
  }
  throw new Error('Fórmula inválida')
}

/** Valor de uma propriedade como a fórmula o enxerga (nomes, não IDs). */
function readProp(name, { item, schema, depth }) {
  const def = schema.properties.find(p => p.name === name)
  if (!def) throw new Error(`Propriedade "${name}" não encontrada`)

  if (def.type === P.FORMULA) {
    if (depth >= MAX_DEPTH) throw new Error('Fórmulas em referência circular')
    return calculate(def.formula, item, schema, depth + 1)
  }
  const value = getPropValue(item, def)
  switch (def.type) {
    case P.CHECKBOX: return Boolean(value)
    case P.SELECT:
    case P.STATUS:   return value ? formatPropertyValue(value, def) : null
    case P.MULTISELECT:
      return (Array.isArray(value) ? value : []).map(id => def.options?.find(o => o.id === id)?.name).filter(Boolean)
    case P.RELATION:
      return (Array.isArray(value) ? value : []).map(r => r.title ?? r.id)
    default:         return value
  }
}

/** Avalia e lança erro com mensagem legível (usado pelo botão "Testar"). */
export function calculate(formula, item, schema, depth = 0) {
  if (!formula?.trim()) return null
  const result = run(parseCached(formula), { item, schema, depth })
  if (typeof result === 'number' && !Number.isFinite(result)) return null
  return result ?? null
}

/** Avalia uma fórmula; retorna null se ela tiver erro. */
export function evaluateFormula(formula, item, schema) {
  if (typeof formula !== 'string') return null
  try { return calculate(formula, item, schema) } catch { return null }
}

// ─── Rollup ───────────────────────────────────────────────────────

/** Agrega valores de uma propriedade dos itens relacionados. */
export function evaluateRollup(rollup, item, relatedItems = [], relatedSchema) {
  const linkedIds = new Set((item.properties?.[rollup.relationPropId]?.value ?? []).map?.(r => r.id ?? r) ?? [])
  const linked = relatedItems.filter(ri => linkedIds.has(ri.id))
  const target = relatedSchema?.properties?.find(p => p.id === rollup.targetPropertyId)

  const raw = target
    ? linked.map(ri => (target.type === P.FORMULA
        ? evaluateFormula(target.formula, ri, relatedSchema)
        : getPropValue(ri, target)))
    : []
  const filled  = raw.filter(v => !isEmptyValue(v))
  const isDate  = target && [P.DATE, P.CREATED_TIME, P.EDITED_TIME].includes(target.type)
  const numbers = filled.map(v => (isDate ? parseDate(v)?.getTime() : toNumber(v)))
  const wrap    = n => (isDate ? new Date(n) : n)

  switch (rollup.function) {
    case 'count':   return linked.length
    case 'sum':     return isDate ? null : numbers.reduce((s, n) => s + n, 0)
    case 'average': return numbers.length ? wrap(numbers.reduce((s, n) => s + n, 0) / numbers.length) : null
    case 'min':     return numbers.length ? wrap(Math.min(...numbers)) : null
    case 'max':     return numbers.length ? wrap(Math.max(...numbers)) : null
    case 'list':    return filled.map(v => formatPropertyValue(v, target)).join(', ')
    case 'unique':  return new Set(filled.map(v => formatPropertyValue(v, target))).size
    case 'checked': return linked.length ? `${Math.round((raw.filter(Boolean).length / linked.length) * 100)}%` : '0%'
    default:        return null
  }
}

// ─── Coloração condicional ────────────────────────────────────────

/** Primeira regra que casar define a cor: { id, label, bg, border } ou null. */
export function evaluateConditionalColor(item, rules, schema) {
  if (!item || !rules?.length) return null
  const match = rules.find(rule => {
    if (rule.useFormula) return Boolean(rule.formula && evaluateFormula(rule.formula, item, schema))
    const prop = schema.properties.find(p => p.id === rule.propertyId)
    return prop ? testFilter(item, rule, prop) === true : false
  })
  return match ? CONDITIONAL_ROW_COLORS.find(c => c.id === match.colorId) ?? null : null
}
