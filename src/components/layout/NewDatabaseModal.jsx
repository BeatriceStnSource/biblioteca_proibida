import { useState } from 'react'
import Modal from '../ui/Modal.jsx'

const QUICK_ICONS = ['🗂️','📚','🎭','🎬','🎵','🌍','📝','⭐','🏆','💡']

export default function NewDatabaseModal({ onConfirm, onClose }) {
  const [title, setTitle] = useState('')
  const [icon, setIcon]   = useState(QUICK_ICONS[0])
  const [busy, setBusy]   = useState(false)

  async function submit(e) {
    e.preventDefault()
    if (!title.trim() || busy) return
    setBusy(true)
    try { await onConfirm({ title: title.trim(), icon }) } finally { setBusy(false) }
  }

  return (
    <Modal onClose={onClose}>
      <form onSubmit={submit} className="bg-superficie border border-borda rounded-2xl p-6 w-full max-w-sm shadow-2xl">
        <h2 className="font-serif text-xl text-card font-semibold mb-4">Nova Estante</h2>
        <div className="flex flex-wrap gap-2 mb-4">
          {QUICK_ICONS.map(e => (
            <button
              key={e} type="button" onClick={() => setIcon(e)} aria-pressed={icon === e}
              className={`text-2xl p-1.5 rounded transition-colors ${icon === e ? 'bg-ouro/20 ring-1 ring-ouro' : 'hover:bg-white/10'}`}
            >
              {e}
            </button>
          ))}
        </div>
        <input
          autoFocus value={title} onChange={e => setTitle(e.target.value)}
          placeholder="Nome da estante…" className="input-biblioteca w-full mb-4"
        />
        <div className="flex gap-3">
          <button disabled={!title.trim() || busy} className="flex-1 btn-primario">{busy ? 'Criando…' : 'Criar estante'}</button>
          <button type="button" onClick={onClose} className="flex-1 btn-secundario">Cancelar</button>
        </div>
      </form>
    </Modal>
  )
}
