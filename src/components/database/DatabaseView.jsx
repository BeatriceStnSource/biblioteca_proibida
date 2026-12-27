/**
 * DatabaseView.jsx — Tela de uma estante
 *
 * Cabeçalho, abas de view, painéis de configuração, a view ativa e a janela
 * do item. Todas as views recebem as mesmas props (sharedProps).
 */

import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Loader2, Paintbrush, Layers, Download, Plus, X } from 'lucide-react'
import { useDatabaseContext } from '../../contexts/DatabaseContext.jsx'
import { useShell } from '../../contexts/ShellContext.js'
import { VIEW_TYPES } from '../../lib/constants.js'
import { groupDefaults } from '../../lib/database.js'
import { exportDatabaseAsCSV } from '../../lib/importExport.js'

import TableView     from './views/TableView.jsx'
import GalleryView   from './views/GalleryView.jsx'
import ListView      from './views/ListView.jsx'
import BoardView     from './views/BoardView.jsx'
import CalendarView  from './views/CalendarView.jsx'
import TimelineView  from './views/TimelineView.jsx'

import DatabaseToolbar        from './DatabaseToolbar.jsx'
import ConditionalColorEditor from './ConditionalColorEditor.jsx'
import TemplateManager        from './TemplateManager.jsx'
import ItemModal              from './ItemModal.jsx'

const VIEWS = {
  [VIEW_TYPES.TABLE]: TableView, [VIEW_TYPES.GALLERY]: GalleryView, [VIEW_TYPES.LIST]: ListView,
  [VIEW_TYPES.BOARD]: BoardView, [VIEW_TYPES.CALENDAR]: CalendarView, [VIEW_TYPES.TIMELINE]: TimelineView,
}

function IconAction({ icon: Icon, label, active, onClick }) {
  return (
    <button
      type="button" onClick={onClick} title={label} aria-label={label} aria-pressed={active}
      className={`p-1.5 rounded hover:bg-white/10 transition-colors ${active ? 'text-ouro' : 'text-texto-suave'}`}
    ><Icon size={15} /></button>
  )
}

export default function DatabaseView() {
  const db = useDatabaseContext()
  const { schema, activeView, items, filteredItems, groupedItems } = db
  const { setCsvTarget } = useShell()

  const [params, setParams] = useSearchParams()
  const [openId, setOpenId] = useState(params.get('item'))
  const [panel, setPanel]   = useState(null)   // 'filter' | 'schema' | 'colors' | 'templates' | null
  const togglePanel = name => setPanel(p => (p === name ? null : name))

  // Item vindo da busca: ?item=ID
  const requested = params.get('item')
  useEffect(() => {
    if (!requested) return
    setOpenId(requested)
    setParams({}, { replace: true })
  }, [requested, setParams])

  // Habilita "Importar CSV" para esta estante
  const { importItems } = db
  useEffect(() => {
    setCsvTarget({ schema, onImport: importItems })
    return () => setCsvTarget(null)
  }, [schema, importItems, setCsvTarget])

  async function createItem(cells = {}, blocks = [], open = true) {
    const item = await db.addItem(cells, blocks)
    if (open) setOpenId(item.id)
  }

  function confirmDelete(item) {
    if (window.confirm('Mover este item para a lixeira do Google Drive?')) db.deleteItem(item.id)
  }

  const groupProp  = schema.properties.find(p => p.id === activeView?.groupBy)
  const activeItem = openId && items.find(i => i.id === openId)

  const sharedProps = {
    items:         filteredItems,
    groups:        groupedItems,
    schema,
    view:          activeView,
    relatedData:   db.relatedData,
    onItemClick:   item => setOpenId(item.id),
    onAddItem:     createItem,
    onAddToGroup:  (group, open) => createItem(groupDefaults(groupProp, group.key), [], open),
    onUpdateProp:  (itemId, propId, value) => db.updateItem(itemId, { properties: { [propId]: value } }),
    onDeleteItem:  confirmDelete,
    onUpdateView:  patch => db.updateView(activeView.id, patch),
    getItemColor:  db.getItemColor,
  }

  const View = VIEWS[activeView?.type] ?? TableView

  return (
    <div className="flex flex-col h-full bg-fundo">
      <header className="flex items-center gap-2 px-4 pt-3 pb-2 bg-superficie">
        <input
          value={schema.icon ?? ''} aria-label="Ícone da estante" maxLength={8}
          onChange={e => db.updateSchema(s => ({ ...s, icon: e.target.value }))}
          onBlur={e => { if (!e.target.value.trim()) db.updateSchema(s => ({ ...s, icon: '🗂️' })) }}
          className="w-9 text-2xl bg-transparent outline-none text-center rounded hover:bg-white/5"
        />
        <input
          value={schema.title} aria-label="Nome da estante" placeholder="Sem título"
          onChange={e => db.updateSchema(s => ({ ...s, title: e.target.value }))}
          className="flex-1 min-w-0 font-serif text-lg font-semibold text-card bg-transparent outline-none rounded px-1 hover:bg-white/5 focus:bg-white/5"
        />
        <span className="text-xs font-sans text-texto-suave shrink-0" data-testid="db-status" aria-live="polite">
          {db.saving ? 'Salvando…' : `${filteredItems.length === items.length ? '' : `${filteredItems.length} de `}${items.length} ${items.length === 1 ? 'item' : 'itens'}`}
        </span>
        <button type="button" onClick={() => createItem()} className="btn-primario flex items-center gap-1 px-3 py-1.5 text-xs shrink-0">
          <Plus size={13} /> Novo item
        </button>
      </header>

      <DatabaseToolbar
        panel={panel}
        onTogglePanel={togglePanel}
        extraActions={
          <>
            <IconAction icon={Paintbrush} label="Coloração condicional" active={panel === 'colors'} onClick={() => togglePanel('colors')} />
            <IconAction icon={Layers} label="Modelos de item" active={panel === 'templates'} onClick={() => togglePanel('templates')} />
            <IconAction icon={Download} label="Exportar CSV" onClick={() => exportDatabaseAsCSV(schema, filteredItems)} />
          </>
        }
      />

      {(panel === 'colors' || panel === 'templates') && (
        <div className="relative border-b border-borda p-4 max-h-[45vh] overflow-y-auto shrink-0">
          <button type="button" onClick={() => setPanel(null)} title="Fechar" aria-label="Fechar painel" className="absolute top-3 right-3 p-1 rounded text-texto-suave hover:bg-white/10"><X size={14} /></button>
          <div className="max-w-xl">
            {panel === 'colors' && (
              <ConditionalColorEditor
                rules={activeView?.conditionalColors ?? []} schema={schema}
                onChange={rules => db.updateView(activeView.id, { conditionalColors: rules })}
              />
            )}
            {panel === 'templates' && (
              <TemplateManager
                templates={schema.templates ?? []} schema={schema}
                onChange={templates => db.updateSchema(s => ({ ...s, templates }))}
                onApply={tpl => { setPanel(null); createItem(tpl.defaultProperties, tpl.blocks) }}
              />
            )}
          </div>
        </div>
      )}

      <div className="flex-1 min-h-0">
        {db.loading
          ? (
            <div className="flex items-center justify-center h-64 gap-3 text-texto-suave" role="status">
              <Loader2 size={24} className="animate-spin" /> <span className="font-serif">Carregando itens…</span>
            </div>
          )
          : db.error
            ? <p className="p-10 text-center font-serif text-card">{db.error}</p>
            : <View key={activeView?.id} {...sharedProps} />}
      </div>

      {activeItem && (
        <ItemModal
          key={activeItem.id}
          item={activeItem} schema={schema} relatedData={db.relatedData} saving={db.saving}
          onUpdateProp={(propId, value) => db.updateItem(activeItem.id, { properties: { [propId]: value } })}
          onUpdateBlocks={blocks => db.updateItem(activeItem.id, { blocks })}
          onSaveTemplate={tpl => db.updateSchema(s => ({ ...s, templates: [...(s.templates ?? []), tpl] }))}
          onDelete={() => { setOpenId(null); db.deleteItem(activeItem.id) }}
          onClose={() => setOpenId(null)}
        />
      )}
    </div>
  )
}
