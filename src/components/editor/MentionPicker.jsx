/**
 * MentionPicker.jsx — "@" insere um link para outra página ou estante
 */

import { useMemo } from 'react'
import FloatingMenu from './FloatingMenu.jsx'
import { plain } from './SlashMenu.jsx'
import { useNavigation } from '../../contexts/NavigationContext.jsx'
import { useLibrary } from '../../contexts/LibraryContext.jsx'

/** onSelect({ label, path }) */
export default function MentionPicker({ rect, query, onSelect, onClose }) {
  const { pages, databases } = useNavigation()
  const { libId } = useLibrary()

  const items = useMemo(() => {
    const q = plain(query.trim())
    return [
      ...pages.map(p => ({
        key: p.id, label: p.title || 'Sem título', icon: p.icon || '📄', group: 'Páginas',
        path: `/biblioteca/${libId}/pagina/${p.id}`,
      })),
      ...databases.map(d => ({
        key: d.folderId, label: d.schema.title, icon: d.schema.icon || '🗂️', group: 'Estantes',
        path: `/biblioteca/${libId}/database/${d.folderId}`,
      })),
    ].filter(i => !q || plain(i.label).includes(q)).slice(0, 12)
  }, [query, pages, databases, libId])

  return <FloatingMenu rect={rect} items={items} title="Mencionar" onSelect={onSelect} onClose={onClose} />
}
