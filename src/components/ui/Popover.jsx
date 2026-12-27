import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

/**
 * Caixa ancorada em um elemento, desenhada por cima de tudo. Por viver no
 * <body>, não é cortada por tabelas e painéis com rolagem.
 */
export default function Popover({ anchorRef, onClose, width = 200, className = '', children }) {
  const boxRef = useRef(null)
  const [pos, setPos] = useState(null)

  useLayoutEffect(() => {
    function place() {
      const a = anchorRef.current?.getBoundingClientRect()
      if (!a) return
      const h = boxRef.current?.offsetHeight ?? 0
      const below = a.bottom + 4
      setPos({
        left: Math.max(8, Math.min(a.left, window.innerWidth - width - 8)),
        top:  below + h > window.innerHeight - 8 ? Math.max(8, a.top - h - 4) : below,
      })
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(boxRef.current)
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [anchorRef, width])

  useEffect(() => {
    function onDown(e) {
      if (!boxRef.current?.contains(e.target) && !anchorRef.current?.contains(e.target)) onClose()
    }
    function onKey(e) {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('mousedown', onDown, true)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('mousedown', onDown, true)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [anchorRef, onClose])

  return createPortal(
    <div
      ref={boxRef}
      className={`escuro fixed z-[65] bg-superficie border border-borda rounded-lg shadow-2xl ${className}`}
      style={{ width, visibility: pos ? 'visible' : 'hidden', ...pos }}
      onClick={e => e.stopPropagation()}
    >
      {children}
    </div>,
    document.body,
  )
}

export function PopoverItem({ danger, children, ...props }) {
  return (
    <button
      type="button" {...props}
      className={`w-full text-left px-3 py-2 text-xs font-sans hover:bg-white/10 flex items-center gap-2 ${danger ? 'text-[#f09090]' : 'text-card'}`}
    >{children}</button>
  )
}
