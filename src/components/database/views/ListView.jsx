/**
 * ListView.jsx — Lista compacta: título e até 4 propriedades
 */

import React, { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { getItemTitle } from '../../../lib/database.js'
import PropValue, { cardProps } from './PropValue.jsx'

function ListItem({ item, schema, props, color, onOpen, onDelete }) {
  return (
    <div
      className="flex items-center border-b border-borda/30 hover:bg-white/[0.04] group/row transition-colors"
      style={color ? { background: color.bg, boxShadow: `inset 3px 0 0 ${color.border}` } : undefined}
    >
      <button type="button" onClick={onOpen} className="flex-1 min-w-0 flex items-center gap-4 px-4 py-2.5 text-left">
        <span className="font-serif text-card text-sm font-medium truncate flex-1 min-w-0">{getItemTitle(item, schema.properties)}</span>
        <span className="flex items-center gap-3 shrink-0 max-w-[60%] flex-wrap justify-end">
          {props.map(p => <PropValue key={p.id} item={item} prop={p} />)}
        </span>
      </button>
      <button type="button" onClick={onDelete} title="Excluir item" aria-label="Excluir item" className="p-2 mr-2 text-texto-suave hover:text-vermelho-erro opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100">
        <Trash2 size={13} />
      </button>
    </div>
  )
}

export default function ListView({ items, groups, schema, view, onItemClick, onAddItem, onAddToGroup, onDeleteItem, getItemColor }) {
  const [collapsed, setCollapsed] = useState({})
  const props = cardProps(schema, view, 4)

  const rows = list => list.map(item => (
    <ListItem key={item.id} item={item} schema={schema} props={props} color={getItemColor(item)} onOpen={() => onItemClick(item)} onDelete={() => onDeleteItem(item)} />
  ))
  const add = onClick => (
    <button type="button" onClick={onClick} className="w-full text-left px-4 py-2.5 text-xs font-sans text-texto-suave hover:text-card hover:bg-white/[0.04]">+ Nova entrada</button>
  )

  return (
    <div className="h-full overflow-y-auto">
      {!view.groupBy && <>{rows(items)}{add(() => onAddItem())}</>}
      {view.groupBy && groups.map(g => (
        <section key={g.key}>
          <button
            type="button" onClick={() => setCollapsed(c => ({ ...c, [g.key]: !c[g.key] }))} aria-expanded={!collapsed[g.key]}
            className="w-full flex items-center gap-2 px-4 py-2 bg-superficie/60 border-b border-borda/30 text-left"
          >
            <span className="text-xs text-texto-suave w-3">{collapsed[g.key] ? '▶' : '▼'}</span>
            <span className="font-serif text-card text-sm font-medium">{g.label}</span>
            <span className="text-xs font-sans text-texto-suave">{g.items.length}</span>
          </button>
          {!collapsed[g.key] && <>{rows(g.items)}{add(() => onAddToGroup(g))}</>}
        </section>
      ))}
    </div>
  )
}
