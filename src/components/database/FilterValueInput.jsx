import { PROPERTY_TYPES as P } from '../../lib/constants.js'
import { DATE_TYPES } from '../../lib/propValue.js'

const CLASS = 'text-xs bg-transparent border border-borda rounded px-2 py-1 outline-none text-card focus:border-ouro'

/** Campo de valor de um filtro ou regra de cor, conforme o tipo. */
export default function FilterValueInput({ prop, value, onChange }) {
  if (!prop) return null

  if ([P.SELECT, P.STATUS, P.MULTISELECT].includes(prop.type)) {
    return (
      <select value={value ?? ''} onChange={e => onChange(e.target.value)} aria-label="Valor" className={CLASS}>
        <option value="">— selecione —</option>
        {(prop.options ?? []).map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    )
  }
  const type = DATE_TYPES.includes(prop.type) ? 'date' : [P.NUMBER, P.ROLLUP].includes(prop.type) ? 'number' : 'text'
  return (
    <input
      type={type} value={value ?? ''} onChange={e => onChange(e.target.value)} placeholder="valor" aria-label="Valor"
      className={`${CLASS} [color-scheme:dark] ${type === 'text' ? 'flex-1 min-w-[6rem]' : ''}`}
    />
  )
}
