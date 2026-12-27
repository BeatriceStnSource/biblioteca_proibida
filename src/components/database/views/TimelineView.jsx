/**
 * TimelineView.jsx — Fase 4
 *
 * Visualização em linha do tempo (Gantt-like) para databases com datas.
 * Requer ao menos uma propriedade `date` no schema.
 *
 * Features:
 *  - Zoom: dia, semana, mês, trimestre, ano
 *  - Barras horizontais de duração (início → fim)
 *  - Scroll horizontal para navegar no tempo
 *  - Clicar numa barra abre o item
 *  - Coloração condicional
 *  - Agrupar pelo agrupamento da view
 */

import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, AlignLeft } from 'lucide-react'
import { PROPERTY_TYPES } from '../../../lib/constants.js'
import { getItemTitle } from '../../../lib/database.js'
import { parseDate, startOfDay, diffDays } from '../../../lib/dates.js'

// ─── Zoom config ──────────────────────────────────────────────────

const ZOOM_LEVELS = [
  { key: 'day',     label: 'Dia',        colWidth: 40,  cols: 60 },
  { key: 'week',    label: 'Semana',     colWidth: 52,  cols: 52 },
  { key: 'month',   label: 'Mês',        colWidth: 64,  cols: 24 },
  { key: 'quarter', label: 'Trimestre',  colWidth: 80,  cols: 12 },
  { key: 'year',    label: 'Ano',        colWidth: 80,  cols: 5 },
]

function addDays(date, n)    { const d = new Date(date); d.setDate(d.getDate() + n); return d }
function addMonths(date, n)  { const d = new Date(date); d.setMonth(d.getMonth() + n); return d }
function addYears(date, n)   { const d = new Date(date); d.setFullYear(d.getFullYear() + n); return d }
function startOfWeek(date)   { const d = new Date(date); d.setDate(d.getDate() - d.getDay()); d.setHours(0,0,0,0); return d }
function startOfMonth(date)  { return new Date(date.getFullYear(), date.getMonth(), 1) }
function startOfYear(date)   { return new Date(date.getFullYear(), 0, 1) }

const MONTH_SHORT = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez']

// ─── Gera colunas de acordo com o zoom ───────────────────────────

function generateColumns(zoom, anchorDate) {
  const { key, cols } = zoom
  const columns = []
  let cur = startOfDay(anchorDate)

  // Normaliza o ponto de partida
  if (key === 'day')     cur = addDays(cur, -Math.floor(cols / 2))
  if (key === 'week')    cur = startOfWeek(addDays(cur, -Math.floor(cols / 2) * 7))
  if (key === 'month')   cur = startOfMonth(addMonths(cur, -Math.floor(cols / 2)))
  if (key === 'quarter') cur = new Date(cur.getFullYear(), Math.floor(cur.getMonth() / 3) * 3 - Math.floor(cols / 2) * 3, 1)
  if (key === 'year')    cur = startOfYear(addYears(cur, -Math.floor(cols / 2)))

  for (let i = 0; i < cols; i++) {
    let label = ''
    let start = new Date(cur)
    let end

    if (key === 'day') {
      label = cur.getDate() === 1
        ? `${MONTH_SHORT[cur.getMonth()]} ${cur.getDate()}`
        : String(cur.getDate())
      end = addDays(cur, 1)
      cur = end
    } else if (key === 'week') {
      const ws = new Date(cur)
      end = addDays(cur, 7)
      label = `${ws.getDate()} ${MONTH_SHORT[ws.getMonth()]}`
      cur = end
    } else if (key === 'month') {
      label = `${MONTH_SHORT[cur.getMonth()]}${cur.getMonth() === 0 || i === 0 ? ` ${cur.getFullYear()}` : ''}`
      end = addMonths(cur, 1)
      cur = end
    } else if (key === 'quarter') {
      const q = Math.floor(cur.getMonth() / 3) + 1
      label = `${q}º tri ${cur.getFullYear()}`
      end = addMonths(cur, 3)
      cur = end
    } else if (key === 'year') {
      label = String(cur.getFullYear())
      end = addYears(cur, 1)
      cur = end
    }

    columns.push({ label, start, end })
  }

  return columns
}

// ─── Calcula posição e largura de uma barra de item ───────────────

function calcBarGeometry(item, datePropId, endDatePropId, columns, colWidth) {
  if (!datePropId) return null

  const startDate = parseDate(item.properties?.[datePropId]?.value)
  if (!startDate) return null

  const endStr    = endDatePropId ? item.properties?.[endDatePropId]?.value : null
  // A data de fim é inclusiva
  const endDate   = addDays(parseDate(endStr) ?? startDate, 1)

  const gridStart = columns[0].start
  const gridEnd   = columns[columns.length - 1].end
  const totalDays = diffDays(gridEnd, gridStart)
  const totalPx   = totalDays <= 0 ? 1 : columns.length * colWidth

  const leftDays  = diffDays(startDate, gridStart)
  const widthDays = Math.max(diffDays(endDate, startDate), 1)

  const left  = (leftDays  / totalDays) * totalPx
  const width = (widthDays / totalDays) * totalPx

  // Fora da grade → não renderizar
  if (left + width < 0 || left > totalPx) return null

  // Barra que começa antes da grade perde só a parte escondida
  const visible = left < 0 ? width + left : width
  return { left: Math.max(left, 0), width: Math.max(visible, 14) }
}

// ─── Componente principal ─────────────────────────────────────────

export default function TimelineView({
  groups,
  schema,
  view,
  onItemClick,
  onUpdateView,
  getItemColor,
}) {
  const scrollRef               = useRef(null)
  const zoomKey                 = view.timelineZoom ?? 'month'
  const setZoomKey              = key => onUpdateView({ timelineZoom: key })
  const [anchor, setAnchor]     = useState(() => new Date())

  const zoom    = ZOOM_LEVELS.find(z => z.key === zoomKey) ?? ZOOM_LEVELS[2]
  const columns = useMemo(() => generateColumns(zoom, anchor), [zoom, anchor])

  // Propriedades de data disponíveis
  const dateProps = schema.properties.filter(p => p.type === PROPERTY_TYPES.DATE)
  const has = id => dateProps.some(p => p.id === id)
  const startPropId = has(view.startPropId) ? view.startPropId : dateProps[0]?.id
  const endPropId   = view.endPropId === null ? null : has(view.endPropId) ? view.endPropId : dateProps.find(p => p.id !== startPropId)?.id

  function navigate(dir) {
    setAnchor(prev => {
      if (zoomKey === 'day')     return addDays(prev, dir * 14)
      if (zoomKey === 'week')    return addDays(prev, dir * 7 * 6)
      if (zoomKey === 'month')   return addMonths(prev, dir * 6)
      if (zoomKey === 'quarter') return addMonths(prev, dir * 12)
      return addYears(prev, dir * 3)
    })
  }

  const totalGridW = columns.length * zoom.colWidth

  // A grade é gerada em volta da data de referência: começa com ela no centro
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollLeft = SIDEBAR_W + totalGridW / 2 - el.clientWidth / 2
  }, [totalGridW, anchor])

  if (dateProps.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-4"
           style={{ color: 'var(--suave)' }}>
        <AlignLeft size={40} style={{ opacity: 0.4 }} />
        <p className="font-serif text-lg">
          Nenhuma propriedade <strong>Data</strong> encontrada.
        </p>
        <p className="text-sm opacity-60">Adicione ao menos uma propriedade Data para usar a Timeline.</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full" style={{ background: '#1C1610' }}>

      {/* Toolbar */}
      <div className="flex items-center gap-3 px-4 py-2 border-b flex-shrink-0"
           style={{ borderColor: '#5C3D1E' }}>
        <button onClick={() => navigate(-1)} className="p-1 rounded hover:bg-white/10" style={{ color: '#C9A84C' }}>
          <ChevronLeft size={16} />
        </button>
        <button onClick={() => setAnchor(new Date())}
                className="px-2 py-0.5 rounded text-xs font-serif border hover:bg-white/10"
                style={{ color: '#F5EDD6', borderColor: '#5C3D1E' }}>
          Hoje
        </button>
        <button onClick={() => navigate(1)} className="p-1 rounded hover:bg-white/10" style={{ color: '#C9A84C' }}>
          <ChevronRight size={16} />
        </button>

        <div className="flex-1" />

        {/* Seleção de datas de início/fim */}
        {dateProps.length >= 2 && (
          <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--suave)' }}>
            <span>Início:</span>
            <select value={startPropId ?? ''} onChange={e => onUpdateView({ startPropId: e.target.value })}
                    className="bg-transparent border rounded px-1 py-0.5"
                    style={{ borderColor: '#5C3D1E', color: '#F5EDD6' }}>
              {dateProps.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <span>Fim:</span>
            <select value={endPropId ?? ''} onChange={e => onUpdateView({ endPropId: e.target.value || null })}
                    className="bg-transparent border rounded px-1 py-0.5"
                    style={{ borderColor: '#5C3D1E', color: '#F5EDD6' }}>
              <option value="">—</option>
              {dateProps.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
        )}

        {/* Zoom */}
        <div className="flex rounded overflow-hidden border" style={{ borderColor: '#5C3D1E' }}>
          {ZOOM_LEVELS.map(z => (
            <button key={z.key}
                    onClick={() => setZoomKey(z.key)}
                    className="px-2 py-1 text-xs transition-colors"
                    style={{
                      background: zoomKey === z.key ? '#8B4513' : 'transparent',
                      color: zoomKey === z.key ? '#F5EDD6' : 'var(--suave)',
                    }}>
              {z.label}
            </button>
          ))}
        </div>
      </div>

      {/* Uma só área de rolagem; os nomes ficam fixos à esquerda */}
      <div ref={scrollRef} className="flex-1 overflow-auto">
        <div className="relative" style={{ width: SIDEBAR_W + totalGridW, minHeight: '100%' }}>

          <div className="flex sticky top-0 z-30 bg-superficie border-b border-borda" style={{ height: 40 }}>
            <div className="sticky left-0 z-10 bg-superficie border-r border-borda flex items-center px-3 text-xs font-semibold text-texto-suave shrink-0" style={{ width: SIDEBAR_W }}>ITEM</div>
            {columns.map((col, i) => (
              <div
                key={i} style={{ width: zoom.colWidth }}
                className={`border-r border-borda/60 shrink-0 flex items-end px-1 pb-1 text-[11px] whitespace-nowrap overflow-hidden ${isNow(col) ? 'text-ouro font-bold' : 'text-texto-suave'}`}
              >{col.label}</div>
            ))}
          </div>

          {groups.map(group => (
            <div key={group.key}>
              {view.groupBy && (
                <div className="flex border-b border-borda bg-ouro/5">
                  <div className="sticky left-0 z-20 px-3 py-1.5 text-xs font-semibold text-ouro bg-superficie truncate" style={{ width: SIDEBAR_W }}>{group.label} ({group.items.length})</div>
                </div>
              )}
              {group.items.map(item => (
                <TimelineRow
                  key={item.id} title={getItemTitle(item, schema.properties)}
                  geo={calcBarGeometry(item, startPropId, endPropId, columns, zoom.colWidth)}
                  columns={columns} colWidth={zoom.colWidth} color={getItemColor(item)}
                  onOpen={() => onItemClick(item)}
                />
              ))}
            </div>
          ))}

          <TodayLine columns={columns} colWidth={zoom.colWidth} />
        </div>
      </div>
    </div>
  )
}

const SIDEBAR_W = 200
const isNow = col => { const now = new Date(); return now >= col.start && now < col.end }

// ─── TimelineRow ──────────────────────────────────────────────────

function TimelineRow({ title, geo, columns, colWidth, color, onOpen }) {
  return (
    <div className="flex border-b border-borda/60" style={{ height: 36 }}>
      <button type="button" onClick={onOpen} title={title} className="sticky left-0 z-20 bg-superficie border-r border-borda px-3 text-left text-sm font-serif text-card truncate shrink-0 hover:text-ouro" style={{ width: SIDEBAR_W }}>{title}</button>
      <div className="relative flex">
        {columns.map((col, i) => <div key={i} className={`border-r shrink-0 ${isNow(col) ? 'border-ouro/40 bg-ouro/5' : 'border-borda/30'}`} style={{ width: colWidth }} />)}
        {geo && (
          <button
            type="button" onClick={onOpen} title={title}
            className="absolute top-1.5 h-6 rounded flex items-center px-2 overflow-hidden hover:brightness-110 border"
            style={{ left: geo.left + 1, width: geo.width - 2, background: color?.bg ?? 'rgba(139,69,19,0.7)', borderColor: color?.border ?? 'rgba(201,168,76,0.5)' }}
          ><span className="text-xs font-serif truncate text-card">{title}</span></button>
        )}
      </div>
    </div>
  )
}

// ─── TodayLine ────────────────────────────────────────────────────

function TodayLine({ columns, colWidth }) {
  const now = new Date()
  const start = columns[0].start
  const end   = columns.at(-1).end
  if (now < start || now > end) return null
  const left = SIDEBAR_W + ((now - start) / (end - start)) * columns.length * colWidth
  return <div className="absolute top-10 bottom-0 w-0.5 bg-ouro/80 z-10 pointer-events-none" style={{ left }} />
}
