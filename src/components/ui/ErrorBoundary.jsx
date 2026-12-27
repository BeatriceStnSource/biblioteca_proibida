import React from 'react'

/** Mostra o erro em vez de deixar a tela branca. resetKey limpa ao navegar. */
export default class ErrorBoundary extends React.Component {
  state = { error: null }

  static getDerivedStateFromError(error) { return { error } }

  componentDidCatch(error, info) { console.error('[Erro de tela]', error, info.componentStack) }

  componentDidUpdate(prev) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null })
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="h-full min-h-[50vh] flex flex-col items-center justify-center gap-4 p-6 text-center bg-fundo">
        <span className="text-5xl">📕</span>
        <p className="font-serif text-card text-xl">Algo deu errado nesta tela</p>
        <p className="font-mono text-xs text-texto-suave max-w-lg break-words">{String(this.state.error?.message ?? this.state.error)}</p>
        <div className="flex gap-2">
          <button className="btn-primario" onClick={() => this.setState({ error: null })}>Tentar de novo</button>
          <button className="btn-secundario" onClick={() => window.location.reload()}>Recarregar</button>
        </div>
      </div>
    )
  }
}
