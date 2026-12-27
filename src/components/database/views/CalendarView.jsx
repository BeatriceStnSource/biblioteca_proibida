/**
 * CalendarView.jsx — Fase 4
 *
 * Visualização de database em calendário mensal ou semanal.
 * Requer ao menos uma propriedade `date` no schema.
 *
 * Features:
 *  - Navegar meses/semanas com setas
 *  - Itens renderizados no dia correto
 *  - Clicar num dia vazio cria novo item com aquela data
 *  - Clicar num item abre edição
 *  - Arrastar item para outro dia atualiza a data
 *  - Coloração condicional por item
 */

import { useState, useMemo } from 'react'
import { ChevronLeft, ChevronRight, Plus, Calendar } from 'lucide-react'
import { PROPERTY_TYPES } from '../../../lib/constants.js'
import { toISODate } from '../../../lib/dates.js'
import { getItemTitle } from '../../../lib/database.js'

// ─── Helpers de calendário ────────────────────────────────────────

function startOfWeek(date) {
  const d = new Date(date)
  d.setDate(d.getDate() - d.getDay())
  d.setHours(0, 0, 0, 0)
  return d
}

function addDays(date, n) {
  const d = new Date(date)
  d.setDate(d.getDate() + n)
  return d
}

function isSameDay(a, b) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth()    === b.getMonth()    &&
    a.getDate()     === b.getDate()
  )
}

function getDaysInMonth(year, month) {
  // Retorna array com todos os dias da grade (pode incluir dias de meses adjacentes)
  const firstDay = new Date(year, month, 1)
  const lastDay  = new Date(year, month + 1, 0)
  const start    = startOfWeek(firstDay)
  const end      = addDays(startOfWeek(lastDay), 6)

  const days = []
  let cur = new Date(start)
  while (cur <= end) {
    days.push(new Date(cur))
    cur = addDays(cur, 1)
  }
  return days
}

function getWeekDays(anchorDate) {
  const start = startOfWeek(anchorDate)
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}

const WEEKDAY_LABELS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const MONTH_NAMES = [
  'Janeiro','Fevereiro','Março','Abril','Maio','Junho',
  'Julho','Agosto','Setembro','Outubro','Novembro','Dezembro',
]

// ─── Componente principal ─────────────────────────────────────────

export default function CalendarView({
  items,
  schema,
  view,
  onItemClick,
  onAddItem,
  onUpdateProp,
  onUpdateView,
  getItemColor,
}) {
  const [mode, setMode] = useState('month')       // 'month' | 'week'
  const [anchor, setAnchor] = useState(() => {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    return d
  })
  const [draggingId, setDraggingId] = useState(null)
  const [dragOverDay, setDragOverDay] = useState(null)

  // ─── Propriedade de data do schema ───────────────────────────

  const dateProps = schema.properties.filter(p => p.type === PROPERTY_TYPES.DATE)
  const dateProp  = dateProps.find(p => p.id === view.datePropId) ?? dateProps[0]

  // ─── Grade de dias ────────────────────────────────────────────

  const days = useMemo(() => {
    if (mode === 'month') {
      return getDaysInMonth(anchor.getFullYear(), anchor.getMonth())
    }
    return getWeekDays(anchor)
  }, [mode, anchor])

  // ─── Mapa: "YYYY-MM-DD" → itens ──────────────────────────────

  const itemsByDay = useMemo(() => {
    const map = {}
    if (dateProp) items.forEach(item => {
      const raw = item.properties?.[dateProp.id]?.value
      if (!raw) return
      const key = String(raw).slice(0, 10)
      if (!map[key]) map[key] = []
      map[key].push(item)
    })
    return map
  }, [items, dateProp])

  // Caso não haja propriedade date
  if (!dateProp) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-4"
           style={{ color: 'var(--suave)' }}>
        <Calendar size={40} style={{ opacity: 0.4 }} />
        <p className="font-serif text-lg">
          Esta estante não tem uma propriedade do tipo <strong>Data</strong>.
        </p>
        <p className="text-sm opacity-60">
          Adicione uma propriedade Data para usar o calendário.
        </p>
      </div>
    )
  }

  // ─── Navegação ────────────────────────────────────────────────

  function navigate(dir) {
    setAnchor(prev => {
      if (mode === 'month') {
        return new Date(prev.getFullYear(), prev.getMonth() + dir, 1)
      } else {
        return addDays(prev, dir * 7)
      }
    })
  }

  function goToday() {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    setAnchor(d)
  }

  // ─── Drag & drop ─────────────────────────────────────────────

  function handleDragStart(e, item) {
    setDraggingId(item.id)
    e.dataTransfer.effectAllowed = 'move'
  }

  function handleDragOver(e, day) {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    setDragOverDay(toISODate(day))
  }

  function handleDrop(e, day) {
    e.preventDefault()
    const item = items.find(i => i.id === draggingId)
    handleDragEnd()
    if (!item) return

    const newDateStr = toISODate(day)
    const current   = item.properties?.[dateProp.id]?.value
    if (current?.slice(0, 10) === newDateStr) return

    onUpdateProp(item.id, dateProp.id, newDateStr)
  }

  function handleDragEnd() {
    setDraggingId(null)
    setDragOverDay(null)
  }

  // ─── Título da navegação ──────────────────────────────────────

  const navTitle = mode === 'month'
    ? `${MONTH_NAMES[anchor.getMonth()]} ${anchor.getFullYear()}`
    : (() => {
        const start = startOfWeek(anchor)
        const end   = addDays(start, 6)
        if (start.getMonth() === end.getMonth()) {
          return `${start.getDate()}–${end.getDate()} de ${MONTH_NAMES[start.getMonth()]} ${start.getFullYear()}`
        }
        return `${start.getDate()} ${MONTH_NAMES[start.getMonth()]} – ${end.getDate()} ${MONTH_NAMES[end.getMonth()]} ${end.getFullYear()}`
      })()

  // ─── Render ───────────────────────────────────────────────────

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const currentMonthIdx = anchor.getMonth()

  return (
    <div className="flex flex-col h-full" style={{ background: '#1C1610' }}>

      {/* Toolbar do calendário */}
      <div className="flex items-center gap-3 px-4 py-3 border-b"
           style={{ borderColor: '#5C3D1E' }}>

        {/* Navegação */}
        <button onClick={() => navigate(-1)}
                className="p-1.5 rounded hover:bg-white/10 transition-colors"
                style={{ color: '#C9A84C' }}>
          <ChevronLeft size={16} />
        </button>

        <button onClick={goToday}
                className="px-3 py-1 rounded text-sm font-serif transition-colors hover:bg-white/10"
                style={{ color: '#F5EDD6', border: '1px solid #5C3D1E' }}>
          Hoje
        </button>

        <button onClick={() => navigate(1)}
                className="p-1.5 rounded hover:bg-white/10 transition-colors"
                style={{ color: '#C9A84C' }}>
          <ChevronRight size={16} />
        </button>

        <span className="font-serif text-base font-semibold" style={{ color: '#F5EDD6' }}>
          {navTitle}
        </span>

        {/* Espaçador */}
        <div className="flex-1" />

        {dateProps.length > 1 && (
          <select
            value={dateProp.id} onChange={e => onUpdateView({ datePropId: e.target.value })} aria-label="Data usada no calendário"
            className="text-xs bg-transparent border border-borda rounded px-2 py-1 outline-none text-card"
          >
            {dateProps.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}

        {/* Modo */}
        <div className="flex rounded overflow-hidden border" style={{ borderColor: '#5C3D1E' }}>
          {['month', 'week'].map(m => (
            <button key={m}
                    onClick={() => setMode(m)}
                    className="px-3 py-1 text-sm transition-colors"
                    style={{
                      background: mode === m ? '#8B4513' : 'transparent',
                      color: mode === m ? '#F5EDD6' : 'var(--suave)',
                    }}>
              {m === 'month' ? 'Mês' : 'Semana'}
            </button>
          ))}
        </div>
      </div>

      {/* Cabeçalho dos dias da semana */}
      <div className="grid grid-cols-7 border-b" style={{ borderColor: '#5C3D1E' }}>
        {WEEKDAY_LABELS.map(label => (
          <div key={label}
               className="py-2 text-center text-xs font-semibold tracking-wide"
               style={{ color: 'var(--suave)' }}>
            {label}
          </div>
        ))}
      </div>

      {/* Grade */}
      <div className={`flex-1 overflow-y-auto grid grid-cols-7 ${mode === 'week' ? '' : 'auto-rows-fr'}`}
           style={{ minHeight: 0 }}>
        {days.map(day => {
          const key        = toISODate(day)
          const dayItems   = itemsByDay[key] ?? []
          const isToday    = isSameDay(day, today)
          const isCurrentM = day.getMonth() === currentMonthIdx
          const isDragOver = dragOverDay === key

          return (
            <DayCell
              key={key}
              day={day}
              dayItems={dayItems}
              schema={schema}
              getItemColor={getItemColor}
              isToday={isToday}
              isCurrentMonth={isCurrentM}
              isDragOver={isDragOver}
              draggingId={draggingId}
              mode={mode}
              onAdd={() => onAddItem({ [dateProp.id]: { type: PROPERTY_TYPES.DATE, value: key } })}
              onItemClick={onItemClick}
              onDragStart={handleDragStart}
              onDragOver={e => handleDragOver(e, day)}
              onDrop={e => handleDrop(e, day)}
              onDragEnd={handleDragEnd}
            />
          )
        })}
      </div>
    </div>
  )
}

// ─── DayCell ──────────────────────────────────────────────────────

function DayCell({
  day, dayItems, schema, getItemColor, isToday, isCurrentMonth, isDragOver,
  draggingId, mode,
  onAdd, onItemClick, onDragStart, onDragOver, onDrop, onDragEnd,
}) {
  const [showAll, setShowAll] = useState(false)
  const limit = mode === 'week' || showAll ? Infinity : 3

  const cellBg = isDragOver ? 'rgba(139,69,19,0.25)' : 'transparent'

  return (
    <div
      className="border-r border-b relative group/day min-w-0"
      style={{
        borderColor: '#5C3D1E',
        background: cellBg,
        minHeight: mode === 'week' ? 160 : 100,
        transition: 'background 0.1s',
      }}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      {/* Número do dia */}
      <div className="flex items-center justify-between px-2 pt-1.5 pb-1">
        <span
          className="text-xs font-semibold w-6 h-6 flex items-center justify-center rounded-full"
          style={{
            background: isToday ? '#C9A84C' : 'transparent',
            color: isToday ? '#1C1610' : isCurrentMonth ? '#F5EDD6' : '#5C3D1E',
          }}>
          {day.getDate()}
        </span>

        <button
          type="button" onClick={onAdd} title="Novo item neste dia" aria-label={`Novo item em ${day.toLocaleDateString('pt-BR')}`}
          className="p-0.5 rounded hover:bg-white/10 text-ouro opacity-0 group-hover/day:opacity-100 focus-visible:opacity-100"
        >
          <Plus size={12} />
        </button>
      </div>

      {/* Itens do dia */}
      <div className="flex flex-col gap-0.5 px-1 pb-1">
        {dayItems.slice(0, limit).map(item => (
          <CalendarItem
            key={item.id}
            item={item}
            schema={schema}
            colorMatch={getItemColor(item)}
            isDragging={draggingId === item.id}
            onItemClick={onItemClick}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
          />
        ))}
        {dayItems.length > limit && (
          <button type="button" onClick={() => setShowAll(true)} className="text-xs px-1 text-left text-texto-suave hover:text-card">
            +{dayItems.length - 3} mais
          </button>
        )}
      </div>
    </div>
  )
}

// ─── CalendarItem ─────────────────────────────────────────────────

function CalendarItem({ item, schema, colorMatch, isDragging, onItemClick, onDragStart, onDragEnd }) {
  const title = getItemTitle(item, schema.properties)

  return (
    <div
      draggable
      onDragStart={e => onDragStart(e, item)}
      onDragEnd={onDragEnd}
      role="button" tabIndex={0} title={title}
      onKeyDown={e => { if (e.key === 'Enter') onItemClick(item) }}
      onClick={() => onItemClick(item)}
      className="rounded px-1.5 py-0.5 text-xs font-serif truncate cursor-pointer select-none transition-all"
      style={{
        background: colorMatch ? colorMatch.bg : 'rgba(139,69,19,0.35)',
        color: '#F5EDD6',
        border: `1px solid ${colorMatch ? colorMatch.border : 'rgba(139,69,19,0.5)'}`,
        opacity: isDragging ? 0.4 : 1,
        maxWidth: '100%',
      }}>
      {title || 'Sem título'}
    </div>
  )
}
