/**
 * GalleryView.jsx — Cartões com capa, no estilo livros na estante
 *
 * Capa: primeira propriedade do tipo Imagem, ou uma URL com "capa" no nome.
 */

import React from 'react'
import { Trash2 } from 'lucide-react'
import { PROPERTY_TYPES as P } from '../../../lib/constants.js'
import { getItemTitle, getPropValue } from '../../../lib/database.js'
import { useDriveSrc } from '../../../hooks/useDriveSrc.js'
import PropValue, { cardProps } from './PropValue.jsx'

const SIZES = {
  small:  { label: 'Pequeno', min: 140, cover: 'h-24' },
  medium: { label: 'Médio',   min: 190, cover: 'h-36' },
  large:  { label: 'Grande',  min: 270, cover: 'h-52' },
}

function GalleryCard({ item, schema, props, coverProp, size, color, onOpen, onDelete }) {
  const cover = coverProp && getPropValue(item, coverProp)
  const src   = useDriveSrc(typeof cover === 'object' ? cover?.url : cover)
  return (
    <div className="relative rounded-lg overflow-hidden border border-borda/50 hover:border-ouro transition-colors group/card shadow-livro bg-card">
      <button type="button" onClick={onOpen} className="w-full h-full text-left flex flex-col justify-start">
        <span className={`${size.cover} w-full shrink-0 bg-superficie flex items-center justify-center overflow-hidden`}>
          {src ? <img src={src} alt="" className="w-full h-full object-cover" /> : <span className="text-4xl opacity-40">{schema.icon ?? '📖'}</span>}
        </span>
        <span className="block p-3 pl-4" style={color ? { background: color.bg } : undefined}>
          <span className="block font-serif text-texto text-sm font-semibold leading-tight mb-2 line-clamp-2">{getItemTitle(item, schema.properties)}</span>
          <span className="flex flex-col gap-1 items-start">{props.map(p => <PropValue key={p.id} item={item} prop={p} />)}</span>
        </span>
      </button>
      <span className="absolute left-0 top-0 h-full w-1 pointer-events-none bg-lombada" />
      <button
        type="button" onClick={onDelete} title="Excluir item" aria-label="Excluir item"
        className="absolute top-2 right-2 p-1.5 bg-fundo/80 rounded-full text-card hover:text-vermelho-erro opacity-0 group-hover/card:opacity-100 focus-visible:opacity-100"
      ><Trash2 size={12} /></button>
    </div>
  )
}

export default function GalleryView({ items, groups, schema, view, onItemClick, onAddItem, onAddToGroup, onDeleteItem, onUpdateView, getItemColor }) {
  const sizeKey   = SIZES[view.cardSize] ? view.cardSize : 'medium'
  const size      = SIZES[sizeKey]
  const coverProp = schema.properties.find(p => p.type === P.IMAGE)
    ?? schema.properties.find(p => p.type === P.URL && p.name.toLowerCase().includes('capa'))
  const props     = cardProps(schema, view, 3, coverProp ? [coverProp.id] : [])

  const grid = (list, onAdd) => (
    <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${size.min}px, 1fr))` }}>
      {list.map(item => (
        <GalleryCard
          key={item.id} item={item} schema={schema} props={props} coverProp={coverProp} size={size} color={getItemColor(item)}
          onOpen={() => onItemClick(item)} onDelete={() => onDeleteItem(item)}
        />
      ))}
      <button type="button" onClick={onAdd} className="border-2 border-dashed border-borda/60 hover:border-ouro rounded-lg flex flex-col items-center justify-center gap-1 text-texto-suave hover:text-card transition-colors min-h-[140px]">
        <span className="text-2xl">+</span><span className="text-xs font-sans">Nova entrada</span>
      </button>
    </div>
  )

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="flex items-center gap-1 mb-5 text-xs font-sans">
        <span className="text-texto-suave mr-1">Tamanho:</span>
        {Object.entries(SIZES).map(([key, s]) => (
          <button
            key={key} type="button" onClick={() => onUpdateView({ cardSize: key })} aria-pressed={key === sizeKey}
            className={`px-2 py-1 rounded transition-colors ${key === sizeKey ? 'bg-ouro text-texto font-medium' : 'text-texto-suave hover:text-card'}`}
          >{s.label}</button>
        ))}
      </div>
      {!view.groupBy && grid(items, () => onAddItem())}
      {view.groupBy && groups.map(g => (
        <section key={g.key} className="mb-8">
          <h3 className="flex items-center gap-2 mb-3 font-serif text-card text-sm font-medium">{g.label}<span className="text-xs font-sans text-texto-suave">{g.items.length}</span></h3>
          {grid(g.items, () => onAddToGroup(g))}
        </section>
      ))}
    </div>
  )
}
