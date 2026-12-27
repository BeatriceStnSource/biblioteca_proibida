/**
 * FloatingMenu.jsx — Lista flutuante ancorada em um retângulo da tela
 *
 * Base do menu "/", das menções "@" e do menu do bloco. O foco continua no
 * texto; ↑ ↓ Enter Tab e Esc são capturados antes de chegarem ao editor.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

const WIDTH = 272

/** items: [{ key, label, description?, icon?, group?, danger? }] */
export default function FloatingMenu({ rect, items, title, onSelect, onClose }) {
  const [active, setActive] = useState(0)
  const [pos, setPos]       = useState({ left: rect.left, top: rect.bottom + 6 })
  const boxRef              = useRef(null)
  const signature           = items.map(i => i.key).join('|')

  useEffect(() => { setActive(0) }, [signature])

  // Abre para cima quando não cabe embaixo
  useLayoutEffect(() => {
    const height = boxRef.current?.offsetHeight ?? 0
    const below  = rect.bottom + 6
    const top    = below + height > window.innerHeight - 8 ? Math.max(8, rect.top - height - 6) : below
    setPos({ top, left: Math.max(8, Math.min(rect.left, window.innerWidth - WIDTH - 8)) })
  }, [rect, signature])

  useEffect(() => {
    boxRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [active])

  useEffect(() => {
    if (!items.length) return
    function onKey(e) {
      const move = { ArrowDown: 1, ArrowUp: -1 }[e.key]
      if (move) setActive(i => (i + move + items.length) % items.length)
      else if (e.key === 'Enter' || e.key === 'Tab') onSelect(items[Math.min(active, items.length - 1)])
      else if (e.key === 'Escape') onClose()
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    function onDown(e) { if (!boxRef.current?.contains(e.target)) onClose() }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('mousedown', onDown, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('mousedown', onDown, true)
    }
  }, [items, active, onSelect, onClose])

  const groups = useMemo(() => {
    const out = []
    items.forEach((item, index) => {
      if (!out.length || out.at(-1).name !== item.group) out.push({ name: item.group, items: [] })
      out.at(-1).items.push({ item, index })
    })
    return out
  }, [items])

  if (!items.length) return null

  return createPortal(
    <div
      ref={boxRef} role="listbox" aria-label={title}
      className="escuro fixed z-[60] bg-superficie border border-borda rounded-lg shadow-2xl max-h-80 overflow-y-auto py-1 animate-fade-in"
      style={{ ...pos, width: WIDTH }}
      onMouseDown={e => e.preventDefault()}   // mantém o cursor no texto
    >
      {groups.map((g, i) => (
        <div key={i}>
          {g.name && <p className="text-[10px] font-sans font-semibold uppercase tracking-wider text-texto-suave px-3 pt-2 pb-1">{g.name}</p>}
          {g.items.map(({ item, index }) => (
            <button
              key={item.key} type="button" role="option"
              aria-selected={index === active} data-active={index === active}
              onMouseMove={() => setActive(index)}
              onClick={() => onSelect(item)}
              className={`w-full flex items-center gap-3 px-3 py-1.5 text-left ${index === active ? 'bg-ouro/20' : ''}`}
            >
              {item.icon && (
                <span className={`flex items-center justify-center rounded bg-fundo/60 text-card text-sm font-mono shrink-0 ${item.description ? 'w-8 h-8' : 'w-6 h-6'}`}>
                  {item.icon}
                </span>
              )}
              <span className="min-w-0">
                <span className={`block text-sm font-sans truncate ${item.danger ? 'text-[#f09090]' : 'text-card'}`}>{item.label}</span>
                {item.description && <span className="block text-[11px] font-sans text-texto-suave truncate">{item.description}</span>}
              </span>
            </button>
          ))}
        </div>
      ))}
    </div>,
    document.body,
  )
}
