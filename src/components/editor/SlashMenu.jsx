/**
 * SlashMenu.jsx — Menu "/" com todos os tipos de bloco
 */

import { useMemo } from 'react'
import FloatingMenu from './FloatingMenu.jsx'
import { createColumns } from '../../lib/blocks.js'
import { BLOCK_TYPES } from '../../lib/constants.js'

// ─── Catálogo de itens ────────────────────────────────────────────

export const BLOCK_CATALOG = [
  // Texto
  { type: BLOCK_TYPES.TEXT,      label: 'Parágrafo',        description: 'Texto simples',                   icon: '¶',  group: 'Texto' },
  { type: BLOCK_TYPES.H1,        label: 'Título 1',          description: 'Título grande',                   icon: 'H1', group: 'Texto' },
  { type: BLOCK_TYPES.H2,        label: 'Título 2',          description: 'Título médio',                    icon: 'H2', group: 'Texto' },
  { type: BLOCK_TYPES.H3,        label: 'Título 3',          description: 'Título pequeno',                  icon: 'H3', group: 'Texto' },
  { type: BLOCK_TYPES.QUOTE,     label: 'Citação',           description: 'Citação ou epígrafe',             icon: '❝',  group: 'Texto' },
  { type: BLOCK_TYPES.CALLOUT,   label: 'Destaque',          description: 'Bloco com ícone em evidência',    icon: '💡', group: 'Texto' },
  { type: BLOCK_TYPES.TOGGLE,    label: 'Toggle',            description: 'Seção que abre e fecha',                icon: '▶',  group: 'Texto' },

  // Listas
  { type: BLOCK_TYPES.BULLET,    label: 'Lista com marcadores', description: 'Lista não-ordenada',           icon: '•',  group: 'Listas' },
  { type: BLOCK_TYPES.NUMBERED,  label: 'Lista numerada',    description: 'Lista ordenada',                  icon: '1.', group: 'Listas' },
  { type: BLOCK_TYPES.TODO,      label: 'Tarefa',            description: 'Caixa de verificação',            icon: '☐',  group: 'Listas' },

  // Mídia
  { type: BLOCK_TYPES.IMAGE,     label: 'Imagem',            description: 'Upload ou URL de imagem',         icon: '🖼', group: 'Mídia' },
  { type: BLOCK_TYPES.VIDEO,     label: 'Vídeo',             description: 'YouTube, Vimeo ou link direto',   icon: '▶️', group: 'Mídia' },
  { type: BLOCK_TYPES.AUDIO,     label: 'Áudio',             description: 'Upload ou link de áudio',                icon: '🎵', group: 'Mídia' },
  { type: BLOCK_TYPES.FILE,      label: 'Arquivo',           description: 'Upload ou link de arquivo',       icon: '📎', group: 'Mídia' },
  { type: BLOCK_TYPES.BOOKMARK,  label: 'Bookmark',          description: 'Preview de link externo',         icon: '🔖', group: 'Mídia' },
  { type: BLOCK_TYPES.EMBED,     label: 'Embed',             description: 'Incorporar qualquer URL',         icon: '🔌', group: 'Mídia' },

  // Avançado
  { type: BLOCK_TYPES.CODE,      label: 'Código',            description: 'Bloco de código',   icon: '</>', group: 'Avançado' },
  { type: BLOCK_TYPES.EQUATION,  label: 'Equação',           description: 'Matemática com LaTeX/KaTeX',      icon: 'Σ',  group: 'Avançado' },
  { type: BLOCK_TYPES.COLUMN_LIST, key: 'cols2', label: '2 colunas', description: 'Texto lado a lado',         icon: '▥',  group: 'Avançado', make: () => createColumns(2) },
  { type: BLOCK_TYPES.COLUMN_LIST, key: 'cols3', label: '3 colunas', description: 'Texto lado a lado',         icon: '▥',  group: 'Avançado', make: () => createColumns(3) },
  { type: BLOCK_TYPES.DIVIDER,   label: 'Divisor',           description: 'Linha separadora',                icon: '—',  group: 'Avançado' },
].map(item => ({ key: item.type, ...item }))

/** "Título" encontra com "titulo". */
export const plain = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function SlashMenu({ rect, query, onSelect, onClose }) {
  const items = useMemo(() => {
    const q = plain(query)
    if (!q) return BLOCK_CATALOG
    const byLabel = BLOCK_CATALOG.filter(i => plain(i.label).includes(q))
    const byOther = BLOCK_CATALOG.filter(i => !byLabel.includes(i) && plain(`${i.description} ${i.group} ${i.type}`).includes(q))
    return [...byLabel, ...byOther]
  }, [query])

  return <FloatingMenu rect={rect} items={items} title="Tipos de bloco" onSelect={onSelect} onClose={onClose} />
}
