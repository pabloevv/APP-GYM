import { Sparkles, ArrowRight } from 'lucide-react';

export function GeneratePlan({
  onOpenWizard,
}: {
  onSave?: (plan: any) => void;
  onProfile?: () => void;
  onOpenWizard?: () => void;
}) {
  return (
    <section className="panel generate-plan-banner">
      <div className="generate-plan-banner-content">
        <div className="generate-plan-badge">
          <Sparkles size={15} /> Algoritmo inteligente
        </div>
        <h2>Crea tu rutina personalizada</h2>
        <p>
          El nuevo algoritmo diseña un plan a tu medida paso a paso según tus objetivos, nivel, fisiología, lesiones y equipamiento real.
        </p>
      </div>
      <button
        type="button"
        className="primary-button wizard-trigger-btn"
        onClick={onOpenWizard}
      >
        <Sparkles size={16} /> Crear rutina paso a paso <ArrowRight size={16} />
      </button>
    </section>
  );
}
