/**
 * database.js — Operações de Database no Google Drive
 *
 * Atualizado na Fase 4:
 *  - Suporte a unique_id (auto-incremento)
 *  - Suporte a relation / rollup / formula no schema
 *  - Templates de database
 *  - Coloração condicional por view
 *
 * Estrutura no Drive:
 *   [uuid-biblioteca]/
 *     databases/
 *       [uuid-db]/
 *         _schema.json   ← propriedades, views, config, templates
 *         [uuid-item].json  ← cada item da coleção
 */

import {
  listFiles, listFolders, readFile, createFile, updateFile, trashFile,
  createFolder, ensureFolder, mapLimit,
} from './drive.js'
import {
  DRIVE_FILE_NAMES, DRIVE_FOLDER_NAMES, DRIVE_CONCURRENCY,
  PROPERTY_TYPES, VIEW_TYPES,
} from './constants.js'
import { evaluateFormula, evaluateRollup } from './formula.js'
import { testFilter } from './filters.js'
import { parseDate } from './dates.js'
import { getPropValue, isEmptyValue, sortKey } from './propValue.js'

export { getItemTitle, formatPropertyValue, getPropValue } from './propValue.js'

// ─── Schema factories ─────────────────────────────────────────────

export function createDatabaseSchema({ title = 'Novo Database', icon = '🗂️' } = {}) {
  const titlePropId = crypto.randomUUID()
  const defaultViewId = crypto.randomUUID()

  return {
    id: crypto.randomUUID(),
    title,
    icon,
    cover: null,
    description: '',
    properties: [
      {
        id: titlePropId,
        name: 'Nome',
        type: PROPERTY_TYPES.TITLE,
        order: 0,
      },
    ],
    views: [
      {
        id: defaultViewId,
        name: 'Tabela',
        type: VIEW_TYPES.TABLE,
        filters: [],
        sorts: [],
        groupBy: null,
        hiddenProperties: [],
        conditionalColors: [],   // Fase 4: regras de coloração
        order: 0,
      },
    ],
    templates: [],               // Fase 4: templates de itens
    _nextUniqueId: 1,            // Fase 4: contador de unique_id
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
}

export function createDatabaseItem(databaseId, properties = {}) {
  return {
    id: crypto.randomUUID(),
    databaseId,
    properties,
    blocks: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
}

export function createProperty(name, type, extras = {}) {
  const base = {
    id: crypto.randomUUID(),
    name,
    type,
    order: 999,
  }

  if (type === PROPERTY_TYPES.SELECT || type === PROPERTY_TYPES.MULTISELECT) {
    base.options = extras.options ?? []
  }
  if (type === PROPERTY_TYPES.STATUS) {
    base.groups = extras.groups ?? [
      { id: crypto.randomUUID(), name: 'Não iniciado', color: 'cinza',  category: 'not_started' },
      { id: crypto.randomUUID(), name: 'Em progresso', color: 'azul',   category: 'in_progress' },
      { id: crypto.randomUUID(), name: 'Concluído',    color: 'verde',  category: 'done' },
    ]
    base.options = base.groups.map(g => ({ id: g.id, name: g.name, color: g.color }))
  }
  if (type === PROPERTY_TYPES.NUMBER) {
    base.format = extras.format ?? 'number'
  }
  if (type === PROPERTY_TYPES.UNIQUE_ID) {
    base.prefix = extras.prefix ?? ''    // ex: 'LIVRO' → LIVRO-001
  }
  if (type === PROPERTY_TYPES.RELATION) {
    base.targetDatabaseId    = extras.targetDatabaseId ?? null
    base.targetDatabaseTitle = extras.targetDatabaseTitle ?? ''
    base.bidirectional       = extras.bidirectional ?? false
    base.backPropertyName    = extras.backPropertyName ?? ''
  }
  if (type === PROPERTY_TYPES.ROLLUP) {
    base.relationPropId  = extras.relationPropId  ?? null  // ID da prop Relation neste db
    base.targetPropertyId = extras.targetPropertyId ?? null // ID da prop no db alvo
    base.function        = extras.function ?? 'count'
  }
  if (type === PROPERTY_TYPES.FORMULA) {
    base.formula = extras.formula ?? ''
  }

  return base
}

export function createSelectOption(name, color = 'azul') {
  return { id: crypto.randomUUID(), name, color }
}

export function createView(name, type) {
  return {
    id: crypto.randomUUID(),
    name,
    type,
    filters: [],
    sorts: [],
    groupBy: null,
    hiddenProperties: [],
    conditionalColors: [],   // Fase 4
    order: 999,
  }
}

// ─── Templates de database (Fase 4) ──────────────────────────────

export function createTemplate(name, defaultProperties = {}, blocks = []) {
  return {
    id: crypto.randomUUID(),
    name,
    icon: '📝',
    defaultProperties,  // { propId: { type, value } }
    blocks,
    createdAt: new Date().toISOString(),
  }
}

// ─── Operações de Database no Drive ──────────────────────────────

/** Lê todas as estantes da biblioteca: [{ folderId, schemaFileId, schema, itemCount }] */
export async function listDatabases(dbsFolderId) {
  const folders = await listFolders(dbsFolderId)
  const databases = await mapLimit(folders, DRIVE_CONCURRENCY, async folder => {
    try {
      const files = await listFiles(folder.id)
      const schemaFile = files.find(f => f.name === DRIVE_FILE_NAMES.SCHEMA)
      if (!schemaFile) return null
      return {
        folderId:     folder.id,
        schemaFileId: schemaFile.id,
        schema:       await readFile(schemaFile.id),
        itemCount:    files.filter(isItemFile).length,
      }
    } catch (err) {
      console.error('[Database] Estante ilegível:', folder.name, err)
      return null
    }
  })
  return databases.filter(Boolean)
}

const isItemFile = f => f.name !== DRIVE_FILE_NAMES.SCHEMA && f.mimeType === 'application/json'

export async function createDatabase(libraryId, options = {}) {
  const dbsFolderId = await ensureFolder(libraryId, DRIVE_FOLDER_NAMES.DATABASES)
  const schema = createDatabaseSchema(options)
  const dbFolder = await createFolder(dbsFolderId, schema.id)
  const schemaFile = await createFile(dbFolder.id, DRIVE_FILE_NAMES.SCHEMA, schema)
  return { folderId: dbFolder.id, schemaFileId: schemaFile.id, schema, itemCount: 0 }
}

export async function updateDatabaseSchema(schemaFileId, schema) {
  await updateFile(schemaFileId, { ...schema, updatedAt: new Date().toISOString() })
}

export async function listDatabaseItems(dbFolderId) {
  const files = (await listFiles(dbFolderId, 'application/json')).filter(isItemFile)
  const items = await mapLimit(files, DRIVE_CONCURRENCY, async f => {
    try {
      return { ...(await readFile(f.id)), _fileId: f.id }
    } catch (err) {
      console.error('[Database] Item ilegível:', f.name, err)
      return null
    }
  })
  // Ordem estável: a de criação. O Drive devolve por data de edição, o que
  // fazia as linhas mudarem de lugar a cada alteração.
  return items
    .filter(it => it && typeof it === 'object')
    .map(it => ({ ...it, properties: it.properties ?? {} }))
    .sort((a, b) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')))
}

/** Próximo ID único: { cell, nextUniqueId } ou null se o schema não usa. */
export function takeUniqueId(schema) {
  const prop = schema.properties.find(p => p.type === PROPERTY_TYPES.UNIQUE_ID)
  if (!prop) return null
  const counter = schema._nextUniqueId ?? 1
  const prefix  = prop.prefix ? `${prop.prefix}-` : ''
  return {
    propId: prop.id,
    cell: { type: PROPERTY_TYPES.UNIQUE_ID, value: `${prefix}${String(counter).padStart(3, '0')}` },
    nextUniqueId: counter + 1,
  }
}

/** Remove campos que só existem em memória antes de gravar. */
function toStored({ _fileId, _computed, ...item }) {
  return item
}

export async function createItemFile(dbFolderId, item) {
  const file = await createFile(dbFolderId, `${item.id}.json`, toStored(item))
  return { ...item, _fileId: file.id }
}

export async function updateItemFile(item) {
  await updateFile(item._fileId, toStored(item))
}

export const deleteItemFile = fileId => trashFile(fileId)

// ─── Valores derivados (fórmulas e rollups) ───────────────────────

/** Devolve o item com _computed = { propId: valor }. */
export function computeDerivedValues(item, schema, relatedData = {}) {
  const computed = {}
  const withComputed = { ...item, _computed: computed }

  // Rollups primeiro: fórmulas podem depender deles
  for (const prop of schema.properties) {
    if (prop.type !== PROPERTY_TYPES.ROLLUP || !prop.relationPropId) continue
    const relation = schema.properties.find(p => p.id === prop.relationPropId)
    const related  = relatedData[relation?.targetDatabaseId]
    if (related) computed[prop.id] = evaluateRollup(prop, item, related.items, related.schema)
  }
  for (const prop of schema.properties) {
    if (prop.type === PROPERTY_TYPES.FORMULA) {
      computed[prop.id] = evaluateFormula(prop.formula, withComputed, schema)
    }
  }
  return withComputed
}

// ─── Filtros ──────────────────────────────────────────────────────

export function applyFilters(items, filters, properties) {
  const active = (filters ?? [])
    .map(f => ({ filter: f, prop: properties.find(p => p.id === f.propertyId) }))
    .filter(f => f.prop)
  if (active.length === 0) return items

  return items.filter(item => {
    let result = null
    for (const { filter, prop } of active) {
      const ok = testFilter(item, filter, prop)
      if (ok === null) continue   // filtro incompleto não interfere
      if (result === null) result = ok
      else result = filter.conjunction === 'or' ? result || ok : result && ok
    }
    return result ?? true
  })
}

// ─── Ordenação ────────────────────────────────────────────────────

export function applySorts(items, sorts, properties) {
  const active = (sorts ?? [])
    .map(s => ({ desc: s.direction === 'desc', prop: properties.find(p => p.id === s.propertyId) }))
    .filter(s => s.prop)
  if (active.length === 0) return items

  return [...items].sort((a, b) => {
    for (const { desc, prop } of active) {
      const ka = sortKey(a, prop)
      const kb = sortKey(b, prop)
      if (ka === null && kb === null) continue
      if (ka === null) return 1    // vazios sempre no fim
      if (kb === null) return -1
      const cmp = typeof ka === 'number' && typeof kb === 'number'
        ? ka - kb
        : String(ka).localeCompare(String(kb), 'pt-BR', { numeric: true, sensitivity: 'base' })
      if (cmp !== 0) return desc ? -cmp : cmp
    }
    return 0
  })
}

// ─── Agrupamento ─────────────────────────────────────────────────

const EMPTY_KEY = '__empty__'

export function applyGrouping(items, groupByPropId, properties) {
  const prop = properties.find(p => p.id === groupByPropId)
  if (!prop) return [{ key: '__all__', label: 'Todos', color: null, items }]

  const groups = new Map()
  const push = (key, label, color, item) => {
    if (!groups.has(key)) groups.set(key, { key, label, color, items: [] })
    if (item) groups.get(key).items.push(item)
  }

  // Opções aparecem na ordem em que foram definidas, mesmo sem itens
  const hasOptions = [PROPERTY_TYPES.SELECT, PROPERTY_TYPES.STATUS, PROPERTY_TYPES.MULTISELECT].includes(prop.type)
  if (hasOptions) (prop.options ?? []).forEach(o => push(o.id, o.name, o.color))

  items.forEach(item => {
    const value = getPropValue(item, prop)
    if (prop.type === PROPERTY_TYPES.CHECKBOX) {
      push(value ? 'checked' : 'unchecked', value ? 'Marcado' : 'Não marcado', null, item)
    } else if (hasOptions) {
      const known = [value].flat().filter(id => groups.has(id) && id !== EMPTY_KEY)
      if (known.length === 0) push(EMPTY_KEY, `Sem ${prop.name}`, 'default', item)
      known.forEach(id => groups.get(id).items.push(item))
    } else if (isEmptyValue(value)) {
      push(EMPTY_KEY, `Sem ${prop.name}`, 'default', item)
    } else if (prop.type === PROPERTY_TYPES.DATE) {
      const label = parseDate(value)?.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }) ?? value
      push(String(value).slice(0, 7), label, null, item)
    } else {
      const label = typeof value === 'object' ? value.name ?? '' : String(value)
      push(label, label, null, item)
    }
  })

  const list = Array.from(groups.values())
  if (prop.type === PROPERTY_TYPES.DATE) list.sort((a, b) => a.key.localeCompare(b.key))
  // Grupo dos vazios por último
  return [...list.filter(g => g.key !== EMPTY_KEY), ...list.filter(g => g.key === EMPTY_KEY)]
}

/** Propriedades iniciais de um item criado dentro de um grupo. */
export function groupDefaults(prop, key) {
  if (!prop || key == null || key === EMPTY_KEY || key === '__all__') return {}
  let value = key
  if (prop.type === PROPERTY_TYPES.CHECKBOX)    value = key === 'checked'
  if (prop.type === PROPERTY_TYPES.MULTISELECT) value = [key]
  if (prop.type === PROPERTY_TYPES.DATE)        value = `${key}-01`
  return { [prop.id]: { type: prop.type, value } }
}

// ─── Cálculos de rodapé ───────────────────────────────────────────

const br = n => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })

export function calcFooter(items, prop, calcType) {
  const values = items.map(item => getPropValue(item, prop)).filter(v => !isEmptyValue(v))
  const numbers = values.map(Number).filter(n => !isNaN(n))
  const sum = numbers.reduce((s, n) => s + n, 0)

  switch (calcType) {
    case 'count_all':    return br(items.length)
    case 'count':        return br(values.length)
    case 'count_empty':  return br(items.length - values.length)
    case 'count_unique': return br(new Set(values.map(v => JSON.stringify(v))).size)
    case 'sum':          return br(sum)
    case 'avg':          return numbers.length ? br(sum / numbers.length) : '—'
    case 'min':          return numbers.length ? br(Math.min(...numbers)) : '—'
    case 'max':          return numbers.length ? br(Math.max(...numbers)) : '—'
    case 'percent_checked':
      return items.length ? `${Math.round((values.filter(Boolean).length / items.length) * 100)}%` : '0%'
    default: return null
  }
}
