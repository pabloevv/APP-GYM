import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronDown, HeartPulse, Settings2, ShieldCheck, Utensils } from 'lucide-react';
import type { NutritionPlan, NutritionProfile } from './types';
import { nutritionApi } from './api';
import { NutritionSelect } from './NutritionSelect';
import type { NutritionOption } from './NutritionSelect';

const goals: NutritionOption[] = [
  ['nutrition', 'Comer mejor', 'Encontrar comidas equilibradas que encajen en mi día.'],
  ['fat-loss', 'Perder grasa', 'Cambiar mis hábitos con un plan que pueda mantener.'],
  ['recomposition', 'Perder grasa y ganar músculo', 'Acompañar mi entrenamiento de fuerza.'],
  ['muscle-gain', 'Ganar músculo', 'Comer lo necesario para apoyar mi entrenamiento.'],
  ['maintenance', 'Mantenerme como estoy', 'Cuidar mi alimentación y mantener mi peso.'],
  ['performance', 'Apoyar mi rendimiento', 'Adaptar las comidas a mi actividad deportiva.'],
  ['healthy-gain', 'Subir de peso', 'Aumentar mi peso con una alimentación organizada.'],
];
const health = [['pregnancy', 'Embarazo'], ['breastfeeding', 'Lactancia'], ['eating-disorder', 'Trastorno alimentario activo'], ['kidney', 'Enfermedad renal significativa'], ['liver', 'Enfermedad hepática significativa'], ['insulin-diabetes', 'Diabetes tratada con insulina'], ['hypoglycemia-medication', 'Medicación con riesgo de bajadas de azúcar'], ['heart-failure', 'Insuficiencia cardíaca'], ['cancer-treatment', 'Tratamiento activo de cáncer'], ['bariatric', 'Cirugía bariátrica reciente'], ['medical-nutrition', 'Otra condición que requiere terapia nutricional']];
const behavior = [['food-fear', 'Miedo a comer fuera del plan'], ['compulsive-weighing', 'Necesidad de pesarme constantemente'], ['severe-restriction', 'Comer muy poco de forma repetida'], ['binge', 'Episodios de atracón'], ['purging', 'Provocarme el vómito o usar laxantes para compensar lo que comí'], ['compensatory-exercise', 'Hacer ejercicio para compensar lo que comí'], ['food-guilt', 'Culpa intensa al comer'], ['calorie-anxiety', 'Ansiedad intensa por las calorías'], ['escalating-restriction', 'Necesidad de restringir cada vez más lo que como']];
const reds = [['fatigue', 'Cansancio persistente'], ['performance-decline', 'Me cuesta más rendir al entrenar'], ['recurrent-injury', 'Lesiones frecuentes'], ['menstrual-change', 'Cambios en la menstruación (opcional)'], ['low-libido', 'Menos deseo sexual (opcional)'], ['poor-sleep', 'Duermo mal'], ['poor-recovery', 'Me cuesta recuperarme después de entrenar']];
const screeningSections = [
  {
    id: 'health', key: 'safetyConditions' as const, icon: ShieldCheck,
    title: 'Primero, cuidemos tu salud', items: health,
    description: 'Algunas condiciones necesitan una alimentación adaptada por un profesional. Marca las que tengas actualmente o que un profesional te haya indicado.',
    effect: 'Si marcas alguna, te ofreceremos orientación general y recomendaremos atención profesional, sin metas automáticas de calorías.',
  },
  {
    id: 'food', key: 'behaviorFlags' as const, icon: Utensils,
    title: '¿Cómo te sientes con la comida?', items: behavior,
    description: 'El plan también debe cuidar cómo te sientes al comer. Marca las situaciones que te ocurran de forma recurrente o te generen malestar, aunque no tengas un diagnóstico.',
    effect: 'Si marcas alguna, priorizaremos hábitos y apoyo profesional, sin metas de calorías ni seguimiento numérico.',
  },
  {
    id: 'recovery', key: 'redsSymptoms' as const, icon: HeartPulse,
    title: '¿Cómo van tu energía y recuperación?', items: reds,
    description: 'No hace falta ser atleta para responder. Marca las señales que notes de forma persistente o repetida en tu día a día o al hacer ejercicio; no necesitas conocer su causa.',
    effect: 'Según las señales y tu actividad, podemos recomendar una evaluación profesional y ofrecer orientación sin metas de calorías. Las preguntas opcionales se pueden omitir.',
  },
];
const structures: NutritionOption[] = [
  ['1', 'A mi manera', 'Yo elijo mis comidas con orientaciones generales.'],
  ['2', 'Una guía flexible', 'Ideas sencillas que puedo adaptar a mi día.'],
  ['3', 'Opciones para elegir', 'Varias comidas con porciones orientativas.'],
  ['4', 'Un menú organizado', 'Prefiero saber qué comer y a qué hora.'],
  ['5', 'Todo al detalle', 'Quiero cantidades en gramos y preparación precisa.'],
];
const activities: NutritionOption[] = [
  ['sedentary', 'Paso casi todo el día sentado', 'Me muevo poco y hago poco o ningún ejercicio.'],
  ['light', 'Me muevo un poco', 'Camino o hago ejercicio suave algunos días.'],
  ['moderate', 'Me mantengo activo', 'Combino movimiento diario con ejercicio regular.'],
  ['high', 'Me muevo mucho', 'Tengo un trabajo físico o entrenamientos exigentes frecuentes.'],
  ['very-high', 'Mi actividad es muy exigente', 'Combino mucho esfuerzo físico diario con entrenamiento intenso.'],
];
const trackingOptions: NutritionOption[] = [
  ['none', 'Sin contar calorías', 'Prefiero centrarme en mis hábitos.'],
  ['portions', 'Con porciones a ojo', 'Uso medidas caseras, sin pesar cada alimento.'],
  ['calories-protein', 'Calorías y proteína', 'Quiero llevar un registro de estas dos cantidades.'],
  ['macros', 'Proteína, grasas y carbohidratos', 'Quiero registrar los tres nutrientes principales.'],
  ['grams', 'Cantidades exactas', 'Me resulta cómodo pesar los alimentos en gramos.'],
];
const phases = ['Bienestar', 'Sobre ti', 'Tu comida', 'Tu plan'];
const steps = [
  { phase: 0, title: screeningSections[0].title, intro: 'Empezamos con tres revisiones breves para adaptar el tipo de plan. Tus respuestas no son un diagnóstico.' },
  { phase: 0, title: screeningSections[1].title, intro: 'Comer bien también debería sentirse bien. Esta parte nos ayuda a elegir una guía adecuada para ti.' },
  { phase: 0, title: screeningSections[2].title, intro: 'Última revisión de bienestar. Piensa en cómo te has sentido últimamente.' },
  { phase: 1, title: '¿Qué te gustaría conseguir?', intro: 'Elige lo que más te importa hoy. No necesitas saber de nutrición para empezar.' },
  { phase: 1, title: 'Cuéntanos cómo te mueves', intro: 'Cuenta tu día completo: trabajo, paseos y ejercicio. No necesitas entrenar como un profesional.' },
  { phase: 2, title: 'Comidas que se parezcan a ti', intro: 'Partamos de lo que ya comes. Puedes dar ejemplos sencillos, sin cantidades ni calorías.' },
  { phase: 2, title: '¿Hay alimentos que debamos evitar?', intro: 'Distinguir una alergia de una preferencia nos ayuda a filtrar las opciones para ti.' },
  { phase: 2, title: 'Hagámoslo fácil en tu día a día', intro: 'Ajusta el tiempo y el presupuesto a tu realidad. No hace falta saber cocinar mucho.' },
  { phase: 3, title: '¿Cómo prefieres que te acompañemos?', intro: 'Elige cuánta ayuda quieres. Tener más instrucciones no significa comer menos.' },
  { phase: 3, title: 'Así empieza tu estrategia', intro: 'Revisa si encaja contigo. Ajusta tus preferencias antes de guardar.' },
];
const dayNames = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const labelFor = (options: readonly NutritionOption[], value: string | number) => options.find(option => option[0] === String(value))?.[1] ?? String(value);

interface Props { initial: NutritionProfile; busy: boolean; onSave: (p: NutritionProfile) => Promise<void>; onCancel: () => void; onEditProfile: () => void }

export function ProfileWizard({ initial, busy, onSave, onCancel, onEditProfile }: Props) {
  const [p, setP] = useState(initial);
  const [step, setStep] = useState(0);
  const [preview, setPreview] = useState<NutritionPlan | null>(null);
  const [error, setError] = useState('');
  const [previewing, setPreviewing] = useState(false);
  const [editingReview, setEditingReview] = useState(false);
  const reviewSnapshot = useRef<{ profile: NutritionProfile; plan: NutritionPlan } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(0);
  const bodyComplete = p.age != null && p.heightCm != null && p.weightKg != null;
  const current = steps[step];
  const screening = step < 3 ? screeningSections[step] : null;
  const set = <K extends keyof NutritionProfile>(key: K, value: NutritionProfile[K]) => {
    setP(old => ({ ...old, [key]: value }));
    setPreview(null);
    setError('');
  };

  useEffect(() => {
    if (previousStep.current === step) return;
    previousStep.current = step;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [step]);

  const number = (key: keyof NutritionProfile, label: string, min: number, max: number, optional = false, hint?: string) => <label className="nut-field" key={key}>
    <span>{label}{optional && <small className="nut-optional-label">Opcional</small>}</span>
    <input type="number" inputMode="decimal" min={min} max={max} step="any" required={!optional} value={p[key] == null ? '' : String(p[key])} onChange={event => set(key, (event.target.value === '' && optional ? null : Number(event.target.value)) as never)} />
    {hint && <small className="nut-field-hint">{hint}</small>}
  </label>;
  const text = (key: keyof NutritionProfile, label: string, multiline = false, placeholder?: string) => <label className={`nut-field ${multiline ? 'nut-span' : ''}`} key={key}>
    <span>{label}<small className="nut-optional-label">Opcional</small></span>
    {multiline ? <textarea rows={3} placeholder={placeholder} value={Array.isArray(p[key]) ? (p[key] as string[]).join('\n') : String(p[key])} onChange={event => set(key, (Array.isArray(p[key]) ? event.target.value.split('\n') : event.target.value) as never)} /> : <input placeholder={placeholder} value={String(p[key])} onChange={event => set(key, event.target.value as never)} />}
    {multiline && Array.isArray(p[key]) && <small className="nut-field-hint">Escribe un alimento o una comida por línea.</small>}
  </label>;
  const select = (key: keyof NutritionProfile, label: string, options: readonly NutritionOption[]) => <NutritionSelect key={key} label={label} value={String(p[key])} options={options} onChange={value => set(key, (typeof p[key] === 'number' ? Number(value) : value) as never)} />;
  const check = (key: keyof NutritionProfile, label: string, describedBy?: string) => <label className="nut-check" key={key}><input type="checkbox" aria-describedby={describedBy} checked={Boolean(p[key])} onChange={event => set(key, event.target.checked as never)} /><span>{label}</span></label>;
  const choices = (key: keyof NutritionProfile, items: string[][]) => <div className="nut-check-grid">{items.map(([id, label]) => <label className="nut-check" key={id}><input type="checkbox" checked={(p[key] as string[]).includes(id)} onChange={event => set(key, (event.target.checked ? [...(p[key] as string[]), id] : (p[key] as string[]).filter(value => value !== id)) as never)} /><span>{label}</span></label>)}</div>;
  const cards = (key: keyof NutritionProfile, label: string, options: readonly NutritionOption[], compact = false) => <fieldset className={`nut-card-field ${compact ? 'nut-card-field-compact' : ''}`}>
    <legend>{label}</legend><div className="nut-option-cards">{options.map(([value, title, description]) => <label className="nut-option-card" key={value}>
      <input type="radio" name={`nutrition-${key}`} value={value} checked={String(p[key]) === value} onChange={() => set(key, (typeof p[key] === 'number' ? Number(value) : value) as never)} />
      <span className="nut-option-copy"><strong>{title}</strong>{description && <small>{description}</small>}</span>
      <span className="nut-option-indicator" aria-hidden="true">{String(p[key]) === value && <Check size={15} />}</span>
    </label>)}</div>
  </fieldset>;
  const weekdays = (key: 'trainingDays' | 'restaurantDays' | 'cafeteriaDays', label: string) => <fieldset className="nut-weekday-field"><legend>{label}</legend><div className="nut-day-picker">{['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((day, index) => <button type="button" key={day} aria-label={dayNames[index]} aria-pressed={p[key].includes(index)} onClick={() => set(key, p[key].includes(index) ? p[key].filter(value => value !== index) : [...p[key], index])}>{day}</button>)}</div></fieldset>;

  async function review() {
    setError(''); setPreviewing(true);
    try { setPreview(await nutritionApi.preview(p)); setEditingReview(false); reviewSnapshot.current = null; setStep(9); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo revisar el plan. Inténtalo de nuevo.'); }
    finally { setPreviewing(false); }
  }
  const edit = (target: number) => {
    if (!preview) return;
    reviewSnapshot.current = { profile: p, plan: preview };
    setEditingReview(true); setStep(target);
  };
  function back() {
    setError('');
    if (editingReview && reviewSnapshot.current) {
      setP(reviewSnapshot.current.profile); setPreview(reviewSnapshot.current.plan);
      reviewSnapshot.current = null; setEditingReview(false); setStep(9);
    } else if (step > 0) setStep(step - 1);
    else onCancel();
  }
  const nextLabel = busy ? 'Guardando…' : previewing ? 'Preparando tu resumen…' : step === 9 ? 'Guardar mi estrategia' : editingReview ? 'Actualizar resumen' : step === 8 ? 'Ver mi estrategia' : 'Continuar';

  return <section className="nut-wizard nut-panel">
    <div className="nut-wizard-topline"><span className="nut-eyebrow">TU ALIMENTACIÓN, A TU MANERA</span><button type="button" className="text-button" disabled={busy || previewing} onClick={onCancel}>Cerrar</button></div>
    <nav aria-label="Progreso de la configuración" className="nut-wizard-progress">
      <ol className="nut-phase-list">{phases.map((phase, index) => <li key={phase} className={index === current.phase ? 'current' : index < current.phase ? 'done' : ''} aria-current={index === current.phase ? 'step' : undefined}><span aria-hidden="true">{index < current.phase ? <Check size={14} /> : index + 1}</span>{phase}</li>)}</ol>
      <div className="nut-progress-caption"><span>{editingReview ? 'Editando tu resumen' : `Paso ${step + 1} de ${steps.length}`}</span><span>{step < 3 ? `Bienestar · ${step + 1} de 3` : step === 9 ? 'Último paso' : phases[current.phase]}</span></div>
      <progress value={step + 1} max={steps.length} aria-label={`Paso ${step + 1} de ${steps.length}`} />
    </nav>
    <div className="nut-step-heading"><h2 id="nut-current-step-heading" ref={heading} tabIndex={-1}>{current.title}</h2><p>{current.intro}</p></div>
    {error && <p role="alert" className="nut-error">{error}</p>}
    <form aria-busy={busy || previewing} onSubmit={event => {
      event.preventDefault();
      if (busy || previewing || (step === 2 && !p.screenCompleted) || (step === 3 && !bodyComplete)) return;
      if (step === 9) { if (preview) void onSave(p); }
      else if (step === 8 || editingReview) void review();
      else { setError(''); setStep(step + 1); }
    }}>
      <fieldset className="nut-step-content" key={step} disabled={busy || previewing} aria-labelledby="nut-current-step-heading">
        {screening && <div className="nut-form-section nut-screening">
          <fieldset className="nut-screening-group" aria-describedby={`nut-${screening.id}-why nut-${screening.id}-effect`}>
            <legend><span className="nut-screening-title"><screening.icon size={21} aria-hidden="true" /><span>Marca lo que describa tu situación actual</span></span></legend>
            <p className="nut-screening-description" id={`nut-${screening.id}-why`}>{screening.description}</p>
            {choices(screening.key, screening.items)}
            <p className="nut-screening-effect" id={`nut-${screening.id}-effect`}><strong>Cómo influye en tu plan:</strong> {screening.effect}</p>
          </fieldset>
          <p className="nut-skip-note">Si ninguna opción aplica, déjalas sin marcar y continúa.</p>
          {step === 2 && <div className="nut-screening-confirmation">
            {check('screenCompleted', 'Revisé las tres secciones de bienestar y mis respuestas reflejan mi situación actual.', 'nut-screening-confirmation-help')}
            <p id="nut-screening-confirmation-help">Confirma la revisión para continuar, incluso si no marcaste ninguna opción.</p>
          </div>}
        </div>}

        {step === 3 && <div className="nut-form-section">
          {cards('goal', 'Lo que quiero conseguir', goals)}
          <section className="nut-profile-summary" aria-labelledby="nut-profile-summary-title">
            <div className="nut-profile-summary-heading"><div><span className="nut-eyebrow">YA ESTÁ EN TU PERFIL</span><h3 id="nut-profile-summary-title">Estos datos ya los tenemos</h3></div><button type="button" className="text-button" onClick={onEditProfile}><Settings2 size={16} aria-hidden="true" />Mi perfil</button></div>
            <dl><div><dt>Edad</dt><dd>{p.age == null ? 'Sin completar' : `${p.age} años`}</dd></div><div><dt>Estatura</dt><dd>{p.heightCm == null ? 'Sin completar' : `${p.heightCm} cm`}</dd></div><div><dt>Peso actual</dt><dd>{p.weightKg == null ? 'Sin completar' : `${p.weightKg} kg`}</dd></div></dl>
            <p>{bodyComplete ? 'La edad se calcula con tu fecha de nacimiento. Puedes actualizar estos datos en Mi perfil.' : 'Completa tu fecha de nacimiento, estatura y peso en Mi perfil para continuar.'}</p>
          </section>
          {select('sex', 'Dato que usaremos para estimar tus necesidades', [['unspecified', 'Prefiero no elegir', 'Puedes continuar; el tipo de orientación dependerá de los datos disponibles.'], ['male', 'Referencia masculina', 'Usa la variable masculina de la fórmula.'], ['female', 'Referencia femenina', 'Usa la variable femenina de la fórmula.']])}
          <p className="nut-help">Las fórmulas usan estas dos referencias físicas. Esta elección no define tu identidad.</p>
          <details className="nut-disclosure"><summary><span>Mediciones y opciones de cálculo<small>{p.equation === 'mifflin' ? 'Opcional · para quien ya conoce estos datos' : 'Tienes un método de cálculo personalizado'}</small></span><ChevronDown size={18} aria-hidden="true" /></summary><div className="nut-form-grid">
            <p className="nut-help nut-span">Puedes dejar estos valores como están. Usa las mediciones de un profesional si las tienes; no necesitas calcularlas para completar el plan.</p>
            {select('equation', 'Cómo estimar tus necesidades', [['mifflin', 'Estimación general para adultos', 'Fórmula Mifflin–St Jeor.'], ['ten-haaf', 'Estimación para atletas de 18 a 35 años', 'Fórmula Ten Haaf; pensada para esa población.'], ['ten-haaf-ffm', 'Atletas con masa libre de grasa medida', 'Ten Haaf con una medición fiable de masa libre de grasa.'], ['measured', 'Tengo una medición de mi metabolismo', 'Calorimetría indirecta reciente y fiable.']])}
            {number('bodyFatPercent', 'Grasa corporal (%)', 3, 65, true)}
            {number('ffmKg', 'Masa libre de grasa (kg)', 10, 180, true, 'Peso de tu cuerpo sin la grasa, si te lo han medido.')}
            {check('ffmReliable', 'Mi medición de masa libre de grasa se hizo con un método fiable')}
            {number('measuredRmr', 'Gasto en reposo medido (kcal al día)', 500, 5000, true)}
            {check('measuredRmrReliable', 'Mi calorimetría es reciente y fiable')}
            {number('goalWeightKg', 'Peso de referencia que tienes en mente (kg)', 20, 350, true)}
            {number('waistCm', 'Medida de cintura (cm)', 30, 220, true)}
            {number('currentCalories', 'Calorías que comes al día, si las conoces', 300, 10000, true)}
            {text('dietingHistory', '¿Has seguido otras dietas?', true, 'Si quieres, cuéntanos qué te resultó fácil o difícil.')}
            {text('weightHistory', '¿Ha cambiado tu peso últimamente?', true, 'Puedes contar el contexto sin añadir mediciones.')}
          </div></details>
        </div>}

        {step === 4 && <div className="nut-form-section">
          <div className="nut-form-grid">
            {select('activity', '¿Cuánto te mueves en una semana normal?', activities)}
            {select('experience', '¿Cómo va tu experiencia con el ejercicio?', [['beginner', 'Estoy empezando', 'Estoy aprendiendo y creando el hábito.'], ['returning', 'Estoy retomando', 'Vuelvo después de una pausa.'], ['intermediate', 'Ya tengo una rutina', 'Entreno con regularidad.'], ['advanced', 'Tengo mucha experiencia', 'Llevo tiempo entrenando de forma constante.']])}
          </div>
          {weekdays('trainingDays', '¿Qué días haces ejercicios de fuerza?')}
          <p className="nut-help">Por ejemplo: pesas, máquinas o ejercicios con tu propio peso. Si no haces fuerza, deja los días sin marcar.</p>
          <div className="nut-form-grid">
            {number('sessionMinutes', '¿Cuánto suele durar tu entrenamiento? (min)', 0, 360, false, 'Un aproximado está bien. Usa 0 si no entrenas.')}
            {select('cardioDays', '¿Cuántos días haces cardio por semana?', Array.from({ length: 8 }, (_, index): NutritionOption => [String(index), index === 0 ? 'No hago cardio' : `${index} ${index === 1 ? 'día' : 'días'}`, index === 0 ? 'Puedes continuar sin entrenar.' : 'Por ejemplo: caminar rápido, bicicleta, nadar o correr.']))}
          </div>
          <details className="nut-disclosure"><summary><span>Más sobre tu rutina<small>Opcional · horarios, descanso y actividad</small></span><ChevronDown size={18} aria-hidden="true" /></summary><div className="nut-form-grid">
            {text('occupation', 'Trabajo y actividad diaria', false, 'Por ejemplo: oficina y paseos con mi perro')}
            {text('sport', 'Deporte que practicas', false, 'Por ejemplo: fútbol, natación…')}
            {number('averageSteps', 'Pasos diarios, si los conoces', 0, 60000, true)}
            <label className="nut-field">Hora habitual de entrenamiento<input type="time" value={p.trainingTime} onChange={event => set('trainingTime', event.target.value)} /></label>
            {number('sleepHours', '¿Cuántas horas sueles dormir?', 0, 16)}
            {number('hungerScore', '¿Cuánta hambre sueles tener? (1–10)', 1, 10, false, '1 = muy poca · 10 = mucha')}
            {number('performance', '¿Cómo te sientes al entrenar? (1–10)', 1, 10, false, '1 = me cuesta mucho · 10 = rindo muy bien')}
            {select('climate', 'Clima donde haces ejercicio', [['temperate', 'Templado'], ['hot', 'Caluroso']])}
            {select('sweatLevel', '¿Cuánto sudas al hacer ejercicio?', [['normal', 'Lo habitual para mí'], ['high', 'Mucho']])}
          </div></details>
        </div>}

        {step === 5 && <div className="nut-form-section">
          {cards('dietaryPattern', '¿Cómo sueles comer?', [['omnivore', 'Incluyo alimentos de todo tipo', 'Como alimentos vegetales y de origen animal.'], ['vegetarian', 'Como vegetariano', 'Sin carne ni pescado; puedo incluir huevos o lácteos.'], ['vegan', 'Como vegano', 'Solo alimentos de origen vegetal.']])}
          {text('usualMeals', '¿Qué comidas sueles hacer?', true, 'Por ejemplo:\nGallo pinto con huevo en el desayuno\nArroz con pollo en el almuerzo')}
          <div className="nut-form-grid nut-food-examples">
            {text('protectedFoods', '¿Qué alimentos quieres conservar?', true, 'Por ejemplo:\nArroz\nTortillas')}
            {text('dislikedFoods', '¿Qué alimentos no te gustan?', true, 'Por ejemplo:\nBrócoli\nAtún')}
          </div>
          <details className="nut-disclosure"><summary><span>Más sobre tus gustos y costumbres<small>Opcional · nos ayuda a personalizar</small></span><ChevronDown size={18} aria-hidden="true" /></summary><div className="nut-form-grid">
            {select('country', 'País', [['CR', 'Costa Rica'], ['MX', 'México'], ['ES', 'España'], ['US', 'Estados Unidos'], ['CO', 'Colombia'], ['AR', 'Argentina'], ['CL', 'Chile'], ['PE', 'Perú'], ['GT', 'Guatemala'], ['PA', 'Panamá'], ['NI', 'Nicaragua'], ['BR', 'Brasil']])}
            {text('region', 'Región')}{text('preferredCuisine', 'Tipo de cocina que prefieres')}
            {text('yesterdayMeals', '¿Qué comiste ayer?', true)}
            {text('weeklyFoods', 'Alimentos que compras cada semana', true)}
            {text('favoriteFoods', 'Otros alimentos que te gustan', true)}
            {text('availableFoods', 'Si tienes acceso a pocos alimentos, ¿cuáles son?', true)}
            <p className="nut-help nut-span">Deja el último campo vacío si no necesitas limitar las opciones a una lista de alimentos disponibles.</p>
          </div></details>
        </div>}

        {step === 6 && <div className="nut-form-section">
          <fieldset className="nut-card-field"><legend>Alergias alimentarias</legend><p className="nut-help">Marca las que tengas. Si ninguna aplica, continúa sin marcar.</p>{choices('allergies', [['egg', 'Huevo'], ['milk', 'Leche'], ['fish', 'Pescado'], ['shellfish', 'Mariscos'], ['peanut', 'Maní'], ['tree-nut', 'Frutos secos'], ['soy', 'Soya'], ['wheat', 'Trigo'], ['gluten', 'Gluten'], ['sesame', 'Sésamo'], ['other', 'Otra alergia: necesita revisión individual']])}</fieldset>
          <fieldset className="nut-card-field"><legend>Intolerancias</legend>{choices('intolerance', [['lactose', 'Lactosa'], ['gluten', 'Gluten'], ['other', 'Otra intolerancia: necesita revisión individual']])}</fieldset>
          {text('religiousRestrictions', 'Alimentos que evitas por motivos religiosos', false, 'Por ejemplo: cerdo')}
        </div>}

        {step === 7 && <div className="nut-form-section">
          <div className="nut-form-grid">
            {select('budgetLevel', '¿Qué presupuesto te resulta cómodo?', [['1', 'Lo más económico posible', 'Priorizar alimentos básicos y de bajo costo.'], ['2', 'Económico', 'Cuidar el gasto con algo de variedad.'], ['3', 'Intermedio', 'Equilibrar precio y variedad.'], ['4', 'Flexible', 'Puedo gastar algo más en mis preferencias.'], ['5', 'Amplio', 'El precio no es mi principal limitación.']])}
            {number('maxPrepTime', 'Minutos para armar cada comida', 1, 180, false, 'Con ingredientes ya cocidos. Cocinarlos desde cero lleva tiempo adicional.')}
          </div>
          {select('cookingBurden', '¿Cuánto te apetece cocinar?', [['minimal', 'Lo mínimo posible', 'Montar comidas con ingredientes listos.'], ['low', 'Un poco', 'Preparaciones rápidas y pocos pasos.'], ['moderate', 'Un rato está bien', 'Puedo dedicar algo de tiempo a cocinar.'], ['enjoy', 'Me gusta cocinar', 'Disfruto preparar recetas con más pasos.']])}
          {check('mealPrep', 'Me viene bien cocinar una vez para varias comidas')}
          {check('familyMeals', 'Suelo comer lo que se prepara en casa para todos')}
          <details className="nut-disclosure"><summary><span>Mi cocina y mis compras<small>Equipo, experiencia y organización</small></span><ChevronDown size={18} aria-hidden="true" /></summary><div className="nut-form-grid">
            {select('cookingSkill', '¿Cómo te llevas con la cocina?', [['minimal', 'Estoy aprendiendo', 'Prefiero tareas muy sencillas.'], ['basic', 'Me defiendo con lo básico', 'Puedo preparar comidas simples.'], ['confident', 'Cocino con confianza', 'Me siento cómodo siguiendo recetas.']])}
            {number('cookDaysPerWeek', 'Días que quieres cocinar por semana', 0, 7)}
            {number('shoppingFrequency', '¿Cada cuántos días haces compras?', 1, 30)}
            <fieldset className="nut-card-field nut-span"><legend>¿Qué tienes disponible para cocinar?</legend>{choices('kitchenEquipment', [['stove', 'Cocina / sartén'], ['microwave', 'Microondas'], ['refrigerator', 'Refrigerador'], ['oven', 'Horno'], ['blender', 'Licuadora']])}</fieldset>
            {check('prefersRecipes', 'Me gustaría incluir recetas además de comidas simples')}
          </div></details>
          <details className="nut-disclosure"><summary><span>Comidas fuera de casa y horarios<small>Adapta el plan a tu semana</small></span><ChevronDown size={18} aria-hidden="true" /></summary><div className="nut-form-section">
            {number('restaurantMealsPerWeek', 'Comidas fuera de casa por semana', 0, 21)}
            {weekdays('restaurantDays', 'Días en que sueles comer fuera')}
            {weekdays('cafeteriaDays', 'Días en que comes en el comedor del trabajo o estudio')}
            {text('schedule', 'Horarios u otras cosas que debamos tener en cuenta', true, 'Por ejemplo: almuerzo a las 2 y no tengo microondas en el trabajo.')}
          </div></details>
        </div>}

        {step === 8 && <div className="nut-form-section">
          {cards('dietStructureLevel', 'La guía que me resulta más cómoda', structures)}
          {cards('mealFrequency', '¿En cuántas comidas prefieres repartir tu día?', [2, 3, 4, 5, 6].map((count): NutritionOption => [String(count), String(count)]), true)}
          <p className="nut-help">Cuenta también las meriendas. Elige lo que encaje con tus horarios.</p>
          {select('trackingIntensity', '¿Cómo prefieres llevar el seguimiento?', trackingOptions)}
          <details className="nut-disclosure"><summary><span>Ajustar más detalles<small>Opcional · libertad, variedad y ritmo</small></span><ChevronDown size={18} aria-hidden="true" /></summary><div className="nut-form-grid">
            {select('energyRestriction', 'Si buscas perder grasa, ¿qué ritmo prefieres?', [['conservative', 'Un cambio pequeño', 'Ajuste conservador, si corresponde a tu objetivo.'], ['moderate', 'Un cambio moderado', 'Un ajuste intermedio, si es adecuado para ti.'], ['higher', 'Un cambio mayor', 'Solo se aplicará si la evaluación lo permite.']])}
            {select('foodRigidity', 'Libertad para cambiar alimentos', [['very-flexible', 'Quiero mucha libertad'], ['flexible', 'Libertad con algo de guía'], ['structured', 'Prefiero opciones definidas'], ['highly-structured', 'Prefiero seguir una lista concreta']])}
            {select('mealStructure', 'Cómo elegir las comidas', [['self-selected', 'Yo las construyo'], ['templates', 'Con una base que puedo adaptar'], ['choices', 'Elijo entre varias opciones'], ['mostly-fixed', 'Con un menú casi fijo'], ['scheduled', 'Con un menú y horarios']])}
            {number('usualMealFrequency', '¿Cuántas comidas haces al día ahora?', 1, 10)}
            {select('repetition', '¿Te importa repetir comidas?', [['low', 'Prefiero mucha variedad'], ['moderate', 'Puedo repetir algunas'], ['high', 'Repetir me simplifica la vida'], ['batch', 'Quiero preparar varias porciones iguales']])}
            {check('trainingDayVariation', 'Adaptar un poco las comidas entre días de ejercicio y descanso')}
          </div></details>
        </div>}

        {step === 9 && preview && <div className="nut-form-section">
          <div className="nut-review-grid">
            {[
              { title: 'Tu objetivo', value: labelFor(goals, p.goal), target: 3 },
              { title: 'Tu actividad', value: labelFor(activities, p.activity), target: 4 },
              { title: 'Tu alimentación', value: p.dietaryPattern === 'vegan' ? 'Vegana' : p.dietaryPattern === 'vegetarian' ? 'Vegetariana' : 'Alimentos de todo tipo', target: 5 },
              { title: 'Alimentos a evitar', value: p.allergies.length || p.intolerance.length ? `${p.allergies.length} alergias · ${p.intolerance.length} intolerancias` : 'Sin alergias ni intolerancias indicadas', target: 6 },
              { title: 'En tu día a día', value: `Hasta ${p.maxPrepTime} min para armar cada comida`, target: 7 },
              { title: 'Tu estilo', value: `${labelFor(structures, p.dietStructureLevel)} · ${p.mealFrequency} comidas`, target: 8 },
            ].map(item => <div className="nut-review-item" key={item.title}><div><small>{item.title}</small><strong>{item.value}</strong></div><button type="button" className="text-button" disabled={busy} aria-label={`Editar: ${item.title}`} onClick={() => edit(item.target)}>Editar</button></div>)}
          </div>
          <div className="nut-callout"><ShieldCheck size={23} aria-hidden="true" /><div><strong>{preview.safety.calorieTargetsAllowed ? 'Un punto de partida que iremos ajustando' : 'Una guía centrada en tu bienestar'}</strong><p>{preview.safety.calorieTargetsAllowed ? 'Estas estimaciones se revisarán con tu progreso y cómo te sientes.' : 'Tu estrategia será educativa, sin objetivos de calorías. Prioricemos atención individual.'}</p></div></div>
          {preview.safety.reasons.map(reason => <p key={reason} className="nut-help">{reason}</p>)}
          {preview.week.warnings.map(warning => <p className="nut-help" key={warning}>{warning}</p>)}
          {!!preview.mealIdeas?.length && <section><h3>Ideas que podrás elegir para tus comidas</h3><p className="nut-help">Después de guardar, marca lo que tienes en casa y elige qué comer. Cada elección quedará en tu menú.</p><div className="nut-preview-meals">{preview.mealIdeas.map(idea => <div key={idea.recipeId}><strong>{idea.name}</strong><span>{idea.ingredients.map(item => item.name).join(', ')}</span><span>{idea.prepMinutes} min para armar con ingredientes ya cocidos</span></div>)}</div></section>}
          {preview.mealIdeasMessage && !preview.mealIdeas?.length && <p className="nut-help">{preview.mealIdeasMessage}</p>}
          {preview.week.days[0] && <section><h3>Un día de ejemplo para ti</h3><div className="nut-preview-meals">{preview.week.days[0].meals.map(meal => <div key={meal.id}><small>{meal.label}</small><strong>{meal.name}</strong><span>{meal.prepMinutes} min para armar</span></div>)}</div></section>}
          {preview.targets && <details className="nut-disclosure"><summary><span>Ver las cantidades orientativas<small>Calorías y proteína estimadas para empezar</small></span><ChevronDown size={18} aria-hidden="true" /></summary><div className="nut-metrics"><div><small>Rango inicial</small><strong>{preview.targets.calorieRange.join('–')}<em>kcal / día</em></strong></div><div><small>Proteína aproximada</small><strong>{preview.targets.proteinTarget}<em>g / día</em></strong></div></div></details>}
          <p className="nut-help">Puedes cambiar tus preferencias después. Las fuentes y sus límites están disponibles en Evidencia.</p>
        </div>}
      </fieldset>
      <div className="nut-wizard-footer">
        {!editingReview && <p className="nut-next-hint">{step === 9 ? 'Todo listo para guardar' : `Después: ${['tu relación con la comida', 'tu energía y recuperación', 'tu objetivo', 'tu actividad diaria', 'tus comidas', 'alergias e intolerancias', 'tu día a día', 'tu estilo de guía', 'tu resumen'][step]}`}</p>}
        <div className="nut-form-actions">
          <button type="button" className="secondary-button" onClick={back} disabled={busy || previewing}><ArrowLeft size={17} aria-hidden="true" />{editingReview ? 'Cancelar cambios' : step ? 'Atrás' : 'Cancelar'}</button>
          <button type="submit" className="primary-button" disabled={busy || previewing || (step === 2 && !p.screenCompleted) || (step === 3 && !bodyComplete) || (step === 9 && !preview)}>{nextLabel}<ArrowRight size={17} aria-hidden="true" /></button>
        </div>
      </div>
    </form>
  </section>;
}
