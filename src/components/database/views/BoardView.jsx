/**
 * BoardView.jsx — Quadro Kanban
 *
 * Colunas são as opções de uma propriedade de seleção ou status. Arrastar um
 * cartão para outra coluna (inclusive vazia) muda o valor da propriedade.
 */

import { useState } from 'react'
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, pointerWithin,
  useDraggable, useDroppable, useSensor, useSensors,
} from '@dnd-kit/core'
import { Plus } from 'lucide-react'
import { PROPERTY_TYPES as P, TAG_COLORS } from '../../../lib/constants.js'
import { getItemTitle, getPropValue, groupDefaults } from '../../../lib/database.js'
import PropValue, { cardProps } from './PropValue.jsx'

const NONE = '__none__'
const GROUPABLE = [P.SELECT, P.STATUS, P.MULTISELECT]

/** Propriedade das colunas: a do agrupamento, ou a primeira que servir. */
function getGroupProp(schema, view) {
  const chosen = schema.properties.find(p => p.id === view.groupBy)
  if (chosen && GROUPABLE.includes(chosen.type)) return chosen
  return schema.properties.find(p => p.type === P.STATUS) ?? schema.properties.find(p => GROUPABLE.includes(p.type)) ?? null
}

function Card({ item, schema, props, color, lifted }) {
  return (
    <div
      className={`rounded-lg p-3 border bg-superficie ${lifted ? 'shadow-2xl rotate-2' : 'hover:border-ouro/60'} transition-colors`}
      style={{ borderColor: color?.border ?? '#5C3D1E', backgroundImage: color ? `linear-gradient(${color.bg}, ${color.bg})` : undefined }}
    >
      <p className="text-sm font-serif font-medium leading-snug text-card break-words">{getItemTitle(item, schema.properties)}</p>
      <div className="flex flex-wrap gap-1.5 mt-1.5 empty:hidden">{props.map(p => <PropValue key={p.id} item={item} prop={p} showName />)}</div>
    </div>
  )
}

function DraggableCard({ item, columnId, onOpen, ...rest }) {
  // Em multi-seleção o mesmo item pode estar em várias colunas
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `${columnId}/${item.id}`, data: { item, columnId } })
  return (
    <div
      ref={setNodeRef} {...attributes} {...listeners}
      onClick={onOpen} onKeyDown={e => { if (e.key === 'Enter') onOpen(); else listeners?.onKeyDown?.(e) }}
      className="cursor-pointer touch-manipulation" style={{ opacity: isDragging ? 0.35 : 1 }}
    ><Card item={item} {...rest} /></div>
  )
}

function Column({ option, items, onAdd, children }) {
  const { setNodeRef, isOver } = useDroppable({ id: option.id })
  const tag = TAG_COLORS[option.color] ?? TAG_COLORS.default
  return (
    <section
      ref={setNodeRef} aria-label={option.name}
      className={`flex flex-col rounded-xl shrink-0 w-[260px] max-h-full border transition-colors ${isOver ? 'border-ouro bg-superficie' : 'border-borda bg-superficie/50'}`}
    >
      <header className="flex items-center gap-2 px-3 py-2.5 border-b border-borda">
        <span className="text-xs px-2 py-0.5 rounded-md font-serif font-medium" style={{ background: tag.bg, color: tag.text }}>{option.name}</span>
        <span className="text-xs text-texto-suave">{items.length}</span>
      </header>
      <div className="flex-1 overflow-y-auto p-2 space-y-2 min-h-[80px]">{children}</div>
      <button type="button" onClick={onAdd} className="flex items-center gap-1.5 px-3 py-2.5 text-xs font-serif text-texto-suave hover:text-card hover:bg-white/5 border-t border-borda rounded-b-xl">
        <Plus size={12} /> Novo item
      </button>
    </section>
  )
}

export default function BoardView({ items, schema, view, onItemClick, onAddItem, onUpdateProp, getItemColor }) {
  const [dragging, setDragging] = useState(null)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space'] } }),
  )

  const groupProp = getGroupProp(schema, view)
  if (!groupProp) {
    return (
      <p className="p-16 text-center text-sm font-serif text-texto-suave">
        Adicione uma propriedade do tipo <strong className="text-ouro">Seleção</strong> ou <strong className="text-ouro">Status</strong> para usar o quadro.
      </p>
    )
  }

  const options = groupProp.options ?? []
  const idsOf   = item => [getPropValue(item, groupProp)].flat().filter(id => options.some(o => o.id === id))
  const columns = [
    ...options.map(o => ({ option: o, items: items.filter(i => idsOf(i).includes(o.id)) })),
    { option: { id: NONE, name: `Sem ${groupProp.name}`, color: 'default' }, items: items.filter(i => idsOf(i).length === 0) },
  ]
  const props = cardProps(schema, view, 3, [groupProp.id])

  function handleDragEnd({ active, over }) {
    setDragging(null)
    const { item, columnId } = active.data.current
    if (!over || over.id === columnId) return
    const target = over.id === NONE ? null : over.id
    if (groupProp.type !== P.MULTISELECT) { onUpdateProp(item.id, groupProp.id, target); return }
    const rest = idsOf(item).filter(id => id !== columnId && id !== target)
    onUpdateProp(item.id, groupProp.id, target ? [...rest, target] : [])
  }

  return (
    <DndContext
      sensors={sensors} collisionDetection={pointerWithin}
      onDragStart={({ active }) => setDragging(active.data.current.item)}
      onDragCancel={() => setDragging(null)} onDragEnd={handleDragEnd}
    >
      <div className="flex gap-3 p-4 overflow-x-auto h-full items-start">
        {columns.map(({ option, items: list }) => (
          <Column
            key={option.id} option={option} items={list}
            onAdd={() => onAddItem(option.id === NONE ? {} : groupDefaults(groupProp, option.id))}
          >
            {list.map(item => (
              <DraggableCard key={item.id} item={item} columnId={option.id} schema={schema} props={props} color={getItemColor(item)} onOpen={() => onItemClick(item)} />
            ))}
          </Column>
        ))}
      </div>
      <DragOverlay>{dragging && <Card item={dragging} schema={schema} props={props} color={getItemColor(dragging)} lifted />}</DragOverlay>
    </DndContext>
  )
}
