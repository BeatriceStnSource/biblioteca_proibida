import { useAuth } from '../../contexts/AuthContext.jsx'

/**
 * O token do Google dura 1 hora e só pode ser renovado com um clique
 * (sem clique, o navegador bloqueia a janela). O que estava sendo salvo
 * continua sozinho depois de reconectar.
 */
export default function SessionBanner() {
  const { expired, signIn, error } = useAuth()
  if (!expired) return null
  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[60] w-max max-w-[92vw] flex items-center gap-3 px-4 py-2.5 rounded-lg shadow-2xl bg-superficie border border-ouro animate-slide-up" role="alert">
      <span className="text-sm font-sans text-card">
        {error ?? 'Sua sessão do Google expirou ou está para expirar. Nada do que você escreveu será perdido.'}
      </span>
      <button onClick={signIn} className="btn-primario shrink-0 py-1.5">Reconectar</button>
    </div>
  )
}
