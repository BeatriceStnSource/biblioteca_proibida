/**
 * filters.js — Operadores por tipo de propriedade
 *
 * Usado pelos filtros das views e pelas regras de coloração, para que os
 * dois ofereçam as mesmas opções e avaliem do mesmo jeito.
 */

import { PROPERTY_TYPES as P } from './constants.js'
import { parseDate, startOfDay } from './dates.js'
import { getPropValue, isEmptyValue, formatComputed } from './propValue.js'

const EMPTY = [{ v: 'is_empty', l: 'está vazio' }, { v: 'is_not_empty', l: 'não está vazio' }]
const TEXT = [
  { v: 'contains', l: 'contém' }, { v: 'not_contains', l: 'não contém' },
  { v: 'is', l: 'é' }, { v: 'is_not', l: 'não é' },
  { v: 'starts_with', l: 'começa com' }, { v: 'ends_with', l: 'termina com' }, ...EMPTY,
]
const NUMBER = [
  { v: 'eq', l: '=' }, { v: 'neq', l: '≠' }, { v: 'gt', l: '>' },
  { v: 'lt', l: '<' }, { v: 'gte', l: '≥' }, { v: 'lte', l: '≤' }, ...EMPTY,
]
const CHOICE = [{ v: 'is', l: 'é' }, { v: 'is_not', l: 'não é' }, ...EMPTY]
const DATE = [
  { v: 'is', l: 'é' }, { v: 'before', l: 'é antes de' }, { v: 'after', l: 'é depois de' },
  { v: 'is_today', l: 'é hoje' }, { v: 'is_this_week', l: 'é nesta semana' }, { v: 'is_this_month', l: 'é neste mês' },
  { v: 'is_past', l: 'está no passado' }, { v: 'is_future', l: 'está no futuro' }, ...EMPTY,
]

export const OPERATORS_BY_TYPE = {
  [P.TITLE]: TEXT, [P.TEXT]: TEXT, [P.URL]: TEXT, [P.EMAIL]: TEXT, [P.PHONE]: TEXT,
  [P.PLACE]: TEXT, [P.UNIQUE_ID]: TEXT, [P.FORMULA]: TEXT,
  [P.NUMBER]: NUMBER, [P.ROLLUP]: NUMBER,
  [P.SELECT]: CHOICE, [P.STATUS]: CHOICE,
  [P.MULTISELECT]: [{ v: 'contains', l: 'contém' }, { v: 'not_contains', l: 'não contém' }, ...EMPTY],
  [P.CHECKBOX]: [{ v: 'is_checked', l: 'está marcado' }, { v: 'is_not_checked', l: 'não está marcado' }],
  [P.DATE]: DATE, [P.CREATED_TIME]: DATE, [P.EDITED_TIME]: DATE,
  [P.RELATION]: EMPTY, [P.FILE]: EMPTY, [P.IMAGE]: EMPTY,
}

const NO_VALUE = new Set([
  'is_empty', 'is_not_empty', 'is_checked', 'is_not_checked',
  'is_today', 'is_this_week', 'is_this_month', 'is_past', 'is_future',
])

export const operatorNeedsValue = op => !NO_VALUE.has(op)
export const defaultOperator    = prop => OPERATORS_BY_TYPE[prop?.type]?.[0]?.v ?? 'is'

/**
 * true/false conforme a regra; null quando a regra ainda não está completa
 * (sem valor digitado), para não esconder tudo enquanto o usuário escreve.
 */
export function testFilter(item, { operator, value }, prop) {
  if (operatorNeedsValue(operator) && isEmptyValue(value)) return null

  const actual = getPropValue(item, prop)
  if (operator === 'is_empty')     return isEmptyValue(actual)
  if (operator === 'is_not_empty') return !isEmptyValue(actual)

  switch (prop.type) {
    case P.NUMBER:
    case P.ROLLUP:
      return testNumber(actual, operator, value)
    case P.SELECT:
    case P.STATUS:
      return operator === 'is_not' ? actual !== value : actual === value
    case P.MULTISELECT: {
      const has = Array.isArray(actual) && actual.includes(value)
      return operator === 'not_contains' ? !has : has
    }
    case P.CHECKBOX:
      return operator === 'is_not_checked' ? !actual : Boolean(actual)
    case P.DATE:
    case P.CREATED_TIME:
    case P.EDITED_TIME:
      return testDate(actual, operator, value)
    default:
      return testText(formatComputed(actual), operator, value)
  }
}

function testText(actual, operator, value) {
  const t = String(actual ?? '').toLowerCase()
  const v = String(value ?? '').toLowerCase()
  switch (operator) {
    case 'is':           return t === v
    case 'is_not':       return t !== v
    case 'not_contains': return !t.includes(v)
    case 'starts_with':  return t.startsWith(v)
    case 'ends_with':    return t.endsWith(v)
    default:             return t.includes(v)
  }
}

function testNumber(actual, operator, value) {
  if (isEmptyValue(actual)) return operator === 'neq'
  const n = typeof actual === 'string' ? parseFloat(actual) : Number(actual)
  const v = Number(value)
  switch (operator) {
    case 'neq': return n !== v
    case 'gt':  return n > v
    case 'lt':  return n < v
    case 'gte': return n >= v
    case 'lte': return n <= v
    default:    return n === v
  }
}

function testDate(actual, operator, value) {
  const parsed = parseDate(actual)
  if (!parsed) return false
  const day   = startOfDay(parsed).getTime()
  const now   = new Date()
  const today = startOfDay(now)
  const ref   = operatorNeedsValue(operator) ? parseDate(value)?.getTime() : null

  switch (operator) {
    case 'is':        return day === ref
    case 'before':    return day < ref
    case 'after':     return day > ref
    case 'is_today':  return day === today.getTime()
    case 'is_past':   return day < today.getTime()
    case 'is_future': return day > today.getTime()
    case 'is_this_week': {
      const start = new Date(today); start.setDate(today.getDate() - today.getDay())
      const end   = new Date(start); end.setDate(start.getDate() + 7)
      return day >= start.getTime() && day < end.getTime()
    }
    case 'is_this_month':
      return parsed.getMonth() === now.getMonth() && parsed.getFullYear() === now.getFullYear()
    default: return true
  }
}
