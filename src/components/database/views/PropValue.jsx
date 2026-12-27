import { PROPERTY_TYPES as P } from '../../../lib/constants.js'
import { getPropValue, formatPropertyValue } from '../../../lib/database.js'
import { isEmptyValue } from '../../../lib/propValue.js'
import { Tag } from '../PropertyCell.jsx'

/** Valor resumido, só leitura, para lista, galeria e quadro. */
export default function PropValue({ item, prop, showName = false }) {
  const value = getPropValue(item, prop)
  if (isEmptyValue(value) || (prop.type === P.CHECKBOX && !value)) return null

  if ([P.SELECT, P.STATUS, P.MULTISELECT].includes(prop.type)) {
    const chosen = (prop.options ?? []).filter(o => [value].flat().includes(o.id))
    if (!chosen.length) return null
    return <span className="inline-flex flex-wrap gap-1">{chosen.map(o => <Tag key={o.id} name={o.name} color={o.color} />)}</span>
  }
  const text = prop.type === P.CHECKBOX ? `✓ ${prop.name}` : formatPropertyValue(value, prop)
  return (
    <span className="text-xs font-sans text-texto-suave truncate max-w-[14rem]" title={`${prop.name}: ${text}`}>
      {showName && prop.type !== P.CHECKBOX ? `${prop.name}: ` : ''}{text}
    </span>
  )
}

/** Propriedades mostradas em cartões: visíveis na view, sem título e capa. */
export function cardProps(schema, view, max, except = []) {
  const hidden = new Set([...(view.hiddenProperties ?? []), ...except])
  return schema.properties.filter(p => p.type !== P.TITLE && p.type !== P.IMAGE && !hidden.has(p.id)).slice(0, max)
}
