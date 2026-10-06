import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Info, RefreshCw } from 'lucide-react';

export class NutritionBoundary extends Component<
  { children: ReactNode; onEditProfile: () => void },
  { failed: boolean; attempt: number }
> {
  state = { failed: false, attempt: 0 };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('No se pudo mostrar nutrición.', error, info.componentStack);
  }

  render() {
    if (this.state.failed) return <div className="nutrition-page">
      <section className="nut-panel nut-load-error" role="alert">
        <Info size={24} aria-hidden="true"/>
        <h2>No pudimos abrir tu espacio de nutrición</h2>
        <p>Vuelve a intentarlo para recargar tus datos. También puedes volver a Mi perfil.</p>
        <div className="nut-load-error-actions">
          <button type="button" className="secondary-button" onClick={()=>this.setState(previous=>({failed:false,attempt:previous.attempt+1}))}><RefreshCw size={17} aria-hidden="true"/>Reintentar conexión</button>
          <button type="button" className="text-button" onClick={this.props.onEditProfile}>Mi perfil</button>
        </div>
      </section>
    </div>;
    return <div key={this.state.attempt}>{this.props.children}</div>;
  }
}
