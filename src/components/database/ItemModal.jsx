/**
 * ItemModal.jsx — Janela de um item: propriedades e conteúdo
 *
 * As mudanças vão direto para o DatabaseContext, que grava em seguida;
 * fechar a janela nunca perde nada. O conteúdo usa o mesmo BlockEditor
 * das páginas.
 */

import { useMemo, useState } from 'react'
import { X, Trash2, ChevronDown, ChevronRight, Maximize2, Minimize2, Layers } from 'lucide-react'
import { createTemplate, getItemTitle } from '../../lib/database.js'
import { createBlock, normalizeBlocks, blocksToText } from '../../lib/blocks.js'
import { READONLY_TYPES } from '../../lib/propValue.js'
import { formatDateBR } from '../../lib/dates.js'
import { PROP_TYPE_LABELS } from './propertyTypes.js'
import PropertyCell from './PropertyCell.jsx'
import BlockEditor from '../editor/BlockEditor.jsx'
import Modal from '../ui/Modal.jsx'
import { useToast } from '../ui/Toast.jsx'

function PropRow({ prop, children }) {
  return (
    <div className="flex items-start gap-3 min-h-[30px]">
      <div className="flex items-center gap-1.5 w-36 max-sm:w-28 shrink-0 pt-1" title={prop.name}>
        <span className="text-xs w-5 text-center">{PROP_TYPE_LABELS[prop.type]?.icon ?? '•'}</span>
        <span className="text-xs font-sans truncate text-texto-suave">{prop.name}</span>
      </div>
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  )
}

function HeaderButton({ icon: Icon, label, danger, ...props }) {
  return (
    <button type="button" title={label} aria-label={label} {...props} className={`p-1.5 rounded transition-colors hover:bg-black/10 ${danger ? 'text-[#b03a2e]' : 'text-texto-suave'}`}>
      <Icon size={15} />
    </button>
  )
}

export default function ItemModal({ item, schema, relatedData, saving, onUpdateProp, onUpdateBlocks, onSaveTemplate, onDelete, onClose }) {
  const toast = useToast()
  const [propsOpen, setPropsOpen]   = useState(true)
  const [expanded, setExpanded]     = useState(false)
  const [confirming, setConfirming] = useState(false)

  // Itens sem conteúdo ganham um parágrafo em memória; só grava ao escrever
  const starter = useMemo(() => [createBlock()], [])
  const blocks  = useMemo(() => (item.blocks?.length ? normalizeBlocks(item.blocks) : starter), [item.blocks, starter])

  const editable = schema.properties.filter(p => !READONLY_TYPES.includes(p.type))
  const computed = schema.properties.filter(p => READONLY_TYPES.includes(p.type))

  function saveTemplate() {
    const defaults = Object.fromEntries(editable
      .filter(p => p.type !== 'title' && item.properties[p.id])
      .map(p => [p.id, item.properties[p.id]]))
    onSaveTemplate(createTemplate(getItemTitle(item, schema.properties), defaults, blocksToText(blocks).trim() ? blocks : []))
    toast.success('Modelo salvo nesta estante.')
  }

  return (
    <Modal onClose={onClose}>
      <div
        className={`papel bg-card w-full rounded-xl shadow-2xl overflow-hidden flex flex-col border-2 border-borda ${expanded ? 'h-full max-w-5xl' : 'max-w-[720px] max-h-[86vh]'}`}
      >
        <div className="flex items-center justify-between gap-2 px-5 py-3 border-b border-ouro bg-card-hover shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-lg">{schema.icon ?? '🗂️'}</span>
            <span className="font-serif text-base truncate text-texto">{getItemTitle(item, schema.properties)}</span>
            {saving && <span className="text-xs font-sans text-texto-suave shrink-0">Salvando…</span>}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {confirming
              ? (
                <>
                  <button type="button" autoFocus onClick={onDelete} className="text-xs font-sans px-2 py-1 rounded bg-vermelho text-white">Mover para a lixeira</button>
                  <button type="button" onClick={() => setConfirming(false)} className="text-xs font-sans px-2 py-1 text-texto-suave">Cancelar</button>
                </>
              )
              : (
                <>
                  <HeaderButton icon={Layers} label="Salvar como modelo" onClick={saveTemplate} />
                  <HeaderButton icon={expanded ? Minimize2 : Maximize2} label={expanded ? 'Reduzir' : 'Ampliar'} onClick={() => setExpanded(e => !e)} />
                  <HeaderButton icon={Trash2} label="Excluir item" onClick={() => setConfirming(true)} />
                </>
              )}
            <HeaderButton icon={X} label="Fechar" onClick={onClose} />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          <div className="border-b border-ouro/60">
            <button type="button" onClick={() => setPropsOpen(o => !o)} aria-expanded={propsOpen} className="w-full flex items-center gap-2 px-5 py-2.5 text-destaque hover:bg-black/5">
              {propsOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              <span className="text-xs font-sans font-semibold tracking-wide">PROPRIEDADES</span>
            </button>
            {propsOpen && (
              <div className="px-5 pb-4 flex flex-col gap-2">
                {editable.map(p => (
                  <PropRow key={p.id} prop={p}>
                    <PropertyCell item={item} prop={p} relatedData={relatedData} onChange={v => onUpdateProp(p.id, v)} />
                  </PropRow>
                ))}
                {computed.length > 0 && <p className="pt-1 text-[11px] font-sans tracking-wide text-texto-suave">CALCULADAS E AUTOMÁTICAS</p>}
                {computed.map(p => <PropRow key={p.id} prop={p}><PropertyCell item={item} prop={p} relatedData={relatedData} /></PropRow>)}
              </div>
            )}
          </div>

          <div className="px-14 max-sm:px-11 py-5">
            <BlockEditor blocks={blocks} onChange={onUpdateBlocks} />
          </div>
        </div>

        <div className="flex items-center justify-between px-5 py-2.5 border-t border-ouro bg-card-hover shrink-0">
          <span className="text-xs font-sans text-texto-suave">{item.createdAt ? `Criado em ${formatDateBR(item.createdAt)}` : ''}</span>
          <button type="button" onClick={onClose} className="btn-primario py-1.5">Concluído</button>
        </div>
      </div>
    </Modal>
  )
}
