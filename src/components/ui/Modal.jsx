import { useEffect, useRef } from 'react'

/** Fundo escuro + fechamento por Esc ou clique fora. */
export default function Modal({ onClose, children, className = '', align = 'center' }) {
  const pressedOutside = useRef(false)

  useEffect(() => {
    function onKey(e) { if (e.key === 'Escape' && !e.defaultPrevented) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      role="dialog"
      aria-modal="true"
      className={`escuro fixed inset-0 z-50 flex justify-center p-4 bg-black/70 animate-fade-in ${align === 'top' ? 'items-start pt-[12vh]' : 'items-center'} ${className}`}
      // Arrastar uma seleção de texto para fora do painel não deve fechar
      onMouseDown={e => { pressedOutside.current = e.target === e.currentTarget }}
      onClick={e => { if (e.target === e.currentTarget && pressedOutside.current) onClose() }}
    >
      {children}
    </div>
  )
}
