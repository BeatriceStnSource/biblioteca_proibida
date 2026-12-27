/**
 * DatabaseContext.jsx — Estante aberta: schema, itens, views e valores derivados
 *
 * - A tela muda na hora; o Drive recebe a gravação depois (useWriteQueue).
 * - Fórmulas e rollups são recalculados em memória e nunca gravados.
 * - A lista de estantes vem do LibraryContext, fonte única para a sidebar,
 *   relações e esta tela.
 */

import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from 'react'
import {
  updateDatabaseSchema, listDatabaseItems, createItemFile, updateItemFile, deleteItemFile,
  createDatabaseItem, createProperty, createView, takeUniqueId,
  applyFilters, applySorts, applyGrouping, computeDerivedValues, getItemTitle,
} from '../lib/database.js'
import { mapLimit } from '../lib/drive.js'
import { cloneBlocks } from '../lib/blocks.js'
import { evaluateConditionalColor } from '../lib/formula.js'
import { PROPERTY_TYPES as P } from '../lib/constants.js'
import { useWriteQueue } from '../hooks/useWriteQueue.js'
import { useLibrary } from './LibraryContext.jsx'
import { useAuth } from './AuthContext.jsx'
import { useToast } from '../components/ui/Toast.jsx'

const SAVE_DELAY_MS = 700

const DatabaseContext = createContext(null)

export function useDatabaseContext() {
  const ctx = useContext(DatabaseContext)
  if (!ctx) throw new Error('useDatabaseContext deve ser usado dentro de DatabaseProvider')
  return ctx
}

/** IDs dos databases de que as relações do schema dependem. */
function relationTargets(schema) {
  return [...new Set((schema?.properties ?? [])
    .filter(p => p.type === P.RELATION && p.targetDatabaseId)
    .map(p => p.targetDatabaseId))]
}

export function DatabaseProvider({ databaseId, children }) {
  const { databases, patchDatabase } = useLibrary()
  const { currentUser } = useAuth()
  const toast = useToast()

  const database = databases.find(d => d.folderId === databaseId || d.schema.id === databaseId) ?? null
  const folderId = database?.folderId
  const schema   = database?.schema ?? null

  const [items, setItems]     = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState(null)
  const [viewId, setViewId]   = useState(null)
  const [related, setRelated] = useState({})   // { [schemaId]: { schema, items } }

  // Refs: edições em sequência enxergam sempre o estado mais novo
  const schemaRef  = useRef(schema);  schemaRef.current  = schema
  const itemsRef   = useRef(items);   itemsRef.current   = items
  const relatedRef = useRef(related); relatedRef.current = related
  const creating   = useRef(new Map())   // itemId → Promise<fileId>

  const queue = useWriteQueue(SAVE_DELAY_MS, () =>
    toast.error('Não foi possível salvar no Drive. Edite de novo para tentar outra vez.'))

  // ─── Itens ─────────────────────────────────────────────────────

  useEffect(() => {
    if (!folderId) return
    let cancelled = false
    setLoading(true)
    setError(null)
    listDatabaseItems(folderId)
      .then(list => { if (!cancelled) setItems(list) })
      .catch(err => {
        console.error('[Database] Erro ao carregar itens:', err)
        if (!cancelled) setError('Não foi possível carregar os itens desta estante.')
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [folderId])

  // Mantém a contagem mostrada na biblioteca
  useEffect(() => {
    if (folderId && !loading && !error) patchDatabase(folderId, { itemCount: items.length })
  }, [folderId, items.length, loading, error, patchDatabase])

  // ─── Estantes relacionadas ─────────────────────────────────────

  const targetsKey = relationTargets(schema).filter(id => id !== schema?.id).join('|')
  useEffect(() => {
    let cancelled = false
    for (const id of targetsKey.split('|').filter(Boolean)) {
      if (relatedRef.current[id]) continue
      const db = databases.find(d => d.schema.id === id)
      if (!db) continue
      listDatabaseItems(db.folderId)
        .then(list => { if (!cancelled) setRelated(prev => ({ ...prev, [id]: { schema: db.schema, items: list } })) })
        .catch(err => console.error('[Database] Erro ao carregar relação:', err))
    }
    return () => { cancelled = true }
    // databases muda a cada edição de schema; só os alvos importam aqui
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetsKey])

  const relatedData = useMemo(
    () => (schema ? { ...related, [schema.id]: { schema, items } } : related),
    [related, schema, items])

  // ─── View ativa e valores derivados ────────────────────────────

  const views      = useMemo(() => [...(schema?.views ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)), [schema])
  const activeView = views.find(v => v.id === viewId) ?? views[0] ?? null

  const computedItems = useMemo(
    () => (schema ? items.map(item => computeDerivedValues(item, schema, relatedData)) : []),
    [items, schema, relatedData])

  const filteredItems = useMemo(() => {
    if (!schema || !activeView) return computedItems
    return applySorts(
      applyFilters(computedItems, activeView.filters, schema.properties),
      activeView.sorts, schema.properties)
  }, [computedItems, activeView, schema])

  const groupedItems = useMemo(
    () => applyGrouping(filteredItems, activeView?.groupBy, schema?.properties ?? []),
    [filteredItems, activeView?.groupBy, schema])

  // ─── Schema ────────────────────────────────────────────────────

  const updateSchema = useCallback((change) => {
    const next = change(schemaRef.current)
    if (!next || next === schemaRef.current) return
    schemaRef.current = next
    patchDatabase(folderId, { schema: next })
    queue.schedule('schema', () => updateDatabaseSchema(database.schemaFileId, schemaRef.current))
  }, [database?.schemaFileId, folderId, patchDatabase, queue])

  /** Altera o schema de outra estante (propriedade inversa de uma relação). */
  const updateOtherSchema = useCallback((schemaId, change) => {
    if (schemaId === schemaRef.current.id) { updateSchema(change); return }
    const db = databases.find(d => d.schema.id === schemaId)
    if (!db) return
    const next = change(relatedRef.current[schemaId]?.schema ?? db.schema)
    patchDatabase(db.folderId, { schema: next })
    setRelated(prev => (prev[schemaId] ? { ...prev, [schemaId]: { ...prev[schemaId], schema: next } } : prev))
    queue.schedule(`schema:${schemaId}`, () => updateDatabaseSchema(db.schemaFileId, next))
  }, [databases, patchDatabase, queue, updateSchema])

  const addProperty = useCallback((name, type, extras = {}) => {
    const prop = { ...createProperty(name, type, extras), order: schemaRef.current.properties.length }
    updateSchema(s => ({ ...s, properties: [...s.properties, prop] }))
    return prop
  }, [updateSchema])

  const updateProperty = useCallback((propId, patch) => {
    const before = schemaRef.current.properties.find(p => p.id === propId)
    if (!before) return
    let next = { ...before, ...patch }

    if (next.type === P.RELATION) {
      if (next.targetDatabaseId !== before.targetDatabaseId) next.backPropertyId = null
      const backName = next.backPropertyName || `Relacionado a ${schemaRef.current.title}`

      if (next.bidirectional && next.targetDatabaseId && !next.backPropertyId) {
        const back = {
          ...createProperty(backName, P.RELATION, {
            targetDatabaseId: schemaRef.current.id,
            targetDatabaseTitle: schemaRef.current.title,
            bidirectional: true,
          }),
          backPropertyId: propId,
        }
        next = { ...next, backPropertyId: back.id }
        updateOtherSchema(next.targetDatabaseId, s => ({
          ...s, properties: [...s.properties, { ...back, order: s.properties.length }],
        }))
      } else if (next.backPropertyId && patch.backPropertyName !== undefined) {
        updateOtherSchema(next.targetDatabaseId, s => ({
          ...s, properties: s.properties.map(p => (p.id === next.backPropertyId ? { ...p, name: backName } : p)),
        }))
      }
    }
    updateSchema(s => ({ ...s, properties: s.properties.map(p => (p.id === propId ? next : p)) }))
  }, [updateSchema, updateOtherSchema])

  const deleteProperty = useCallback((propId) => {
    updateSchema(s => ({
      ...s,
      properties: s.properties.filter(p => p.id !== propId).map((p, i) => ({ ...p, order: i })),
      // Views não podem continuar apontando para uma propriedade que sumiu
      views: s.views.map(v => ({
        ...v,
        filters: (v.filters ?? []).filter(f => f.propertyId !== propId),
        sorts:   (v.sorts ?? []).filter(f => f.propertyId !== propId),
        groupBy: v.groupBy === propId ? null : v.groupBy,
        hiddenProperties:  (v.hiddenProperties ?? []).filter(id => id !== propId),
        conditionalColors: (v.conditionalColors ?? []).filter(r => r.useFormula || r.propertyId !== propId),
      })),
    }))
  }, [updateSchema])

  // ─── Views ─────────────────────────────────────────────────────

  const addView = useCallback((name, type) => {
    const view = { ...createView(name, type), order: Math.max(-1, ...schemaRef.current.views.map(v => v.order ?? 0)) + 1 }
    updateSchema(s => ({ ...s, views: [...s.views, view] }))
    setViewId(view.id)
  }, [updateSchema])

  const updateView = useCallback((id, patch) => {
    updateSchema(s => ({ ...s, views: s.views.map(v => (v.id === id ? { ...v, ...patch } : v)) }))
  }, [updateSchema])

  const deleteView = useCallback((id) => {
    updateSchema(s => (s.views.length > 1 ? { ...s, views: s.views.filter(v => v.id !== id) } : s))
  }, [updateSchema])

  // ─── Itens: gravação ───────────────────────────────────────────

  const putItem = useCallback((next) => {
    itemsRef.current = itemsRef.current.map(i => (i.id === next.id ? next : i))
    setItems(itemsRef.current)
    queue.schedule(next.id, async () => {
      const fileId = await creating.current.get(next.id)
      const latest = itemsRef.current.find(i => i.id === next.id)
      if (latest) await updateItemFile({ ...latest, _fileId: latest._fileId ?? fileId })
    })
  }, [queue])

  const stamp = useCallback((item) => ({
    ...item, updatedAt: new Date().toISOString(), ...(currentUser ? { editedBy: currentUser } : {}),
  }), [currentUser])

  /** Espelha a mudança de uma relação bidirecional nos itens do outro lado. */
  const syncBackRelation = useCallback((item, prop, before, after) => {
    const targetId = prop.targetDatabaseId
    const self     = targetId === schemaRef.current.id
    const title    = getItemTitle(item, schemaRef.current.properties)
    const beforeIds = new Set((before ?? []).map(r => r.id))
    const afterIds  = new Set((after ?? []).map(r => r.id))
    const changed   = [...new Set([...beforeIds, ...afterIds])].filter(id => beforeIds.has(id) !== afterIds.has(id))

    for (const id of changed) {
      const list = self ? itemsRef.current : relatedRef.current[targetId]?.items ?? []
      const other = list.find(i => i.id === id)
      if (!other) continue
      const links = (other.properties[prop.backPropertyId]?.value ?? []).filter(r => r.id !== item.id)
      if (afterIds.has(id)) links.push({ id: item.id, title })
      const next = stamp({ ...other, properties: { ...other.properties, [prop.backPropertyId]: { type: P.RELATION, value: links } } })
      if (self) { putItem(next); continue }
      relatedRef.current = {
        ...relatedRef.current,
        [targetId]: { ...relatedRef.current[targetId], items: list.map(i => (i.id === id ? next : i)) },
      }
      setRelated(relatedRef.current)
      queue.schedule(next.id, () => updateItemFile(next))
    }
  }, [putItem, queue, stamp])

  /** patch: { properties?: { [propId]: valor }, blocks? } */
  const updateItem = useCallback((itemId, patch) => {
    const item = itemsRef.current.find(i => i.id === itemId)
    if (!item) return
    const properties = { ...item.properties }
    const relations  = []
    for (const [propId, value] of Object.entries(patch.properties ?? {})) {
      const prop = schemaRef.current.properties.find(p => p.id === propId)
      if (!prop) continue
      if (prop.type === P.RELATION && prop.backPropertyId) relations.push([prop, item.properties[propId]?.value, value])
      properties[propId] = { type: prop.type, value }
    }
    const next = stamp({ ...item, properties, ...(patch.blocks ? { blocks: patch.blocks } : {}) })
    putItem(next)
    relations.forEach(([prop, before, after]) => syncBackRelation(next, prop, before, after))
  }, [putItem, stamp, syncBackRelation])

  /** Cria na tela na hora e grava em seguida. `cells`: { [propId]: { type, value } } */
  const addItem = useCallback(async (cells = {}, blocks = []) => {
    const s = schemaRef.current
    const unique = takeUniqueId(s)
    const item = {
      ...createDatabaseItem(s.id, { ...cells, ...(unique ? { [unique.propId]: unique.cell } : {}) }),
      blocks: cloneBlocks(blocks),
      ...(currentUser ? { createdBy: currentUser, editedBy: currentUser } : {}),
    }
    if (unique) updateSchema(x => ({ ...x, _nextUniqueId: unique.nextUniqueId }))

    itemsRef.current = [...itemsRef.current, item]
    setItems(itemsRef.current)

    const promise = createItemFile(folderId, item).then(saved => {
      itemsRef.current = itemsRef.current.map(i => (i.id === item.id ? { ...i, _fileId: saved._fileId } : i))
      setItems(itemsRef.current)
      return saved._fileId
    })
    creating.current.set(item.id, promise)
    promise.catch(err => {
      console.error('[Database] Erro ao criar item:', err)
      toast.error('Não foi possível criar o item no Drive.')
      queue.cancel(item.id)
      itemsRef.current = itemsRef.current.filter(i => i.id !== item.id)
      setItems(itemsRef.current)
    })
    return item
  }, [currentUser, folderId, queue, toast, updateSchema])

  const deleteItem = useCallback(async (itemId) => {
    const item = itemsRef.current.find(i => i.id === itemId)
    if (!item) return
    queue.cancel(itemId)
    itemsRef.current = itemsRef.current.filter(i => i.id !== itemId)
    setItems(itemsRef.current)
    try {
      await deleteItemFile(item._fileId ?? await creating.current.get(itemId))
      toast.info('Item movido para a lixeira do Drive.')
    } catch (err) {
      console.error('[Database] Erro ao excluir:', err)
      itemsRef.current = [...itemsRef.current, item]
      setItems(itemsRef.current)
      toast.error('Não foi possível excluir o item.')
    }
  }, [queue, toast])

  /** Recebe o resultado de importCSVAsDatabase. */
  const importItems = useCallback(async ({ schema: imported, items: rows }) => {
    updateSchema(s => ({ ...s, properties: imported.properties }))
    const results = await mapLimit(rows, 4, async cells => {
      const item = await addItem(cells)
      return creating.current.get(item.id).then(() => true, () => false)
    })
    const ok = results.filter(Boolean).length
    if (ok) toast.success(`${ok} ${ok === 1 ? 'item importado' : 'itens importados'}.`)
  }, [addItem, toast, updateSchema])

  // ─── Context value ────────────────────────────────────────────

  const value = {
    database, schema, databases, views, activeView, setActiveViewId: setViewId,
    items: computedItems, filteredItems, groupedItems, relatedData,
    loading, error, saving: queue.pending > 0,

    updateSchema, addProperty, updateProperty, deleteProperty,
    addView, updateView, deleteView,
    addItem, updateItem, deleteItem, importItems,

    getItemColor: item => evaluateConditionalColor(item, activeView?.conditionalColors, schema),
  }

  return (
    <DatabaseContext.Provider value={value}>
      {children}
    </DatabaseContext.Provider>
  )
}
