import { Component, type ReactNode } from 'react';

export class RenderBoundary extends Component<{ children: ReactNode; onRetry?: () => void; navigation?: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <><section className="workspace-recovery" role="alert">
      <h1>No pudimos mostrar esta pantalla</h1>
      <p>Tus datos guardados siguen disponibles. Puedes reintentar o abrir otra sección.</p>
      <button className="primary-button" onClick={() => { this.setState({ failed: false }); this.props.onRetry?.(); }}>Reintentar pantalla</button>
    </section>{this.props.navigation}</>;
  }
}
