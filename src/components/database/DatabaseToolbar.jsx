/**
 * DatabaseToolbar.jsx — Abas de view, filtros e propriedades
 *
 * Props:
 *   panel, onTogglePanel  — painel aberto: 'filter' | 'schema' | …
 *   extraActions          — botões adicionais
 */

import { useRef, useState } from 'react'
import {
  Plus, Settings2, Trash2, Table2, LayoutGrid, List, Columns, Calendar, AlignLeft,
  Filter, ArrowUpDown, Group, Eye, EyeOff, X,
} from 'lucide-react'
import { VIEW_TYPES, PROPERTY_TYPES } from '../../lib/constants.js'
import { OPERATORS_BY_TYPE, defaultOperator, operatorNeedsValue } from '../../lib/filters.js'
import { useDatabaseContext } from '../../contexts/DatabaseContext.jsx'
import Popover, { PopoverItem } from '../ui/Popover.jsx'
import FilterValueInput from './FilterValueInput.jsx'
import { PROP_TYPE_LABELS, CREATABLE_TYPES } from './propertyTypes.js'
import {
  RelationPropConfig, RollupPropConfig, FormulaPropConfig, UniqueIdPropConfig,
} from './AdvancedPropertyEditors.jsx'

// ─── Ícones e rótulos por tipo de view ───────────────────────────

const VIEW_META = {
  [VIEW_TYPES.TABLE]:    { icon: <Table2 size={13} />,     label: 'Tabela' },
  [VIEW_TYPES.GALLERY]:  { icon: <LayoutGrid size={13} />, label: 'Galeria' },
  [VIEW_TYPES.LIST]:     { icon: <List size={13} />,       label: 'Lista' },
  [VIEW_TYPES.BOARD]:    { icon: <Columns size={13} />,    label: 'Quadro' },
  [VIEW_TYPES.CALENDAR]: { icon: <Calendar size={13} />,   label: 'Calendário' },
  [VIEW_TYPES.TIMELINE]: { icon: <AlignLeft size={13} />,  label: 'Timeline' },
}

// ─── Aba de view: clique troca; clique na ativa abre opções ───────

function ViewTab({ view, isActive, canDelete, onSelect, onRename, onDelete }) {
  const ref = useRef(null)
  const [open, setOpen] = useState(false)
  const [name, setName] = useState(view.name)

  function close() {
    setOpen(false)
    if (name.trim() && name.trim() !== view.name) onRename(name.trim())
  }

  return (
    <>
      <button
        ref={ref} type="button" aria-pressed={isActive}
        onClick={() => { if (!isActive) onSelect(); else { setName(view.name); setOpen(o => !o) } }}
        title={isActive ? 'Clique para renomear ou excluir' : undefined}
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-t text-xs whitespace-nowrap border-b-2 transition-colors ${
          isActive ? 'bg-ouro/15 text-ouro border-ouro' : 'text-texto-suave border-transparent hover:text-card'}`}
      >
        {VIEW_META[view.type]?.icon ?? <Table2 size={13} />}
        {view.name}
      </button>
      {open && (
        <Popover anchorRef={ref} onClose={close} width={200} className="py-1">
          <input
            autoFocus value={name} onChange={e => setName(e.target.value)} aria-label="Nome da view"
            onKeyDown={e => { if (e.key === 'Enter') close() }}
            className="input-biblioteca w-[calc(100%-16px)] mx-2 my-1 py-1 text-xs"
          />
          {canDelete && (
            <PopoverItem danger onClick={() => { setOpen(false); if (window.confirm(`Excluir a view "${view.name}"? Os itens não são afetados.`)) onDelete() }}>
              <Trash2 size={12} /> Excluir view
            </PopoverItem>
          )}
        </Popover>
      )}
    </>
  )
}

function AddView({ onAdd }) {
  const ref = useRef(null)
  const [open, setOpen] = useState(false)
  return (
    <>
      <button ref={ref} type="button" onClick={() => setOpen(o => !o)} className="flex items-center gap-1 px-2 py-1.5 rounded text-xs text-texto-suave hover:text-card hover:bg-white/10">
        <Plus size={13} /> View
      </button>
      {open && (
        <Popover anchorRef={ref} onClose={() => setOpen(false)} width={170} className="py-1">
          {Object.entries(VIEW_META).map(([type, meta]) => (
            <PopoverItem key={type} onClick={() => { onAdd(meta.label, type); setOpen(false) }}>{meta.icon} {meta.label}</PopoverItem>
          ))}
        </Popover>
      )}
    </>
  )
}

function PanelButton({ icon: Icon, label, count, active, onClick }) {
  return (
    <button
      type="button" onClick={onClick} aria-expanded={active}
      className={`flex items-center gap-1 px-2 py-1.5 rounded text-xs hover:bg-white/10 transition-colors ${active || count ? 'text-ouro' : 'text-texto-suave'}`}
    >
      <Icon size={13} /> <span className="max-sm:hidden">{label}</span>
      {count > 0 && <span className="px-1 rounded bg-destaque text-card">{count}</span>}
    </button>
  )
}

// ─── DatabaseToolbar ──────────────────────────────────────────────

export default function DatabaseToolbar({ panel, onTogglePanel, extraActions }) {
  const {
    schema, views, activeView, databases, setActiveViewId,
    addView, updateView, deleteView, addProperty, updateProperty, deleteProperty,
  } = useDatabaseContext()
  const configured = (activeView?.filters?.length ?? 0) + (activeView?.sorts?.length ?? 0) + (activeView?.groupBy ? 1 : 0)
  const onUpdateView = patch => updateView(activeView.id, patch)

  return (
    <>
      <div className="flex flex-wrap items-center gap-1 px-3 pb-1 border-b border-borda bg-superficie shrink-0">
        {views.map(v => (
          <ViewTab
            key={v.id} view={v} isActive={v.id === activeView?.id} canDelete={views.length > 1}
            onSelect={() => setActiveViewId(v.id)} onRename={name => updateView(v.id, { name })} onDelete={() => deleteView(v.id)}
          />
        ))}
        <AddView onAdd={addView} />
        <div className="flex-1" />
        {extraActions}
        <PanelButton icon={Filter} label="Filtrar e ordenar" count={configured} active={panel === 'filter'} onClick={() => onTogglePanel('filter')} />
        <PanelButton icon={Settings2} label="Propriedades" active={panel === 'schema'} onClick={() => onTogglePanel('schema')} />
      </div>

      {panel === 'filter' && activeView && (
        <ViewConfigPanel view={activeView} schema={schema} onUpdateView={onUpdateView} onClose={() => onTogglePanel('filter')} />
      )}
      {panel === 'schema' && (
        <SchemaPanel
          schema={schema} activeView={activeView} availableDatabases={databases}
          onAddProperty={addProperty} onUpdateProperty={updateProperty} onDeleteProperty={deleteProperty}
          onUpdateView={onUpdateView} onClose={() => onTogglePanel('schema')}
        />
      )}
    </>
  )
}

// ─── ViewConfigPanel — filtros, ordenação, agrupamento ────────────

function ViewConfigPanel({ view, schema, onUpdateView, onClose }) {
  const [tab, setTab] = useState('filters')   // 'filters' | 'sorts' | 'group'

  const filterableProps = schema.properties.filter(p => OPERATORS_BY_TYPE[p.type])
  const sortableProps  = schema.properties
  const groupableProps = schema.properties.filter(p =>
    [
      PROPERTY_TYPES.SELECT, PROPERTY_TYPES.MULTISELECT, PROPERTY_TYPES.STATUS,
      PROPERTY_TYPES.CHECKBOX, PROPERTY_TYPES.DATE, PROPERTY_TYPES.CREATED_BY,
    ].includes(p.type)
  )

  // ─── Filtros ────────────────────────────────────────────────

  function addFilter() {
    const first = filterableProps[0]
    if (!first) return
    onUpdateView({
      filters: [...(view.filters ?? []), {
        id: crypto.randomUUID(),
        propertyId: first.id,
        operator: defaultOperator(first),
        value: '',
        conjunction: 'and',
      }],
    })
  }

  function updateFilter(id, patch) {
    onUpdateView({ filters: view.filters.map(f => f.id === id ? { ...f, ...patch } : f) })
  }

  function removeFilter(id) {
    onUpdateView({ filters: view.filters.filter(f => f.id !== id) })
  }

  // ─── Ordenação ──────────────────────────────────────────────

  function addSort() {
    const first = sortableProps[0]
    if (!first) return
    onUpdateView({
      sorts: [...(view.sorts ?? []), {
        id: crypto.randomUUID(),
        propertyId: first.id,
        direction: 'asc',
      }],
    })
  }

  function updateSort(id, patch) {
    onUpdateView({ sorts: view.sorts.map(s => s.id === id ? { ...s, ...patch } : s) })
  }

  function removeSort(id) {
    onUpdateView({ sorts: view.sorts.filter(s => s.id !== id) })
  }

  return (
    <div className="border-b px-4 py-3 flex flex-col gap-3"
         style={{ borderColor: '#5C3D1E', background: '#1C1610' }}>

      {/* Tabs internas */}
      <div className="flex items-center gap-1">
        {[
          { key: 'filters', icon: <Filter size={12} />, label: 'Filtros' },
          { key: 'sorts',   icon: <ArrowUpDown size={12} />, label: 'Ordenação' },
          { key: 'group',   icon: <Group size={12} />, label: 'Agrupar' },
        ].map(t => (
          <button key={t.key} onClick={() => setTab(t.key)}
                  className="flex items-center gap-1 px-2 py-1 rounded text-xs transition-colors"
                  style={{
                    background: tab === t.key ? 'rgba(201,168,76,0.15)' : 'transparent',
                    color: tab === t.key ? '#C9A84C' : 'var(--suave)',
                  }}>
            {t.icon} {t.label}
            {t.key === 'filters' && (view.filters?.length ?? 0) > 0 &&
              <span className="ml-1 px-1 rounded text-xs" style={{ background: '#8B4513', color: '#F5EDD6' }}>
                {view.filters.length}
              </span>
            }
          </button>
        ))}
        <div className="flex-1" />
        <button onClick={onClose} className="p-1 rounded hover:bg-white/10" style={{ color: 'var(--suave)' }}>
          <X size={14} />
        </button>
      </div>

      {/* Filtros */}
      {tab === 'filters' && (
        <div className="flex flex-col gap-2">
          {(view.filters ?? []).map((f, i) => (
            <div key={f.id} className="flex flex-wrap items-center gap-2">
              {i > 0 && (
                <select value={f.conjunction ?? 'and'}
                        onChange={e => updateFilter(f.id, { conjunction: e.target.value })}
                        className="text-xs bg-transparent border rounded px-1 py-0.5 outline-none"
                        style={{ borderColor: '#5C3D1E', color: '#C9A84C', width: 48 }}>
                  <option value="and">E</option>
                  <option value="or">OU</option>
                </select>
              )}
              <select value={f.propertyId}
                      onChange={e => {
                        const prop = schema.properties.find(p => p.id === e.target.value)
                        updateFilter(f.id, { propertyId: prop.id, operator: defaultOperator(prop), value: '' })
                      }}
                      className="text-xs bg-transparent border rounded px-2 py-1 outline-none"
                      style={{ borderColor: '#5C3D1E', color: '#F5EDD6' }}>
                {filterableProps.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              {(() => {
                const prop = schema.properties.find(p => p.id === f.propertyId)
                return (
                  <>
                    <select value={f.operator} onChange={e => updateFilter(f.id, { operator: e.target.value })} aria-label="Condição"
                            className="text-xs bg-transparent border rounded px-2 py-1 outline-none"
                            style={{ borderColor: '#5C3D1E', color: '#F5EDD6' }}>
                      {(OPERATORS_BY_TYPE[prop?.type] ?? []).map(o => <option key={o.v} value={o.v}>{o.l}</option>)}
                    </select>
                    {operatorNeedsValue(f.operator) && (
                      <FilterValueInput prop={prop} value={f.value} onChange={value => updateFilter(f.id, { value })} />
                    )}
                  </>
                )
              })()}
              <button onClick={() => removeFilter(f.id)} aria-label="Remover" className="p-1 rounded hover:bg-white/10" style={{ color: 'var(--suave)' }}>
                <X size={12} />
              </button>
            </div>
          ))}
          <button onClick={addFilter}
                  className="flex items-center gap-1 text-xs hover:bg-white/10 px-2 py-1 rounded transition-colors self-start"
                  style={{ color: '#C9A84C' }}>
            <Plus size={12} /> Adicionar filtro
          </button>
        </div>
      )}

      {/* Ordenação */}
      {tab === 'sorts' && (
        <div className="flex flex-col gap-2">
          {(view.sorts ?? []).map(s => (
            <div key={s.id} className="flex items-center gap-2">
              <select value={s.propertyId}
                      onChange={e => updateSort(s.id, { propertyId: e.target.value })}
                      className="text-xs bg-transparent border rounded px-2 py-1 outline-none"
                      style={{ borderColor: '#5C3D1E', color: '#F5EDD6' }}>
                {sortableProps.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <select value={s.direction}
                      onChange={e => updateSort(s.id, { direction: e.target.value })}
                      className="text-xs bg-transparent border rounded px-2 py-1 outline-none"
                      style={{ borderColor: '#5C3D1E', color: '#F5EDD6' }}>
                <option value="asc">Crescente</option>
                <option value="desc">Decrescente</option>
              </select>
              <button onClick={() => removeSort(s.id)} aria-label="Remover" className="p-1 rounded hover:bg-white/10" style={{ color: 'var(--suave)' }}>
                <X size={12} />
              </button>
            </div>
          ))}
          <button onClick={addSort}
                  className="flex items-center gap-1 text-xs hover:bg-white/10 px-2 py-1 rounded transition-colors self-start"
                  style={{ color: '#C9A84C' }}>
            <Plus size={12} /> Adicionar ordenação
          </button>
        </div>
      )}

      {/* Agrupamento */}
      {tab === 'group' && (
        <div className="flex items-center gap-2">
          <span className="text-xs" style={{ color: 'var(--suave)' }}>Agrupar por:</span>
          <select
            value={view.groupBy ?? ''}
            onChange={e => onUpdateView({ groupBy: e.target.value || null })}
            className="text-xs bg-transparent border rounded px-2 py-1 outline-none"
            style={{ borderColor: '#5C3D1E', color: '#F5EDD6' }}>
            <option value="">— Nenhum —</option>
            {groupableProps.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
      )}
    </div>
  )
}

// ─── SchemaPanel — lista e edita propriedades ─────────────────────

const NEEDS_SETUP = new Set([
  PROPERTY_TYPES.RELATION, PROPERTY_TYPES.ROLLUP, PROPERTY_TYPES.FORMULA,
  PROPERTY_TYPES.SELECT, PROPERTY_TYPES.MULTISELECT, PROPERTY_TYPES.UNIQUE_ID,
])

function SchemaPanel({
  schema,
  onAddProperty, onUpdateProperty, onDeleteProperty,
  activeView, onUpdateView,
  onClose, availableDatabases,
}) {
  const [editingPropId, setEditingPropId] = useState(null)
  const [showAddProp, setShowAddProp] = useState(false)
  const [newPropName, setNewPropName] = useState('')
  const [newPropType, setNewPropType] = useState(PROPERTY_TYPES.TEXT)

  function handleAdd() {
    const prop = onAddProperty(newPropName.trim() || PROP_TYPE_LABELS[newPropType].label, newPropType)
    // Estes tipos só funcionam depois de configurados
    if (NEEDS_SETUP.has(newPropType)) setEditingPropId(prop.id)
    setNewPropName('')
    setShowAddProp(false)
  }

  const editingProp = schema.properties.find(p => p.id === editingPropId)

  return (
    <div className="border-b px-4 py-3 flex flex-col gap-3"
         style={{ borderColor: '#5C3D1E', background: '#1C1610' }}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold" style={{ color: 'var(--suave)' }}>PROPRIEDADES</span>
        <button onClick={onClose} className="p-1 rounded hover:bg-white/10" style={{ color: 'var(--suave)' }}>
          <X size={14} />
        </button>
      </div>

      {/* Lista de propriedades */}
      <div className="flex flex-col gap-1 max-h-[38vh] overflow-y-auto">
        {schema.properties.map(prop => {
          const meta    = PROP_TYPE_LABELS[prop.type] ?? { icon: '•', label: prop.type }
          const isTitle = prop.type === PROPERTY_TYPES.TITLE
          const hidden  = activeView?.hiddenProperties?.includes(prop.id)
          const isEditing = editingPropId === prop.id

          return (
            <div key={prop.id}>
              <div className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-white/5 transition-colors">
                <span className="text-xs w-5 text-center flex-shrink-0">{meta.icon}</span>
                <span className="text-xs flex-1 truncate" style={{ color: '#F5EDD6' }}>{prop.name}</span>
                <span className="text-xs" style={{ color: 'var(--apagado)' }}>{meta.label}</span>

                {/* Ocultar/mostrar na view */}
                {activeView && !isTitle && (
                  <button
                    onClick={() => {
                      const current = activeView.hiddenProperties ?? []
                      onUpdateView({
                        hiddenProperties: hidden
                          ? current.filter(id => id !== prop.id)
                          : [...current, prop.id],
                      })
                    }}
                    className="p-1 rounded hover:bg-white/10 transition-colors"
                    style={{ color: hidden ? 'var(--apagado)' : 'var(--suave)' }}
                    title={hidden ? 'Mostrar propriedade' : 'Ocultar propriedade'}>
                    {hidden ? <EyeOff size={12} /> : <Eye size={12} />}
                  </button>
                )}

                {/* Editar */}
                  <button title="Configurar" aria-label={`Configurar ${prop.name}`}
                    onClick={() => setEditingPropId(isEditing ? null : prop.id)}
                    className="p-1 rounded hover:bg-white/10 transition-colors"
                    style={{ color: isEditing ? '#C9A84C' : 'var(--suave)' }}>
                    <Settings2 size={12} />
                  </button>

                {/* Deletar */}
                {!isTitle && (
                  <button title="Excluir" aria-label={`Excluir ${prop.name}`} onClick={() => { if (window.confirm(`Excluir a propriedade "${prop.name}"? Os valores dela deixam de aparecer em todos os itens.`)) onDeleteProperty(prop.id) }}
                          className="p-1 rounded hover:bg-white/10 transition-colors"
                          style={{ color: 'var(--suave)' }}>
                    <Trash2 size={12} />
                  </button>
                )}
              </div>

              {/* Painel de edição da prop (expandido inline) */}
              {isEditing && editingProp && (
                <PropEditPanel
                  prop={editingProp}
                  schema={schema}
                  availableDatabases={availableDatabases}
                  onChange={patch => onUpdateProperty(editingProp.id, patch)}
                />
              )}
            </div>
          )
        })}
      </div>

      {/* Adicionar propriedade */}
      {showAddProp ? (
        <div className="flex flex-col gap-2 border rounded p-2" style={{ borderColor: '#5C3D1E' }}>
          <input
            autoFocus value={newPropName} onChange={e => setNewPropName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleAdd() }}
            placeholder="Nome da propriedade"
            className="input-biblioteca text-xs py-1"
            style={{ color: '#F5EDD6' }}
          />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 max-h-40 overflow-y-auto">
            {CREATABLE_TYPES.map(type => {
              const m = PROP_TYPE_LABELS[type] ?? { icon: '•', label: type }
              return (
                <button key={type} onClick={() => setNewPropType(type)}
                        className="flex items-center gap-1 px-1.5 py-1 rounded text-xs transition-colors"
                        style={{
                          background: newPropType === type ? 'rgba(201,168,76,0.2)' : 'transparent',
                          color: newPropType === type ? '#C9A84C' : 'var(--suave)',
                          border: newPropType === type ? '1px solid rgba(201,168,76,0.4)' : '1px solid transparent',
                        }}>
                  {m.icon} {m.label}
                </button>
              )
            })}
          </div>
          <div className="flex gap-1">
            <button onClick={handleAdd}
                    className="flex-1 py-1 rounded text-xs font-serif"
                    style={{ background: '#8B4513', color: '#F5EDD6' }}>
              Adicionar
            </button>
            <button onClick={() => setShowAddProp(false)}
                    className="px-3 py-1 rounded text-xs hover:bg-white/10"
                    style={{ color: 'var(--suave)' }}>
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <button onClick={() => setShowAddProp(true)}
                className="flex items-center gap-1 text-xs px-2 py-1.5 rounded hover:bg-white/10 transition-colors self-start"
                style={{ color: '#C9A84C' }}>
          <Plus size={12} /> Adicionar propriedade
        </button>
      )}
    </div>
  )
}

// ─── PropEditPanel — configurações avançadas de propriedade ───────

function PropEditPanel({ prop, schema, availableDatabases, onChange }) {
  const [name, setName] = useState(prop.name)

  return (
    <div className="ml-4 mb-2 rounded-lg border p-3 flex flex-col gap-2"
         style={{ borderColor: '#5C3D1E', background: 'rgba(92,61,30,0.1)' }}>
      {/* Renomear */}
      <div className="flex items-center gap-2">
        <input
          value={name}
          onChange={e => setName(e.target.value)}
          onBlur={() => { if (name.trim() && name !== prop.name) onChange({ name: name.trim() }) }}
          onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
          aria-label="Nome da propriedade"
          className="flex-1 text-xs bg-transparent border-b outline-none"
          style={{ borderColor: '#5C3D1E', color: '#F5EDD6' }}
        />
      </div>

      {/* Configurações específicas por tipo (Fase 4) */}
      {prop.type === PROPERTY_TYPES.RELATION && (
        <RelationPropConfig
          prop={prop} schema={schema} availableDatabases={availableDatabases}
          onChange={onChange}
        />
      )}
      {prop.type === PROPERTY_TYPES.ROLLUP && (
        <RollupPropConfig
          prop={prop} schema={schema}
          availableDatabases={availableDatabases}
          onChange={onChange}
        />
      )}
      {prop.type === PROPERTY_TYPES.FORMULA && (
        <FormulaPropConfig prop={prop} schema={schema} onChange={onChange} />
      )}
      {prop.type === PROPERTY_TYPES.UNIQUE_ID && (
        <UniqueIdPropConfig prop={prop} onChange={onChange} />
      )}

      {/* Opções de select / multiselect */}
      {[PROPERTY_TYPES.SELECT, PROPERTY_TYPES.MULTISELECT, PROPERTY_TYPES.STATUS].includes(prop.type) && (
        <SelectOptionsEditor prop={prop} onChange={onChange} />
      )}

      {/* Formato de número */}
      {prop.type === PROPERTY_TYPES.NUMBER && (
        <div className="flex items-center gap-2">
          <span className="text-xs" style={{ color: 'var(--suave)' }}>Formato:</span>
          <select value={prop.format ?? 'number'}
                  onChange={e => onChange({ format: e.target.value })}
                  className="text-xs bg-transparent border rounded px-2 py-0.5 outline-none"
                  style={{ borderColor: '#5C3D1E', color: '#F5EDD6' }}>
            <option value="number">Padrão</option>
            <option value="currency">Moeda (R$)</option>
            <option value="percent">Porcentagem (%)</option>
            <option value="scientific">Notação científica</option>
          </select>
        </div>
      )}
    </div>
  )
}

// ─── SelectOptionsEditor ──────────────────────────────────────────

function SelectOptionsEditor({ prop, onChange }) {
  const [newOpt, setNewOpt] = useState('')

  const COLORS = ['azul','verde','vermelho','laranja','amarelo','roxo','rosa','marrom','cinza']

  function addOption() {
    if (!newOpt.trim()) return
    const opt = { id: crypto.randomUUID(), name: newOpt.trim(), color: COLORS[(prop.options ?? []).length % COLORS.length] }
    onChange({ options: [...(prop.options ?? []), opt] })
    setNewOpt('')
  }

  function removeOption(id) {
    onChange({ options: prop.options.filter(o => o.id !== id) })
  }

  function updateOption(id, patch) {
    onChange({ options: prop.options.map(o => o.id === id ? { ...o, ...patch } : o) })
  }

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs" style={{ color: 'var(--suave)' }}>Opções:</span>
      {(prop.options ?? []).map(opt => (
        <div key={opt.id} className="flex items-center gap-1.5">
          <select value={opt.color}
                  onChange={e => updateOption(opt.id, { color: e.target.value })}
                  className="text-xs bg-transparent border rounded px-1 py-0.5 outline-none w-20"
                  style={{ borderColor: '#5C3D1E', color: '#F5EDD6' }}>
            {COLORS.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          <input value={opt.name}
                 onChange={e => updateOption(opt.id, { name: e.target.value })}
                 className="flex-1 text-xs bg-transparent border-b outline-none"
                 style={{ borderColor: '#5C3D1E', color: '#F5EDD6' }} />
          <button onClick={() => removeOption(opt.id)} style={{ color: 'var(--suave)' }}>
            <X size={11} />
          </button>
        </div>
      ))}
      <div className="flex gap-1 mt-1">
        <input value={newOpt} onChange={e => setNewOpt(e.target.value)}
               onKeyDown={e => { if (e.key === 'Enter') addOption() }}
               placeholder="Nova opção…"
               className="flex-1 text-xs bg-transparent border-b outline-none"
               style={{ borderColor: '#5C3D1E', color: '#F5EDD6' }} />
        <button onClick={addOption} style={{ color: '#C9A84C' }}><Plus size={12} /></button>
      </div>
    </div>
  )
}
