/**
 * ListBlocks.jsx — Marcadores, numerada e tarefas
 */
import React from 'react'
import { RichTextEditor } from '../RichText.jsx'

const TEXT = 'flex-1 min-w-0 text-editor-body font-serif text-texto'

function ListRow({ block, marker, children }) {
  return (
    <div className="flex items-start gap-2" style={{ paddingLeft: (block.props?.level ?? 0) * 24 }}>
      <span className="shrink-0 min-w-[1.25rem] h-[1.86rem] flex items-center justify-center text-destaque font-sans text-sm select-none">{marker}</span>
      {children}
    </div>
  )
}

export function BulletBlock({ block, richProps }) {
  const marker = ['•', '◦', '▪'][(block.props?.level ?? 0) % 3]
  return (
    <ListRow block={block} marker={marker}>
      <RichTextEditor {...richProps} placeholder="Item de lista…" className={TEXT} />
    </ListRow>
  )
}

export function NumberedBlock({ block, number = 1, richProps }) {
  return (
    <ListRow block={block} marker={`${number}.`}>
      <RichTextEditor {...richProps} placeholder="Item numerado…" className={TEXT} />
    </ListRow>
  )
}

export function TodoBlock({ block, onChange, richProps }) {
  const checked = Boolean(block.props?.checked)
  const box = (
    <button
      type="button" role="checkbox" aria-checked={checked} aria-label="Concluída"
      onMouseDown={e => e.preventDefault()}
      onClick={() => onChange({ props: { ...block.props, checked: !checked } })}
      className={`w-4 h-4 rounded border-2 flex items-center justify-center transition-colors ${
        checked ? 'bg-destaque border-destaque text-card' : 'border-borda hover:border-ouro'}`}
    >
      {checked && (
        <svg width="10" height="8" viewBox="0 0 10 8" fill="none">
          <path d="M1 4L3.5 6.5L9 1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      )}
    </button>
  )
  return (
    <ListRow block={block} marker={box}>
      <RichTextEditor {...richProps} placeholder="Tarefa…" className={`${TEXT} ${checked ? 'line-through opacity-60' : ''}`} />
    </ListRow>
  )
}
