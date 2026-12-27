export default function Loading({ icon = '📚', full = false }) {
  return (
    <div className={`${full ? 'min-h-dvh' : 'h-full min-h-[40vh]'} bg-fundo flex items-center justify-center`} role="status" aria-label="Carregando">
      <span className="text-4xl animate-pulse">{icon}</span>
    </div>
  )
}
