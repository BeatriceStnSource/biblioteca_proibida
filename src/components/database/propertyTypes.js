import { PROPERTY_TYPES as P } from '../../lib/constants.js'

export const PROP_TYPE_LABELS = {
  [P.TITLE]:        { icon: '🔤', label: 'Título' },
  [P.TEXT]:         { icon: '📝', label: 'Texto' },
  [P.NUMBER]:       { icon: '#',  label: 'Número' },
  [P.SELECT]:       { icon: '🔘', label: 'Seleção' },
  [P.MULTISELECT]:  { icon: '🏷️', label: 'Multi-seleção' },
  [P.STATUS]:       { icon: '📊', label: 'Status' },
  [P.CHECKBOX]:     { icon: '☑️', label: 'Checkbox' },
  [P.DATE]:         { icon: '📅', label: 'Data' },
  [P.URL]:          { icon: '🔗', label: 'URL' },
  [P.EMAIL]:        { icon: '✉️', label: 'E-mail' },
  [P.PHONE]:        { icon: '📞', label: 'Telefone' },
  [P.RELATION]:     { icon: '↗️', label: 'Relação' },
  [P.ROLLUP]:       { icon: '∑',  label: 'Rollup' },
  [P.FORMULA]:      { icon: 'ƒ',  label: 'Fórmula' },
  [P.UNIQUE_ID]:    { icon: '🆔', label: 'ID único' },
  [P.FILE]:         { icon: '📎', label: 'Arquivo' },
  [P.IMAGE]:        { icon: '🖼️', label: 'Imagem' },
  [P.PLACE]:        { icon: '📍', label: 'Local' },
  [P.PERSON]:       { icon: '👤', label: 'Pessoa' },
  [P.CREATED_TIME]: { icon: '⏱️', label: 'Criado em' },
  [P.EDITED_TIME]:  { icon: '⏱️', label: 'Editado em' },
  [P.CREATED_BY]:   { icon: '👤', label: 'Criado por' },
  [P.EDITED_BY]:    { icon: '👤', label: 'Editado por' },
}

/** Todos menos Título (um por estante) e Pessoa (não há lista de pessoas). */
export const CREATABLE_TYPES = [
  P.TEXT, P.NUMBER, P.SELECT, P.MULTISELECT, P.STATUS, P.CHECKBOX, P.DATE,
  P.URL, P.EMAIL, P.PHONE, P.PLACE, P.IMAGE, P.FILE,
  P.RELATION, P.ROLLUP, P.FORMULA, P.UNIQUE_ID,
  P.CREATED_TIME, P.EDITED_TIME, P.CREATED_BY, P.EDITED_BY,
]
