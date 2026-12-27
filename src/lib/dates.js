/**
 * dates.js — Datas sem surpresa de fuso horário
 *
 * `new Date('2026-12-27')` é interpretado como meia-noite UTC, o que no Brasil
 * (UTC-3) vira dia 26. Todo valor de propriedade "Data" (YYYY-MM-DD) deve
 * passar por parseDate() em vez de new Date().
 */

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/

/** Converte string/Date em Date local. Retorna null se for inválida. */
export function parseDate(value) {
  if (value == null || value === '') return null
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value
  const d = DATE_ONLY.test(value) ? new Date(`${value}T00:00:00`) : new Date(value)
  return isNaN(d.getTime()) ? null : d
}

/** Date → 'YYYY-MM-DD' no fuso local. */
export function toISODate(date) {
  const p = n => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`
}

export function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

/** Diferença em dias de calendário (ignora horário de verão). */
export function diffDays(a, b) {
  return Math.round((startOfDay(a) - startOfDay(b)) / 86400000)
}

export function formatDateBR(value, options = { day: '2-digit', month: 'short', year: 'numeric' }) {
  const d = parseDate(value)
  return d ? d.toLocaleDateString('pt-BR', options) : ''
}

/** Lê datas digitadas em CSV: 2026-12-27, 27/12/2026, 27-12-26… → 'YYYY-MM-DD' ou null. */
export function parseLooseDate(raw) {
  const s = String(raw ?? '').trim()
  if (!s) return null
  const br = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/)
  if (br) {
    const day = Number(br[1])
    const month = Number(br[2])
    const year = br[3].length === 2 ? 2000 + Number(br[3]) : Number(br[3])
    const d = new Date(year, month - 1, day)
    return d.getMonth() === month - 1 && d.getDate() === day ? toISODate(d) : null
  }
  const iso = s.match(/^\d{4}-\d{2}-\d{2}/)
  const d = parseDate(iso ? iso[0] : s)
  return d ? toISODate(d) : null
}
