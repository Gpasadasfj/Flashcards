import { Component, type ReactNode } from 'react'

/** Si algo falla al pintar, muestra el error en vez de dejar la pantalla en blanco. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  render() {
    if (!this.state.error) return this.props.children
    return <FatalError message={this.state.error.message || String(this.state.error)} />
  }
}

export function FatalError({ message }: { message: string }) {
  return (
    <div style={{ padding: '60px 20px', fontFamily: '-apple-system, system-ui, sans-serif' }}>
      <h1 style={{ fontSize: 22, margin: '0 0 8px' }}>Algo ha fallado</h1>
      <p style={{ color: '#666', margin: '0 0 16px' }}>Haz una captura de este mensaje para poder arreglarlo:</p>
      <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', background: '#eee', padding: 12, borderRadius: 10, fontSize: 13 }}>{message}</pre>
      <button onClick={() => location.reload()} style={{ marginTop: 16, padding: '12px 20px', borderRadius: 12, border: 0, background: '#5856D6', color: '#fff', fontSize: 17 }}>
        Recargar
      </button>
    </div>
  )
}
