/**
 * propValue.js — Leitura e exibição de valores de propriedades
 *
 * Único lugar que sabe ONDE cada tipo guarda o valor: datas automáticas ficam
 * no próprio item, fórmulas e rollups em item._computed, o resto em properties.
 */

import { PROPERTY_TYPES as P } from './constants.js'
import { formatDateBR, parseDate } from './dates.js'

export const READONLY_TYPES = [
  P.CREATED_TIME, P.EDITED_TIME, P.CREATED_BY, P.EDITED_BY,
  P.UNIQUE_ID, P.FORMULA, P.ROLLUP,
]
export const DATE_TYPES = [P.DATE, P.CREATED_TIME, P.EDITED_TIME]

/** Valor bruto de uma propriedade (null quando vazia). */
export function getPropValue(item, prop) {
  if (!item || !prop) return null
  switch (prop.type) {
    case P.CREATED_TIME: return item.createdAt ?? null
    case P.EDITED_TIME:  return item.updatedAt ?? null
    case P.CREATED_BY:   return item.createdBy ?? null
    case P.EDITED_BY:    return item.editedBy ?? null
    case P.FORMULA:
    case P.ROLLUP:       return item._computed?.[prop.id] ?? null
    default:             return item.properties?.[prop.id]?.value ?? null
  }
}

export function isEmptyValue(value) {
  return value == null || value === '' || (Array.isArray(value) && value.length === 0)
}

export function getItemTitle(item, properties = []) {
  const titleProp = properties.find(p => p.type === P.TITLE)
  return (titleProp && item?.properties?.[titleProp.id]?.value) || 'Sem título'
}

export function formatNumber(value, format) {
  const n = Number(value)
  if (isNaN(n)) return String(value)
  switch (format) {
    case 'currency':   return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
    case 'percent':    return `${n.toLocaleString('pt-BR')}%`
    case 'scientific': return n.toExponential(2)
    default:           return n.toLocaleString('pt-BR')
  }
}

const optionName = (prop, id) => prop.options?.find(o => o.id === id)?.name

/** Texto para exibição, exportação e listagem. */
export function formatPropertyValue(value, prop) {
  if (isEmptyValue(value)) return ''

  switch (prop.type) {
    case P.CHECKBOX:
      return value ? '✓' : ''

    case P.DATE:
    case P.CREATED_TIME:
    case P.EDITED_TIME:
      return formatDateBR(value)

    case P.NUMBER:
      return formatNumber(value, prop.format)

    case P.SELECT:
    case P.STATUS:
      return optionName(prop, value) ?? ''

    case P.MULTISELECT:
      return (Array.isArray(value) ? value : []).map(id => optionName(prop, id)).filter(Boolean).join(', ')

    case P.RELATION:
      return (Array.isArray(value) ? value : []).map(r => r.title ?? r.id ?? r).join(', ')

    case P.PERSON:
    case P.CREATED_BY:
    case P.EDITED_BY:
      return typeof value === 'object' ? (value.name ?? value.email ?? '') : String(value)

    case P.FILE:
    case P.IMAGE:
      return typeof value === 'object' ? (value.name ?? value.url ?? '') : String(value)

    default:
      return formatComputed(value)
  }
}

/** Resultado de fórmula ou rollup. */
export function formatComputed(value) {
  if (value == null) return ''
  if (typeof value === 'boolean') return value ? '✓' : '✗'
  if (value instanceof Date) return formatDateBR(value)
  if (typeof value === 'number') return value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
  if (Array.isArray(value)) return value.map(formatComputed).join(', ')
  return String(value)
}

/** Valor comparável para ordenação; null = vazio (vai sempre para o fim). */
export function sortKey(item, prop) {
  const value = getPropValue(item, prop)
  if (prop.type === P.CHECKBOX) return value ? 1 : 0
  if (isEmptyValue(value)) return null
  if (DATE_TYPES.includes(prop.type)) return parseDate(value)?.getTime() ?? null
  if (prop.type === P.NUMBER) return Number(value)
  if (prop.type === P.SELECT || prop.type === P.STATUS) {
    const idx = (prop.options ?? []).findIndex(o => o.id === value)
    return idx === -1 ? null : idx
  }
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'number' || typeof value === 'boolean') return Number(value)
  return formatPropertyValue(value, prop)
}
