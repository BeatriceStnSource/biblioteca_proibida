/**
 * PropertyCell.jsx — Mostra e edita o valor de uma propriedade
 *
 * Usado na tabela e na janela do item. As cores vêm de variáveis CSS
 * (--tinta, --apagado), então funciona sobre madeira e sobre papel.
 *
 * Props:
 *   item         — item (com _computed)
 *   prop         — definição da propriedade
 *   relatedData  — { [dbId]: { schema, items } }
 *   onChange     — (novoValor) => void
 */

import { useRef, useState } from 'react'
import { Check, ExternalLink, Mail, Phone, Upload, MapPin, User, Paperclip } from 'lucide-react'
import { PROPERTY_TYPES as P, TAG_COLORS } from '../../lib/constants.js'
import { createSelectOption, getPropValue } from '../../lib/database.js'
import { READONLY_TYPES, formatNumber } from '../../lib/propValue.js'
import { formatDateBR } from '../../lib/dates.js'
import { downloadBlob } from '../../lib/importExport.js'
import { readBlob } from '../../lib/drive.js'
import { driveFileId, safeUrl } from '../../lib/url.js'
import { useDriveSrc } from '../../hooks/useDriveSrc.js'
import { useDatabaseContext } from '../../contexts/DatabaseContext.jsx'
import { useLibrary } from '../../contexts/LibraryContext.jsx'
import { useToast } from '../ui/Toast.jsx'
import Popover from '../ui/Popover.jsx'
import { RelationCell, RollupCell, FormulaCell, UniqueIdCell } from './AdvancedPropertyEditors.jsx'

const BOX = 'min-h-[26px] w-full px-1 py-0.5 rounded text-left text-[13px]'
const EDITABLE = `${BOX} hover:bg-black/5 [.escuro_&]:hover:bg-white/5 transition-colors`

export const Empty = () => <span style={{ color: 'var(--apagado)', fontSize: 12 }}>—</span>

export default function PropertyCell({ item, prop, relatedData = {}, onChange }) {
  const value    = getPropValue(item, prop)
  const readOnly = READONLY_TYPES.includes(prop.type) || !onChange
  const shared   = { value, prop, onChange, readOnly }

  switch (prop.type) {
    case P.TITLE:
    case P.TEXT:
      return <InputCell {...shared} multiline={prop.type === P.TEXT} strong={prop.type === P.TITLE} />
    case P.NUMBER:
      return <InputCell {...shared} type="number" display={v => formatNumber(v, prop.format)} parse={v => (v === '' || isNaN(Number(v)) ? null : Number(v))} numeric />
    case P.EMAIL:
      return <InputCell {...shared} type="email" placeholder="nome@email.com" icon={Mail} href={v => `mailto:${v}`} />
    case P.PHONE:
      return <InputCell {...shared} type="tel" placeholder="+55 11 99999-0000" icon={Phone} href={v => `tel:${v.replace(/[^\d+]/g, '')}`} />
    case P.URL:
      return <InputCell {...shared} type="url" placeholder="https://" icon={ExternalLink} href={safeUrl} />
    case P.PLACE:
      return <InputCell {...shared} placeholder="Endereço ou coordenadas" icon={MapPin} href={v => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(v)}`} />
    case P.SELECT:
    case P.STATUS:
      return <OptionsCell {...shared} />
    case P.MULTISELECT:
      return <OptionsCell {...shared} multi />
    case P.CHECKBOX:
      return <CheckboxCell {...shared} />
    case P.DATE:
      return <DateCell {...shared} />
    case P.CREATED_TIME:
    case P.EDITED_TIME:
      return <span className={`${BOX} block`} style={{ color: 'var(--suave)' }}>{formatDateBR(value) || <Empty />}</span>
    case P.PERSON:
    case P.CREATED_BY:
    case P.EDITED_BY:
      return <PersonCell value={value} />
    case P.FILE:
    case P.IMAGE:
      return <FileCell {...shared} />
    case P.RELATION: {
      const related = relatedData[prop.targetDatabaseId] ?? {}
      return <RelationCell {...shared} relatedItems={related.items} relatedSchema={related.schema} selfId={item.id} />
    }
    case P.ROLLUP:    return <RollupCell value={value} />
    case P.FORMULA:   return <FormulaCell value={value} />
    case P.UNIQUE_ID: return <UniqueIdCell value={value} />
    default:          return <span className="text-xs">{String(value ?? '')}</span>
  }
}

// ─── Texto, número, e-mail, telefone, URL, local ──────────────────

function InputCell({
  value, onChange, readOnly, type = 'text', placeholder, icon: Icon, href,
  display = String, parse = v => v, numeric, multiline, strong,
}) {
  const [draft, setDraft] = useState(null)   // null = não está editando
  const start = () => setDraft(value ?? '')
  const side  = numeric ? '[td_&]:text-right' : ''   // à direita só na tabela

  function commit() {
    if (draft === null) return
    const next = parse(typeof draft === 'string' && !multiline ? draft.trim() : draft)
    if ((next ?? '') !== (value ?? '')) onChange(next)
    setDraft(null)
  }

  if (draft !== null) {
    const Tag = multiline ? 'textarea' : 'input'
    return (
      <Tag
        autoFocus value={draft} placeholder={placeholder}
        {...(multiline ? { rows: Math.min(6, Math.max(1, String(draft).split('\n').length)) } : { type, step: 'any' })}
        onFocus={e => { if (type !== 'number' && type !== 'email') e.target.setSelectionRange(e.target.value.length, e.target.value.length) }}
        onChange={e => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={e => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); commit() }
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setDraft(null) }
        }}
        className={`w-full bg-transparent outline-none px-1 py-0.5 rounded text-[13px] resize-none ring-1 ring-ouro ${side}`}
        style={{ color: 'var(--tinta)' }}
      />
    )
  }

  const empty = value == null || value === ''
  const text  = empty ? <Empty /> : display(value)

  if (href && !empty) {
    return (
      <div className="flex items-center gap-1 group/cell min-w-0">
        <a
          href={href(String(value)) || undefined} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}
          className="text-[13px] truncate underline underline-offset-2 flex items-center gap-1 px-1 min-w-0" style={{ color: 'var(--link)' }}
        ><Icon size={11} className="shrink-0" /> <span className="truncate">{value}</span></a>
        {!readOnly && (
          <button type="button" onClick={start} className="text-[11px] opacity-0 group-hover/cell:opacity-100 focus-visible:opacity-100 shrink-0" style={{ color: 'var(--suave)' }}>editar</button>
        )}
      </div>
    )
  }
  return (
    <button
      type="button" disabled={readOnly} onClick={start}
      className={`${EDITABLE} cursor-text ${strong ? 'font-serif font-medium text-sm' : ''} ${side} whitespace-pre-wrap break-words`}
      style={{ color: 'var(--tinta)', fontVariantNumeric: 'tabular-nums' }}
    >{text}</button>
  )
}

// ─── Seleção, status e multi-seleção ──────────────────────────────

export function Tag({ name, color }) {
  const c = TAG_COLORS[color] ?? TAG_COLORS.default
  return (
    <span className="text-xs px-1.5 py-0.5 rounded font-sans whitespace-nowrap" style={{ background: c.bg, color: `var(--tag-texto, ${c.text})` }}>{name}</span>
  )
}

function OptionsCell({ value, prop, onChange, readOnly, multi }) {
  const [open, setOpen] = useState(false)
  const anchor   = useRef(null)
  const options  = prop.options ?? []
  const selected = (multi ? (Array.isArray(value) ? value : []) : [value]).filter(id => options.some(o => o.id === id))

  function toggle(id) {
    const has = selected.includes(id)
    if (multi) onChange(has ? selected.filter(i => i !== id) : [...selected, id])
    else { onChange(has ? null : id); setOpen(false) }
  }

  return (
    <>
      <button
        ref={anchor} type="button" disabled={readOnly} onClick={() => setOpen(o => !o)} aria-haspopup="listbox"
        className={`${EDITABLE} flex flex-wrap gap-1 items-center`}
      >
        {selected.map(id => { const o = options.find(x => x.id === id); return <Tag key={id} name={o.name} color={o.color} /> })}
        {selected.length === 0 && <Empty />}
      </button>
      {open && <OptionPicker anchorRef={anchor} prop={prop} selected={selected} onToggle={toggle} onClose={() => setOpen(false)} />}
    </>
  )
}

const NEW_COLORS = ['azul', 'verde', 'laranja', 'roxo', 'rosa', 'amarelo', 'vermelho', 'marrom', 'cinza']

function OptionPicker({ anchorRef, prop, selected, onToggle, onClose }) {
  const { updateProperty } = useDatabaseContext()
  const [search, setSearch] = useState('')
  const options = prop.options ?? []
  const q       = search.trim().toLowerCase()
  const visible = options.filter(o => o.name.toLowerCase().includes(q))
  const canCreate = q && !options.some(o => o.name.toLowerCase() === q)

  function create() {
    const opt = createSelectOption(search.trim(), NEW_COLORS[options.length % NEW_COLORS.length])
    updateProperty(prop.id, { options: [...options, opt] })
    onToggle(opt.id)
    setSearch('')
  }

  return (
    <Popover anchorRef={anchorRef} onClose={onClose} width={220}>
      <input
        autoFocus value={search} onChange={e => setSearch(e.target.value)}
        onKeyDown={e => {
          if (e.key !== 'Enter') return
          e.preventDefault()
          if (visible.length && !canCreate) onToggle(visible[0].id)
          else if (canCreate) create()
        }}
        placeholder="Buscar ou criar opção…"
        className="w-full text-xs bg-transparent outline-none px-3 py-2 border-b border-borda text-card"
      />
      <div role="listbox" className="py-1 max-h-56 overflow-y-auto">
        {visible.map(opt => (
          <button
            key={opt.id} type="button" role="option" aria-selected={selected.includes(opt.id)} onClick={() => onToggle(opt.id)}
            className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-white/10"
          >
            <Tag name={opt.name} color={opt.color} />
            {selected.includes(opt.id) && <Check size={12} className="ml-auto text-ouro" />}
          </button>
        ))}
        {canCreate && (
          <button type="button" onClick={create} className="w-full px-3 py-1.5 text-left text-xs text-card hover:bg-white/10">
            Criar “{search.trim()}”
          </button>
        )}
        {!visible.length && !canCreate && <p className="px-3 py-2 text-xs text-texto-suave">Digite para criar a primeira opção.</p>}
      </div>
    </Popover>
  )
}

// ─── Checkbox ─────────────────────────────────────────────────────

function CheckboxCell({ value, prop, onChange, readOnly }) {
  return (
    <button
      type="button" role="checkbox" aria-checked={Boolean(value)} aria-label={prop.name} disabled={readOnly}
      onClick={() => onChange(!value)}
      className="w-4 h-4 m-1 rounded border flex items-center justify-center transition-colors"
      style={{ borderColor: value ? '#C9A84C' : 'var(--apagado)', background: value ? '#C9A84C' : 'transparent' }}
    >{value && <Check size={11} color="#1C1610" />}</button>
  )
}

// ─── Data ─────────────────────────────────────────────────────────

function DateCell({ value, prop, onChange, readOnly }) {
  const [draft, setDraft] = useState(null)

  // Grava ao sair: digitar o ano passa por datas parciais como 0002
  function commit() {
    if (draft === null) return
    if ((draft || null) !== (value ?? null)) onChange(draft || null)
    setDraft(null)
  }

  if (draft !== null) {
    return (
      <input
        type="date" autoFocus value={draft} aria-label={prop.name}
        onChange={e => setDraft(e.target.value)} onBlur={commit}
        onKeyDown={e => {
          if (e.key === 'Enter') commit()
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setDraft(null) }
        }}
        className="bg-transparent outline-none px-1 rounded text-[13px] ring-1 ring-ouro [.escuro_&]:[color-scheme:dark]"
        style={{ color: 'var(--tinta)' }}
      />
    )
  }
  return (
    <button type="button" disabled={readOnly} onClick={() => setDraft(value ?? '')} className={EDITABLE} style={{ color: 'var(--tinta)' }}>
      {formatDateBR(value) || <Empty />}
    </button>
  )
}

// ─── Pessoa ───────────────────────────────────────────────────────

function PersonCell({ value }) {
  if (!value) return <Empty />
  return (
    <span className={`${BOX} flex items-center gap-1.5`} style={{ color: 'var(--tinta)' }}>
      <User size={12} style={{ color: 'var(--suave)' }} />
      {typeof value === 'object' ? value.name ?? value.email ?? 'Usuário' : String(value)}
    </span>
  )
}

// ─── Arquivo e imagem ─────────────────────────────────────────────

function FileCell({ value, prop, onChange, readOnly }) {
  const { uploadAsset } = useLibrary()
  const toast    = useToast()
  const inputRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const isImage = prop.type === P.IMAGE
  const url     = typeof value === 'string' ? value : value?.url
  const src     = useDriveSrc(isImage ? url : null)

  async function upload(file) {
    if (!file) return
    setBusy(true)
    try { onChange(await uploadAsset(file)) } catch (err) {
      console.error('[Arquivo] Upload falhou:', err)
      toast.error('Não foi possível enviar o arquivo para o Drive.')
    } finally { setBusy(false) }
  }

  async function open() {
    const id = driveFileId(url)
    if (!id) { window.open(safeUrl(url), '_blank', 'noopener'); return }
    try { downloadBlob(await readBlob(id), value.name ?? 'arquivo') } catch { toast.error('Não foi possível baixar o arquivo.') }
  }

  if (url) {
    return (
      <div className="flex items-center gap-1.5 group/cell min-w-0" style={{ color: 'var(--tinta)' }}>
        <button type="button" onClick={open} title="Baixar" className="flex items-center gap-1.5 min-w-0 px-1">
          {isImage
            ? src ? <img src={src} alt="" className="w-8 h-8 rounded object-cover shrink-0" /> : <span className="w-8 h-8 rounded bg-black/20 shrink-0" />
            : <Paperclip size={12} className="shrink-0" />}
          <span className="text-xs truncate hover:underline">{value.name ?? decodeURIComponent(url.split('/').pop())}</span>
        </button>
        {!readOnly && <button type="button" onClick={() => onChange(null)} aria-label="Remover arquivo" title="Remover" className="text-xs opacity-0 group-hover/cell:opacity-100 focus-visible:opacity-100">✕</button>}
      </div>
    )
  }
  if (readOnly) return <Empty />
  return (
    <>
      <button type="button" disabled={busy} onClick={() => inputRef.current.click()} className={`${EDITABLE} flex items-center gap-1`} style={{ color: 'var(--suave)' }}>
        <Upload size={11} /> <span className="text-xs">{busy ? 'Enviando…' : isImage ? 'Enviar imagem' : 'Enviar arquivo'}</span>
      </button>
      <input ref={inputRef} type="file" accept={isImage ? 'image/*' : undefined} className="hidden" onChange={e => upload(e.target.files?.[0])} />
    </>
  )
}
