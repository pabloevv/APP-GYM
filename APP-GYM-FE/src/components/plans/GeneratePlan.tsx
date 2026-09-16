import { IconSparkles, IconArrowRight } from '@tabler/icons-react';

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
          <IconSparkles size={15} /> Algoritmo inteligente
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
        <IconSparkles size={16} /> Crear rutina paso a paso <IconArrowRight size={16} />
      </button>
    </section>
  );
}
