/**
 * TableView.jsx — Tabela com edição na célula
 *
 * Larguras de coluna e cálculos do rodapé ficam gravados na view.
 */

import React, { useRef, useState } from 'react'
import { Maximize2, Trash2, Plus } from 'lucide-react'
import { useDatabaseContext } from '../../../contexts/DatabaseContext.jsx'
import { PROPERTY_TYPES as P, TAG_COLORS } from '../../../lib/constants.js'
import { calcFooter } from '../../../lib/database.js'
import PropertyCell from '../PropertyCell.jsx'
import Popover, { PopoverItem } from '../../ui/Popover.jsx'
import { PROP_TYPE_LABELS, CREATABLE_TYPES } from '../propertyTypes.js'

const widthOf = (view, prop) => view.colWidths?.[prop.id] ?? (prop.type === P.TITLE ? 260 : 170)

// ─── Cabeçalho de coluna ──────────────────────────────────────────

function ColHeader({ prop, view, width, onResize, onResized, onUpdateView }) {
  const { updateProperty, deleteProperty } = useDatabaseContext()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState(prop.name)
  const ref = useRef(null)
  const isTitle = prop.type === P.TITLE

  function close() {
    setOpen(false)
    if (name.trim() && name.trim() !== prop.name) updateProperty(prop.id, { name: name.trim() })
  }

  function startResize(e) {
    e.preventDefault()
    const x0 = e.clientX
    let w = width
    const move = ev => { w = Math.max(80, width + ev.clientX - x0); onResize(prop.id, w) }
    const up = () => {
      document.removeEventListener('pointermove', move)
      document.removeEventListener('pointerup', up)
      onResized(prop.id, w)
    }
    document.addEventListener('pointermove', move)
    document.addEventListener('pointerup', up)
  }

  const sort = direction => {
    onUpdateView({ sorts: [{ id: crypto.randomUUID(), propertyId: prop.id, direction }] })
    close()
  }

  return (
    <th className="relative border-r border-borda/40 p-0 text-left font-normal select-none">
      <button
        ref={ref} type="button" onClick={() => { setName(prop.name); setOpen(o => !o) }}
        className="w-full flex items-center gap-1.5 px-3 py-2 text-xs font-sans text-texto-suave hover:text-card transition-colors"
      >
        <span className="text-[11px]">{PROP_TYPE_LABELS[prop.type]?.icon ?? '•'}</span>
        <span className="truncate">{prop.name}</span>
      </button>
      {open && (
        <Popover anchorRef={ref} onClose={close} width={200} className="py-1">
          <input
            value={name} onChange={e => setName(e.target.value)} aria-label="Nome da coluna"
            onKeyDown={e => { if (e.key === 'Enter') close() }}
            className="input-biblioteca w-[calc(100%-16px)] mx-2 my-1 py-1 text-xs"
          />
          <PopoverItem onClick={() => sort('asc')}>↑ Ordenar crescente</PopoverItem>
          <PopoverItem onClick={() => sort('desc')}>↓ Ordenar decrescente</PopoverItem>
          {!isTitle && <PopoverItem onClick={() => { onUpdateView({ hiddenProperties: [...(view.hiddenProperties ?? []), prop.id] }); close() }}>Ocultar nesta view</PopoverItem>}
          {!isTitle && (
            <PopoverItem danger onClick={() => {
              setOpen(false)
              if (window.confirm(`Excluir a propriedade "${prop.name}"? Os valores dela deixam de aparecer em todos os itens.`)) deleteProperty(prop.id)
            }}>Excluir propriedade</PopoverItem>
          )}
        </Popover>
      )}
      <div onPointerDown={startResize} className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-ouro/60 z-10 touch-none" />
    </th>
  )
}

function AddColumn() {
  const { addProperty } = useDatabaseContext()
  const ref = useRef(null)
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')

  function add(type) {
    addProperty(name.trim() || PROP_TYPE_LABELS[type].label, type)
    setName('')
    setOpen(false)
  }

  return (
    <th className="p-0 text-left font-normal">
      <button ref={ref} type="button" onClick={() => setOpen(o => !o)} className="flex items-center gap-1 px-3 py-2 text-xs font-sans text-texto-suave hover:text-card whitespace-nowrap">
        <Plus size={12} /> Coluna
      </button>
      {open && (
        <Popover anchorRef={ref} onClose={() => setOpen(false)} width={220} className="py-1">
          <input autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="Nome (opcional)" className="input-biblioteca w-[calc(100%-16px)] mx-2 my-1 py-1 text-xs" />
          <div className="max-h-64 overflow-y-auto">
            {CREATABLE_TYPES.map(t => (
              <PopoverItem key={t} onClick={() => add(t)}><span className="w-5 text-center">{PROP_TYPE_LABELS[t].icon}</span> {PROP_TYPE_LABELS[t].label}</PopoverItem>
            ))}
          </div>
        </Popover>
      )}
    </th>
  )
}

// ─── Linha ────────────────────────────────────────────────────────

function ItemRow({ item, props, relatedData, color, onOpen, onDelete, onUpdateProp }) {
  return (
    <tr className="border-b border-borda/30 hover:bg-white/[0.03] group/row" style={color ? { background: color.bg, boxShadow: `inset 3px 0 0 ${color.border}` } : undefined}>
      {props.map((prop, i) => (
        <td key={prop.id} className="border-r border-borda/30 px-1 py-1 align-top relative overflow-hidden">
          <PropertyCell item={item} prop={prop} relatedData={relatedData} onChange={v => onUpdateProp(item.id, prop.id, v)} />
          {i === 0 && (
            <button
              type="button" onClick={onOpen}
              className="absolute right-1 top-1 flex items-center gap-1 px-1.5 py-1 rounded bg-superficie border border-borda text-[11px] font-sans text-card opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100"
            ><Maximize2 size={10} /> Abrir</button>
          )}
        </td>
      ))}
      <td className="px-2 align-top pt-2">
        <button type="button" onClick={onDelete} title="Excluir item" aria-label="Excluir item" className="text-texto-suave hover:text-vermelho-erro opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100">
          <Trash2 size={13} />
        </button>
      </td>
    </tr>
  )
}

// ─── Rodapé ───────────────────────────────────────────────────────

const CALCS = [
  ['', 'Calcular…'], ['count_all', 'Total de linhas'], ['count', 'Preenchidas'], ['count_empty', 'Vazias'], ['count_unique', 'Únicas'],
]
const NUMERIC_CALCS = [['sum', 'Soma'], ['avg', 'Média'], ['min', 'Mínimo'], ['max', 'Máximo']]

function FooterCell({ prop, items, calc, onChange }) {
  const options = [
    ...CALCS,
    ...([P.NUMBER, P.FORMULA, P.ROLLUP].includes(prop.type) ? NUMERIC_CALCS : []),
    ...(prop.type === P.CHECKBOX ? [['percent_checked', '% marcados']] : []),
  ]
  return (
    <td className="border-r border-borda/30 px-2 py-1">
      <select
        value={calc} onChange={e => onChange(e.target.value)} aria-label={`Cálculo de ${prop.name}`}
        className="w-full bg-transparent text-xs font-sans text-texto-suave cursor-pointer outline-none"
      >
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      {calc && <div className="text-xs font-sans text-ouro font-medium px-1">{calcFooter(items, prop, calc)}</div>}
    </td>
  )
}

// ─── TableView ────────────────────────────────────────────────────

export default function TableView({
  items, groups, schema, view, relatedData, onItemClick, onAddItem, onAddToGroup, onUpdateProp, onDeleteItem, onUpdateView, getItemColor,
}) {
  const [resizing, setResizing] = useState({})
  const props = schema.properties.filter(p => !(view.hiddenProperties ?? []).includes(p.id))
  const width = p => resizing[p.id] ?? widthOf(view, p)

  const rows = list => list.map(item => (
    <ItemRow
      key={item.id} item={item} props={props} relatedData={relatedData} color={getItemColor(item)}
      onOpen={() => onItemClick(item)} onDelete={() => onDeleteItem(item)} onUpdateProp={onUpdateProp}
    />
  ))

  const newRow = onClick => (
    <tr>
      <td colSpan={props.length + 1} className="p-0">
        <button type="button" onClick={onClick} className="w-full text-left px-3 py-2 text-xs font-sans text-texto-suave hover:text-card hover:bg-white/[0.03]">+ Nova entrada</button>
      </td>
    </tr>
  )

  return (
    <div className="h-full overflow-auto">
      <table className="border-collapse font-sans text-sm table-fixed" style={{ width: props.reduce((s, p) => s + width(p), 110) }}>
        <colgroup>
          {props.map(p => <col key={p.id} style={{ width: width(p) }} />)}
          <col style={{ width: 110 }} />
        </colgroup>
        <thead className="sticky top-0 z-10 bg-superficie">
          <tr className="border-b border-borda">
            {props.map(p => (
              <ColHeader
                key={p.id} prop={p} view={view} width={width(p)} onUpdateView={onUpdateView}
                onResize={(id, w) => setResizing({ [id]: w })}
                onResized={(id, w) => { setResizing({}); onUpdateView({ colWidths: { ...view.colWidths, [id]: w } }) }}
              />
            ))}
            <AddColumn />
          </tr>
        </thead>

        <tbody>
          {!view.groupBy && rows(items)}
          {!view.groupBy && newRow(() => onAddItem({}, [], false))}
          {view.groupBy && groups.map(group => (
            <React.Fragment key={group.key}>
              <tr className="bg-superficie/60">
                <td colSpan={props.length + 1} className="px-3 py-2">
                  <span className="flex items-center gap-2">
                    {group.color && <span className="w-2 h-2 rounded-full" style={{ backgroundColor: (TAG_COLORS[group.color] ?? TAG_COLORS.default).text }} />}
                    <span className="font-serif text-card font-medium">{group.label}</span>
                    <span className="text-xs text-texto-suave">{group.items.length}</span>
                  </span>
                </td>
              </tr>
              {rows(group.items)}
              {newRow(() => onAddToGroup(group, false))}
            </React.Fragment>
          ))}
        </tbody>

        <tfoot>
          <tr className="border-t border-borda">
            {props.map(p => (
              <FooterCell
                key={p.id} prop={p} items={items} calc={view.footer?.[p.id] ?? ''}
                onChange={c => onUpdateView({ footer: { ...view.footer, [p.id]: c } })}
              />
            ))}
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  )
}
