/**
 * AdvancedPropertyEditors.jsx — Fase 4
 *
 * Componentes de UI para editar células e configurar propriedades avançadas:
 *  - RelationCell    → mostra/seleciona itens de outro database
 *  - RollupCell      → exibe valor calculado (somente leitura)
 *  - FormulaCell     → exibe valor calculado (somente leitura)
 *  - UniqueIdCell    → exibe ID auto-incrementado (somente leitura)
 *
 *  - RelationPropConfig  → modal de configuração da propriedade Relation
 *  - RollupPropConfig    → modal de configuração do Rollup
 *  - FormulaPropConfig   → modal de configuração da Fórmula
 *  - UniqueIdPropConfig  → modal de configuração do Unique ID
 */

import { useState, useMemo, useRef } from 'react'
import { Link2, HelpCircle } from 'lucide-react'
import { PROPERTY_TYPES, ROLLUP_FUNCTIONS } from '../../lib/constants.js'
import { computeDerivedValues, getItemTitle } from '../../lib/database.js'
import { calculate } from '../../lib/formula.js'
import { formatComputed } from '../../lib/propValue.js'
import { useDatabaseContext } from '../../contexts/DatabaseContext.jsx'
import Popover from '../ui/Popover.jsx'

// ═══════════════════════════════════════════════════════════════════
// CÉLULAS (uso na tabela / gallery / list)
// ═══════════════════════════════════════════════════════════════════

// ─── RelationCell ─────────────────────────────────────────────────

/**
 * Exibe e edita relações com outro database.
 *
 * value: [{ id: string, title: string }] ou null
 * relatedItems: array de itens do database alvo (pre-carregados pelo DatabaseContext)
 * relatedSchema: schema do database alvo
 */
export function RelationCell({ value, prop, relatedItems = [], relatedSchema, selfId, onChange, readOnly }) {
  const [open, setOpen]     = useState(false)
  const [search, setSearch] = useState('')
  const anchor = useRef(null)

  const linked  = Array.isArray(value) ? value : []
  const titleOf = item => getItemTitle(item, relatedSchema?.properties)
  // Usa o título atual do item relacionado; o gravado é só reserva
  const current = r => { const it = relatedItems.find(i => i.id === r.id); return it ? titleOf(it) : r.title ?? '…' }

  const available = useMemo(() => {
    const q = search.trim().toLowerCase()
    return relatedItems.filter(i => i.id !== selfId && getItemTitle(i, relatedSchema?.properties).toLowerCase().includes(q))
  }, [relatedItems, relatedSchema, search, selfId])

  function toggleItem(item) {
    onChange(linked.some(r => r.id === item.id)
      ? linked.filter(r => r.id !== item.id)
      : [...linked, { id: item.id, title: titleOf(item) }])
  }

  return (
    <>
      <button
        ref={anchor} type="button" disabled={readOnly} onClick={() => setOpen(o => !o)}
        className="w-full flex flex-wrap gap-1 min-h-[26px] items-center px-1 py-0.5 rounded text-left hover:bg-black/5"
      >
        {linked.map(r => (
          <span key={r.id} className="text-xs px-1.5 py-0.5 rounded flex items-center gap-1 border border-ouro/40 bg-ouro/15" style={{ color: 'var(--tinta)' }}>
            <Link2 size={10} /> {current(r)}
          </span>
        ))}
        {linked.length === 0 && (
          <span style={{ color: 'var(--apagado)', fontSize: 12 }}>{prop.targetDatabaseId ? '—' : 'Configure em Propriedades'}</span>
        )}
      </button>

      {open && (
        <Popover anchorRef={anchor} onClose={() => setOpen(false)} width={260}>
          <input
            autoFocus value={search} onChange={e => setSearch(e.target.value)}
            placeholder={`Buscar em ${prop.targetDatabaseTitle || 'estante relacionada'}…`}
            className="w-full text-xs bg-transparent outline-none px-3 py-2 border-b border-borda text-card"
          />
          <div className="overflow-y-auto max-h-56 py-1">
            {available.length === 0 && (
              <p className="px-3 py-3 text-xs text-texto-suave">
                {prop.targetDatabaseId ? 'Nenhum item encontrado.' : 'Escolha a estante relacionada em Propriedades.'}
              </p>
            )}
            {available.map(item => (
              <button key={item.id} type="button" onClick={() => toggleItem(item)} className="w-full px-3 py-2 text-left text-xs flex items-center gap-2 hover:bg-white/10 text-card">
                <span className={`w-3 h-3 rounded-sm border flex items-center justify-center shrink-0 text-[8px] ${linked.some(r => r.id === item.id) ? 'bg-ouro border-ouro text-texto' : 'border-borda'}`}>
                  {linked.some(r => r.id === item.id) && '✓'}
                </span>
                <span className="truncate">{titleOf(item)}</span>
              </button>
            ))}
          </div>
        </Popover>
      )}
    </>
  )
}

// ─── Rollup e fórmula (somente leitura) ───────────────────────────

const ComputedCell = ({ value }) => (value == null || value === ''
  ? <span style={{ color: 'var(--apagado)', fontSize: 12 }}>—</span>
  : <span className="block px-1 py-0.5 text-[13px] break-words" style={{ color: 'var(--tinta)' }}>{formatComputed(value)}</span>)

export const RollupCell  = ComputedCell
export const FormulaCell = ComputedCell

// ─── UniqueIdCell ─────────────────────────────────────────────────

export function UniqueIdCell({ value }) {
  if (!value) return <span style={{ color: 'var(--apagado)', fontSize: 12 }}>—</span>
  return (
    <span className="text-xs font-mono px-1.5 py-0.5 rounded"
          style={{ background: 'rgba(92,61,30,0.25)', color: 'var(--tinta)' }}>
      {value}
    </span>
  )
}

// ═══════════════════════════════════════════════════════════════════
// CONFIGURAÇÕES DE PROPRIEDADE (dentro do modal de edição de schema)
// ═══════════════════════════════════════════════════════════════════

// ─── RelationPropConfig ───────────────────────────────────────────

/**
 * Configura qual database é o alvo da relação.
 *
 * availableDatabases: [{ schema, folderId, schemaFileId }]
 */
export function RelationPropConfig({ prop, schema, availableDatabases = [], onChange }) {
  return (
    <div className="flex flex-col gap-3 pt-2">
      <div className="flex flex-col gap-1">
        <label className="text-xs" style={{ color: 'var(--suave)' }}>Estante relacionada</label>
        <select
          value={prop.targetDatabaseId ?? ''}
          onChange={e => {
            const db = availableDatabases.find(d => d.schema.id === e.target.value)
            onChange({
              targetDatabaseId:    db?.schema.id ?? null,
              targetDatabaseTitle: db?.schema.title ?? '',
            })
          }}
          className="text-sm bg-transparent border rounded px-3 py-1.5 outline-none"
          style={{ borderColor: '#5C3D1E', color: 'var(--tinta)' }}>
          <option value="">— selecione —</option>
          {availableDatabases.map(db => (
            <option key={db.schema.id} value={db.schema.id}>
              {db.schema.icon} {db.schema.title}
            </option>
          ))}
        </select>
      </div>

      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          id="bidirectional"
          checked={Boolean(prop.bidirectional)}
          onChange={e => onChange({ bidirectional: e.target.checked })}
          className="w-4 h-4 cursor-pointer"
        />
        <label htmlFor="bidirectional" className="text-xs cursor-pointer" style={{ color: 'var(--tinta)' }}>
          Relação bidirecional
        </label>
      </div>

      {prop.bidirectional && (
        <div className="flex flex-col gap-1">
          <label className="text-xs" style={{ color: 'var(--suave)' }}>
            Nome da propriedade inversa (na estante relacionada)
          </label>
          <input
            defaultValue={prop.backPropertyName ?? ''}
            onBlur={e => { if (e.target.value.trim() !== (prop.backPropertyName ?? '')) onChange({ backPropertyName: e.target.value.trim() }) }}
            onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
            placeholder={`Relacionado a ${schema.title}`}
            className="text-sm bg-transparent border rounded px-3 py-1.5 outline-none"
            style={{ borderColor: '#5C3D1E', color: 'var(--tinta)' }}
          />
        </div>
      )}

      <ConfigNote>
        Cada item poderá ser vinculado a um ou mais itens da estante selecionada.
      </ConfigNote>
    </div>
  )
}

// ─── RollupPropConfig ─────────────────────────────────────────────

export function RollupPropConfig({ prop, schema, availableDatabases = [], onChange }) {
  // Propriedades Relation disponíveis neste database
  const relationProps = schema.properties.filter(p => p.type === PROPERTY_TYPES.RELATION)

  // Schema do database alvo selecionado via Relation
  const selectedRelProp  = schema.properties.find(p => p.id === prop.relationPropId)
  const targetDbId       = selectedRelProp?.targetDatabaseId
  const targetDb         = availableDatabases.find(d => d.schema.id === targetDbId)
  const targetProperties = targetDb?.schema?.properties ?? []

  return (
    <div className="flex flex-col gap-3 pt-2">
      <div className="flex flex-col gap-1">
        <label className="text-xs" style={{ color: 'var(--suave)' }}>Propriedade de Relação</label>
        <select
          value={prop.relationPropId ?? ''}
          onChange={e => onChange({ relationPropId: e.target.value, targetPropertyId: null })}
          className="text-sm bg-transparent border rounded px-3 py-1.5 outline-none"
          style={{ borderColor: '#5C3D1E', color: 'var(--tinta)' }}>
          <option value="">— selecione —</option>
          {relationProps.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>

      {prop.relationPropId && (
        <div className="flex flex-col gap-1">
          <label className="text-xs" style={{ color: 'var(--suave)' }}>
            Propriedade a agregar ({targetDb?.schema?.title ?? 'estante relacionada'})
          </label>
          <select
            value={prop.targetPropertyId ?? ''}
            onChange={e => onChange({ targetPropertyId: e.target.value })}
            className="text-sm bg-transparent border rounded px-3 py-1.5 outline-none"
            style={{ borderColor: '#5C3D1E', color: 'var(--tinta)' }}>
            <option value="">— selecione —</option>
            {targetProperties.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
      )}

      <div className="flex flex-col gap-1">
        <label className="text-xs" style={{ color: 'var(--suave)' }}>Função de agregação</label>
        <select
          value={prop.function ?? 'count'}
          onChange={e => onChange({ function: e.target.value })}
          className="text-sm bg-transparent border rounded px-3 py-1.5 outline-none"
          style={{ borderColor: '#5C3D1E', color: 'var(--tinta)' }}>
          {ROLLUP_FUNCTIONS.map(fn => (
            <option key={fn.value} value={fn.value}>{fn.label}</option>
          ))}
        </select>
      </div>

      <ConfigNote>
        Rollup agrega os valores de uma propriedade dos itens relacionados.
        Ex: soma de páginas de todos os livros relacionados.
      </ConfigNote>
    </div>
  )
}

// ─── FormulaPropConfig ────────────────────────────────────────────

export function FormulaPropConfig({ prop, schema, onChange }) {
  const { items, relatedData } = useDatabaseContext()
  const [draft, setDraft] = useState(prop.formula ?? '')

  // Resultado ao vivo com o primeiro item da estante
  const result = useMemo(() => {
    if (!draft.trim()) return null
    const sample = items[0] ?? { id: 'exemplo', properties: {} }
    try {
      return { ok: formatComputed(calculate(draft, computeDerivedValues(sample, schema, relatedData), schema)) || '(vazio)' }
    } catch (e) {
      return { error: e.message }
    }
  }, [draft, items, relatedData, schema])

  function change(formula) {
    setDraft(formula)
    onChange({ formula })
  }

  return (
    <div className="flex flex-col gap-3 pt-2">
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <label className="text-xs" style={{ color: 'var(--suave)' }}>Expressão</label>
        </div>
        <textarea
          value={draft}
          onChange={e => change(e.target.value)}
          spellCheck={false} aria-label="Fórmula"
          placeholder={'if(prop("Lido?"), "✓ Concluído", "Em andamento")'}
          rows={3}
          className="w-full text-sm font-mono bg-transparent border rounded px-3 py-2 outline-none resize-none"
          style={{ borderColor: '#5C3D1E', color: 'var(--tinta)' }}
        />
      </div>

      {result?.ok != null && (
        <div className="text-xs px-2 py-1.5 rounded"
             style={{ background: 'rgba(68,131,97,0.15)', border: '1px solid rgba(68,131,97,0.3)', color: '#9cdcb0' }}>
          Resultado no primeiro item: <strong>{result.ok}</strong>
        </div>
      )}

      {result?.error && (
        <div className="text-xs px-2 py-1.5 rounded"
             style={{ background: 'rgba(212,76,71,0.15)', border: '1px solid rgba(212,76,71,0.3)', color: '#f09090' }}>
          {result.error}
        </div>
      )}

      {/* Referência de propriedades */}
      <div className="flex flex-col gap-1">
        <span className="text-xs" style={{ color: 'var(--suave)' }}>Propriedades disponíveis:</span>
        <div className="flex flex-wrap gap-1">
          {schema.properties
            .filter(p => p.id !== prop.id)
            .map(p => (
              <button
                key={p.id}
                onClick={() => change(`${draft}prop("${p.name}")`)}
                className="text-xs px-1.5 py-0.5 rounded font-mono hover:bg-white/10 transition-colors"
                style={{ background: 'rgba(92,61,30,0.3)', color: '#C9A84C' }}>
                {p.name}
              </button>
            ))}
        </div>
      </div>

      <ConfigNote>
        Exemplos:<br/>
        <code className="text-xs">prop("Lido?") ? "✓" : "Pendente"</code><br/>
        <code className="text-xs">dateBetween(now(), prop("Data"), "days") + " dias"</code>
      </ConfigNote>
    </div>
  )
}

// ─── UniqueIdPropConfig ───────────────────────────────────────────

export function UniqueIdPropConfig({ prop, onChange }) {
  return (
    <div className="flex flex-col gap-3 pt-2">
      <div className="flex flex-col gap-1">
        <label className="text-xs" style={{ color: 'var(--suave)' }}>Prefixo (opcional)</label>
        <input
          value={prop.prefix ?? ''}
          onChange={e => onChange({ prefix: e.target.value.toUpperCase() })}
          placeholder="ex: LIVRO, CAP, TASK"
          maxLength={10}
          className="text-sm bg-transparent border rounded px-3 py-1.5 outline-none"
          style={{ borderColor: '#5C3D1E', color: 'var(--tinta)' }}
        />
        {prop.prefix && (
          <span className="text-xs font-mono" style={{ color: 'var(--suave)' }}>
            Exemplo: {prop.prefix}-001, {prop.prefix}-002…
          </span>
        )}
        {!prop.prefix && (
          <span className="text-xs font-mono" style={{ color: 'var(--suave)' }}>
            Sem prefixo: 001, 002, 003…
          </span>
        )}
      </div>

      <ConfigNote>
        O ID único é atribuído automaticamente ao criar cada item e não pode ser editado.
        O contador começa em 001 e nunca é reutilizado.
      </ConfigNote>
    </div>
  )
}

// ─── Helpers ─────────────────────────────────────────────────────

function ConfigNote({ children }) {
  return (
    <div className="flex items-start gap-2 text-xs px-3 py-2 rounded"
         style={{ background: 'rgba(92,61,30,0.15)', color: 'var(--suave)' }}>
      <HelpCircle size={12} className="flex-shrink-0 mt-0.5" />
      <span>{children}</span>
    </div>
  )
}
