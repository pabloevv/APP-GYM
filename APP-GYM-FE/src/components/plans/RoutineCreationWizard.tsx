import { useEffect, useRef, useState } from 'react';
import {
  IconActivity as Activity,
  IconAlertCircle as AlertCircle,
  IconArrowDown as ArrowDownToLine,
  IconArrowLeft as ArrowLeft,
  IconArrowRight as ArrowRight,
  IconAward as Award,
  IconBike as Bike,
  IconArrowsExchange as Cable,
  IconCheck as Check,
  IconClock as Clock,
  IconCircleCheck as CheckCircle2,
  IconBarbell as Dumbbell,
  IconFlame as Flame,
  IconHeartbeat as HeartPulse,
  IconHome as Home,
  IconInfoCircle as Info,
  IconLayoutGrid as LayoutGrid,
  IconLoader2 as LoaderCircle,
  IconRefresh as RotateCcw,
  IconStretching as PersonStanding,
  IconShieldExclamation as ShieldAlert,
  IconSparkles as Sparkles,
  IconTargetArrow as Target,
  IconBallVolleyball as Volleyball,
  IconBolt as Zap,
  IconPlayerPlay as PlayerPlay,
  IconChevronUp as ChevronUp,
  IconChevronDown as ChevronDown,
} from '@tabler/icons-react';
import type { Exercise, Plan, RoutineGenerationOptions, SectionId } from '../../types';
import { formatDuration } from '../../lib/storage';
import { isRoutinePreviewExercise, moveRoutinePreviewExercise, replaceRoutinePreviewExercise, routinePreviewAlternatives } from '../../lib/routine-preview';
import { RoutineExerciseReview } from './RoutineExerciseReview';
import {
  fetchUserProfile,
  generateRoutine,
  saveUserProfile,
  type FullProfileResponse,
  type UserInjury,
  type UserProfile,
} from '../../services/api.service';

interface RoutineCreationWizardProps {
  onSave: (plan: Plan) => boolean | void;
  onCancel?: () => void;
  onGoToProfile?: () => void;
  initialWeeks?: number;
}

export const EQUIPMENT_OPTIONS = [
  { key: 'dumbbells', label: 'Mancuernas', description: 'Pesas que sujetas con las manos.', icon: Dumbbell },
  { key: 'bands', label: 'Bandas elásticas', description: 'Ligas o bandas de resistencia.', icon: Activity },
  { key: 'leg-press', label: 'Prensa de piernas', description: 'Máquina para empujar una plataforma con los pies.', icon: PersonStanding },
  { key: 'chest-press', label: 'Máquina de pecho', description: 'Empujas las asas hacia delante al estar sentado.', icon: Dumbbell },
  { key: 'cable-row', label: 'Remo en polea', description: 'Tiras de un cable hacia tu cuerpo.', icon: Cable },
  { key: 'lat-pulldown', label: 'Jalón al pecho', description: 'Tiras de una barra desde arriba hacia el pecho.', icon: ArrowDownToLine },
  { key: 'leg-curl', label: 'Máquina de flexión de piernas', description: 'También llamada curl femoral: doblas las rodillas.', icon: RotateCcw },
  { key: 'bike', label: 'Bicicleta estática', description: 'Bicicleta de ejercicio para usar sin desplazarte.', icon: Bike },
  { key: 'court', label: 'Cancha o espacio despejado', description: 'Espacio para moverte sin obstáculos.', icon: LayoutGrid },
];

export const FITNESS_GOALS: Array<{
  id: string;
  title: string;
  desc: string;
  icon: typeof Target;
}> = [
  { id: 'muscle', title: 'Ganar músculo', desc: 'Trabajar la fuerza para desarrollar tus músculos.', icon: Dumbbell },
  { id: 'recomposition', title: 'Ganar músculo y reducir grasa', desc: 'Combinar trabajo de fuerza y actividad física.', icon: Flame },
  { id: 'strength', title: 'Ser más fuerte', desc: 'Mejorar poco a poco cuánto peso puedes mover.', icon: Zap },
  { id: 'volleyball', title: 'Mejorar en voleibol', desc: 'Prepararte para los movimientos y esfuerzos en la cancha.', icon: Volleyball },
  { id: 'tone', title: 'Sentirme más firme y en forma', desc: 'Trabajar fuerza, resistencia y control del cuerpo.', icon: Activity },
  { id: 'weight-loss', title: 'Ayudar a reducir grasa', desc: 'Mantener el trabajo de fuerza y sumar actividad.', icon: HeartPulse },
  { id: 'home', title: 'Entrenar en casa', desc: 'Aprovechar el espacio y el material que tienes.', icon: Home },
];

const EXPERIENCE_LEVELS: Array<{ id: UserProfile['experienceLevel']; label: string; desc: string }> = [
  { id: 'beginner', label: 'Estoy empezando o volviendo', desc: 'Aún estoy aprendiendo o llevo un tiempo sin entrenar.' },
  { id: 'intermediate', label: 'Entreno con regularidad', desc: 'Conozco los ejercicios básicos y suelo entrenar cada semana.' },
  { id: 'advanced', label: 'Tengo bastante experiencia', desc: 'Llevo varios años entrenando con un plan y buena técnica.' },
];

const WEEK_DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const TRAINING_DAYS: Record<number, number[]> = {
  1: [1], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 4, 5], 6: [1, 2, 3, 4, 5, 6], 7: [1, 2, 3, 4, 5, 6, 7],
};
const validSessionTime = (minutes: number) => Number.isInteger(minutes) && minutes >= 45 && minutes <= 240;
const EQUIPMENT_PRESETS = [
  { id: 'gym', label: 'Gimnasio', keys: ['dumbbells', 'bands', 'leg-press', 'chest-press', 'cable-row', 'lat-pulldown', 'leg-curl', 'bike'] },
  { id: 'home', label: 'Mancuernas y bandas', keys: ['dumbbells', 'bands'] },
  { id: 'minimal', label: 'Solo bandas', keys: ['bands'] },
  { id: 'all', label: 'Todo el equipo', keys: EQUIPMENT_OPTIONS.map((equipment) => equipment.key) },
];

function profileFacts(profile: UserProfile | null) {
  const birthDate = profile?.birthDate;
  const birth = typeof birthDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(birthDate)
    ? new Date(`${birthDate}T00:00:00Z`) : null;
  const validBirth = birth && Number.isFinite(birth.getTime()) && birth.toISOString().slice(0, 10) === birthDate;
  const now = new Date();
  const age = validBirth ? now.getUTCFullYear() - birth.getUTCFullYear()
    - (now.toISOString().slice(5, 10) < birthDate!.slice(5, 10) ? 1 : 0) : null;
  const weight = typeof profile?.weightKg === 'number' && Number.isFinite(profile.weightKg)
    && profile.weightKg >= 20 && profile.weightKg <= 500 ? profile.weightKg : null;
  const height = typeof profile?.heightCm === 'number' && Number.isFinite(profile.heightCm)
    && profile.heightCm >= 50 && profile.heightCm <= 260 ? profile.heightCm : null;
  return { age, weight, height, ready: age !== null && age >= 18 && age <= 100 && weight !== null && height !== null };
}

function hasUsableProfile(data: FullProfileResponse) {
  const profile = data?.profile;
  return !!profile && typeof profile.notes === 'string'
    && ['kg', 'lb'].includes(profile.weightUnit)
    && (profile.birthDate === null || typeof profile.birthDate === 'string')
    && (profile.weightKg === null || typeof profile.weightKg === 'number')
    && (profile.heightCm === null || typeof profile.heightCm === 'number')
    && Array.isArray(profile.availableEquipment) && Array.isArray(profile.sportDays)
    && Array.isArray(data.injuries) && data.injuries.every((injury) => injury
      && typeof injury.id === 'string' && typeof injury.muscleName === 'string'
      && typeof injury.injuryName === 'string' && ['active', 'recovering', 'healed'].includes(injury.status));
}

// Keep a malformed response inside the wizard's recoverable error state.
function hasUsablePreview(plan: Plan) {
  return !!plan && typeof plan.id === 'string' && typeof plan.name === 'string'
    && typeof plan.description === 'string' && Array.isArray(plan.metadata?.warnings)
    && plan.metadata.warnings.every((warning) => typeof warning === 'string')
    && (!plan.metadata.generation || (typeof plan.metadata.generation.progression === 'string'
      && Array.isArray(plan.metadata.generation.sources)
      && plan.metadata.generation.sources.every((source) => source && typeof source.id === 'string'
        && typeof source.title === 'string' && typeof source.url === 'string' && typeof source.scope === 'string')
      && (plan.metadata.generation.alternatives === undefined || (Array.isArray(plan.metadata.generation.alternatives)
        && plan.metadata.generation.alternatives.every(isRoutinePreviewExercise)))))
    && Array.isArray(plan.days) && plan.days.some((day) => day?.week === 1)
    && plan.days.every((day) => day && typeof day.id === 'string' && typeof day.type === 'string'
      && Number.isInteger(day.week) && day.week >= 1 && Number.isInteger(day.day)
      && day.day >= (day.week - 1) * 7 + 1 && day.day <= day.week * 7 && Number.isFinite(day.estimatedMinutes) && day.estimatedMinutes >= 0
      && (day.isRest || (typeof day.availableMinutes === 'number' && validSessionTime(day.availableMinutes)
        && day.estimatedMinutes <= day.availableMinutes))
      && Array.isArray(day.sections) && day.sections.length === 4
      && ['warmup', 'main', 'cardio', 'cooldown'].every((id) => day.sections.some((section) => section?.id === id))
      && day.sections.every((section) => section && typeof section.title === 'string' && Number.isFinite(section.estimatedMinutes)
        && Array.isArray(section.exercises) && section.exercises.every(isRoutinePreviewExercise)));
}

export function RoutineCreationWizard({
  onSave,
  onCancel,
  onGoToProfile,
  initialWeeks = 4,
}: RoutineCreationWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoadError, setProfileLoadError] = useState('');
  const [profileRequest, setProfileRequest] = useState(0);
  const preferencesLoaded = useRef(false);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(step);
  const [injuries, setInjuries] = useState<UserInjury[]>([]);

  // Wizard state: volleyball is a first-class goal
  const [selectedGoal, setSelectedGoal] = useState<string>('recomposition');
  const [experienceLevel, setExperienceLevel] = useState<UserProfile['experienceLevel']>('beginner');
  const [reduceBodyFat, setReduceBodyFat] = useState(false);

  const [trainingDaysPerWeek, setTrainingDaysPerWeek] = useState<number>(3);
  const [sportDays, setSportDays] = useState<number[]>([]);
  const [sessionMinutes, setSessionMinutes] = useState(60);
  const [dailyMinutes, setDailyMinutes] = useState<Partial<Record<number, number>>>({});
  const [cardioPlacement, setCardioPlacement] = useState<RoutineGenerationOptions['cardioPlacement']>('after');

  const [availableEquipment, setAvailableEquipment] = useState<string[]>([]);

  const [weeks, setWeeks] = useState<number>(Math.max(1, Math.min(12, Math.round(initialWeeks) || 4)));
  const [preview, setPreview] = useState<Plan | null>(null);
  const [activePreviewDay, setActivePreviewDay] = useState<number>(1);
  const [previewWeek, setPreviewWeek] = useState(1);
  const [previewUndo, setPreviewUndo] = useState<Plan[]>([]);
  const [previewEditMessage, setPreviewEditMessage] = useState('');
  const [reviewTarget, setReviewTarget] = useState<{ dayId: string; sectionId: SectionId; exerciseId: string; alternatives: boolean } | null>(null);

  // Load existing profile on mount
  useEffect(() => {
    let active = true;
    async function loadData() {
      setLoading(true);
      setProfileLoadError('');
      setPreview(null);
      try {
        const full = await fetchUserProfile();
        if (!active) return;
        if (!hasUsableProfile(full)) {
          throw new Error('No pudimos leer los datos de tu perfil. Vuelve a intentarlo.');
        }
        const p = full.profile;
        setProfile(p);
        if (!preferencesLoaded.current) {
          if (p.athleticGoal === 'volleyball') {
            setSelectedGoal('volleyball');
          } else if (p.fitnessGoal) {
            setSelectedGoal(p.fitnessGoal);
          }
          if (EXPERIENCE_LEVELS.some((level) => level.id === p.experienceLevel)) setExperienceLevel(p.experienceLevel);
          setReduceBodyFat(p.reduceBodyFat === true);
          if (Number.isInteger(p.trainingDaysPerWeek) && p.trainingDaysPerWeek >= 1 && p.trainingDaysPerWeek <= 7) {
            setTrainingDaysPerWeek(p.trainingDaysPerWeek);
          }
          setSportDays(p.sportDays.filter((day) => Number.isInteger(day) && day >= 1 && day <= 7));
          setAvailableEquipment(p.availableEquipment.filter((key) => EQUIPMENT_OPTIONS.some((equipment) => equipment.key === key)));
          preferencesLoaded.current = true;
        }
        setInjuries(full.injuries);
      } catch (err) {
        if (active) setProfileLoadError(err instanceof Error ? err.message : 'No pudimos cargar tu perfil.');
      } finally {
        if (active) setLoading(false);
      }
    }
    loadData();
    return () => {
      active = false;
    };
  }, [profileRequest]);

  useEffect(() => {
    setPreview(null);
    setPreviewUndo([]);
    setPreviewEditMessage('');
    setReviewTarget(null);
  }, [selectedGoal, experienceLevel, reduceBodyFat, trainingDaysPerWeek, sportDays, availableEquipment, weeks, sessionMinutes, dailyMinutes, cardioPlacement]);

  useEffect(() => {
    if (previousStep.current !== step) {
      stepHeading.current?.focus();
      previousStep.current = step;
    }
  }, [step]);

  const facts = profileFacts(profile);
  const activeInjuries = injuries.filter((injury) => injury.status !== 'healed');
  const hasPullEquipment = availableEquipment.some((key) => ['bands', 'dumbbells', 'cable-row', 'lat-pulldown'].includes(key));
  const equipmentReady = availableEquipment.length > 0 && (hasPullEquipment || activeInjuries.length > 0);
  const trainingWeekdays = TRAINING_DAYS[trainingDaysPerWeek];
  const timeReady = validSessionTime(sessionMinutes)
    && trainingWeekdays.every((day) => validSessionTime(dailyMinutes[day] ?? sessionMinutes));
  const hasDailyTimes = trainingWeekdays.some((day) => dailyMinutes[day] !== undefined);

  const toggleEquipment = (key: string) => {
    setAvailableEquipment((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const toggleSportDay = (dayNum: number) => {
    setSportDays((prev) =>
      prev.includes(dayNum) ? prev.filter((d) => d !== dayNum) : [...prev, dayNum].sort()
    );
  };

  async function handleGenerate() {
    if (generating || !facts.ready || !equipmentReady || !timeReady || !FITNESS_GOALS.some((goal) => goal.id === selectedGoal)) return;
    setError('');
    setPreview(null);
    setGenerating(true);

    try {
      const isVolleyball = selectedGoal === 'volleyball';
      const fitnessGoalToSave = (isVolleyball ? 'strength' : selectedGoal) as UserProfile['fitnessGoal'];
      const athleticGoalToSave = isVolleyball ? 'volleyball' : 'none';

      // The profile API replaces the record. Preserve current shared facts and
      // unrelated preferences rather than writing stale values from the wizard.
      const latest = await fetchUserProfile();
      if (!hasUsableProfile(latest)) throw new Error('No pudimos leer tu perfil actualizado. Vuelve a intentarlo.');
      if (!profileFacts(latest.profile).ready) {
        setProfile(latest.profile);
        setStep(2);
        throw new Error('Revisa tu fecha de nacimiento, peso y estatura en Mi perfil antes de continuar.');
      }
      setProfile(latest.profile);
      setInjuries(latest.injuries);
      await saveUserProfile({
        ...latest.profile,
        fitnessGoal: fitnessGoalToSave,
        experienceLevel,
        athleticGoal: athleticGoalToSave,
        reduceBodyFat,
        trainingDaysPerWeek,
        sportDays: isVolleyball ? sportDays : [],
        availableEquipment,
      });

      // 2. Call routine generator endpoint
      const generated = await generateRoutine(weeks, { sessionMinutes, cardioPlacement,
        dailyMinutes: Object.fromEntries(trainingWeekdays.filter((day) => dailyMinutes[day] !== undefined)
          .map((day) => [day, dailyMinutes[day]])) });
      if (!hasUsablePreview(generated)) throw new Error('La rutina llegó incompleta. Tus elecciones siguen aquí; vuelve a generar la vista previa.');
      setPreview(generated);
      setPreviewWeek(1);
      setActivePreviewDay(generated.days.find((day) => day.week === 1 && !day.isRest)?.day ?? 1);
      setPreviewUndo([]);
      setPreviewEditMessage('');
      setStep(5);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo generar la rutina.');
    } finally {
      setGenerating(false);
    }
  }

  const stepTitles = [
    { num: 1, label: 'Tu objetivo', sub: 'Qué quieres conseguir' },
    { num: 2, label: 'Tu semana', sub: 'Un ritmo que puedas seguir' },
    { num: 3, label: 'Tu equipo', sub: 'Lo que tienes disponible' },
    { num: 4, label: 'Revisar', sub: 'Todo a tu medida' },
    { num: 5, label: 'Tu rutina', sub: 'Lista para guardar' },
  ];

  const currentGoalMeta = FITNESS_GOALS.find((g) => g.id === selectedGoal);
  const previewWeeks = [...new Set(preview?.days.map((day) => day.week) ?? [])].sort((a, b) => a - b);
  const previewDays = preview?.days.filter((day) => day.week === previewWeek) || [];
  const selectedPreviewDay = previewDays.find((day) => day.day === activePreviewDay) || previewDays[0];
  const previewDayTitle = selectedPreviewDay?.type
    .replace('Tren superior', 'Parte superior del cuerpo')
    .replace('Tren inferior', 'Piernas');
  const reviewDay = preview?.days.find((day) => day.id === reviewTarget?.dayId);
  const reviewSection = reviewDay?.sections.find((section) => section.id === reviewTarget?.sectionId);
  const reviewExercise = reviewSection?.exercises.find((exercise) => exercise.id === reviewTarget?.exerciseId);

  function commitPreviewEdit(next: Plan, message: string) {
    if (!preview || next === preview) return;
    setPreviewUndo((previous) => [...previous, preview].slice(-30));
    setPreview(next);
    setPreviewEditMessage(message);
  }

  function replacePreviewExercise(candidate: Exercise) {
    if (!preview || !reviewTarget || !reviewExercise) return;
    commitPreviewEdit(replaceRoutinePreviewExercise(preview, reviewTarget.dayId, reviewTarget.sectionId, reviewTarget.exerciseId, candidate),
      `${reviewExercise.name} reemplazado por ${candidate.name}. Cambio listo para guardar.`);
    setReviewTarget(null);
  }

  function movePreviewExercise(sectionId: SectionId, exercise: Exercise, direction: -1 | 1) {
    if (!preview || !selectedPreviewDay) return;
    const next = moveRoutinePreviewExercise(preview, selectedPreviewDay.id, sectionId, exercise.id, direction);
    const position = next.days.find((day) => day.id === selectedPreviewDay.id)?.sections
      .find((section) => section.id === sectionId)?.exercises.findIndex((item) => item.id === exercise.id);
    commitPreviewEdit(next, `${exercise.name} movido a la posición ${(position ?? 0) + 1}. Cambio listo para guardar.`);
    // Keep keyboard focus on the moved item, including at the section boundary.
    requestAnimationFrame(() => {
      const row = document.getElementById(`wizard-exercise-${exercise.id}`);
      const control = row?.querySelector<HTMLButtonElement>(`button[data-direction="${direction}"]:not([disabled])`)
        ?? row?.querySelector<HTMLButtonElement>('button[data-direction]:not([disabled])');
      control?.focus({ preventScroll: true });
    });
  }

  return (
    <div className="routine-wizard-container panel" aria-busy={loading || generating}>
      {/* HEADER WITH WIZARD TITLE & STEPS */}
      <div className="routine-wizard-header">
        <div className="routine-wizard-title-row">
          <div className="routine-wizard-badge">
            <Sparkles size={15} /> Generador inteligente
          </div>
          {onCancel && (
            <button type="button" className="text-button back-to-list-btn" onClick={onCancel} disabled={generating}>
              <ArrowLeft size={16} /> Volver a mis rutinas
            </button>
          )}
        </div>
        <h2>Tu rutina, a tu ritmo.</h2>
        <p className="routine-wizard-subtext">
          Usamos tus datos de perfil. Elige tu objetivo y tu ritmo; te guiamos paso a paso.
        </p>

        {/* PROGRESS STEPPER (DESKTOP) */}
        <div className="routine-stepper" role="navigation" aria-label="Pasos de creación de rutina">
          {stepTitles.map((s) => {
            const isDone = s.num < step;
            const isCurrent = s.num === step;
            return (
              <button
                key={s.num}
                type="button"
                className={`routine-step-indicator ${isCurrent ? 'active' : ''} ${isDone ? 'completed' : ''}`}
                aria-current={isCurrent ? 'step' : undefined}
                onClick={() => {
                  if (isDone || (s.num === 5 && preview)) {
                    setStep(s.num as 1 | 2 | 3 | 4 | 5);
                  }
                }}
                disabled={loading || !!profileLoadError || generating || (!isDone && !(s.num === 5 && preview) && !isCurrent)}
              >
                <div className="routine-step-circle">
                  {isDone ? <Check size={14} /> : s.num}
                </div>
                <div className="routine-step-text">
                  <strong>{s.label}</strong>
                  <small>{s.sub}</small>
                </div>
              </button>
            );
          })}
        </div>

        {/* MOBILE STEP PILL */}
        <div className="routine-stepper-mobile">
          <div className="mobile-step-pill">
            Paso {step} de 5: <strong>{stepTitles[step - 1].label}</strong>
          </div>
          <progress className="wizard-mobile-progress" value={step} max={5} aria-label="Progreso de creación de rutina" />
        </div>
      </div>

      {loading ? (
        <div className="wizard-loading-box" role="status">
          <LoaderCircle className="spin" size={32} />
          <p>Cargando tus datos y preferencias…</p>
        </div>
      ) : profileLoadError ? (
        <div className="routine-wizard-body">
          <div className="wizard-profile-recovery" role="alert">
            <AlertCircle size={24} />
            <div>
              <h3>No pudimos cargar tu perfil</h3>
              <p>{profileLoadError}</p>
              <p>Necesitamos tus datos guardados para continuar con tu rutina.</p>
              <div className="wizard-inline-actions">
                <button type="button" className="primary-button" onClick={() => setProfileRequest((request) => request + 1)}>
                  <RotateCcw size={18} /> Volver a intentar
                </button>
                {onGoToProfile && <button type="button" className="secondary-button" onClick={onGoToProfile}>Ir a Mi perfil</button>}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <fieldset className="routine-wizard-body wizard-form-content" disabled={generating}>
          {error && (
            <div className="wizard-error-banner" role="alert">
              <AlertCircle size={20} />
              <div>
                <strong>No pudimos preparar tu rutina</strong>
                <p>{error}</p>
              </div>
            </div>
          )}

          {/* ===================== PASO 1: OBJETIVOS Y NIVEL ===================== */}
          {step === 1 && (
            <div className="wizard-step-content page-enter">
              <div className="wizard-section-intro">
                <span className="step-num-badge">1</span>
                <div>
                  <h3 id="wizard-goal-title" ref={stepHeading} tabIndex={-1}>¿Qué te gustaría conseguir?</h3>
                  <p>Elige lo que más te importa ahora. No necesitas saber de rutinas para empezar.</p>
                </div>
              </div>

              <fieldset className="wizard-choice-group wizard-goals-grid" aria-labelledby="wizard-goal-title">
                {FITNESS_GOALS.map((goal) => {
                  const Icon = goal.icon;
                  const isSelected = selectedGoal === goal.id;
                  return (
                    <label
                      key={goal.id}
                      className={`wizard-goal-card ${isSelected ? 'selected' : ''}`}
                    >
                      <span className="wizard-goal-icon" aria-hidden="true">
                        <Icon size={24} />
                      </span>
                      <span className="wizard-goal-info">
                        <strong className="wizard-choice-title">{goal.title}</strong>
                        <span className="wizard-choice-description">{goal.desc}</span>
                      </span>
                      <input type="radio" className="wizard-choice-input" name="wizard-goal" value={goal.id}
                        checked={isSelected} onChange={() => setSelectedGoal(goal.id)} />
                    </label>
                  );
                })}
              </fieldset>

              {!currentGoalMeta && (
                <div className="wizard-help-note" role="status">
                  <Info size={20} />
                  <p>{selectedGoal === 'rehab'
                    ? 'Tu perfil indica rehabilitación. Ese objetivo requiere una rutina individual de un profesional. Puedes revisar tus datos en Mi perfil.'
                    : 'Revisa el objetivo guardado en Mi perfil o elige una opción para continuar.'}</p>
                  {onGoToProfile && <button type="button" className="text-button" onClick={onGoToProfile}>Mi perfil</button>}
                </div>
              )}

              <details className="wizard-sub-section wizard-experience-details">
                <summary>
                  <span>Tu experiencia</span>
                  <strong>{EXPERIENCE_LEVELS.find((level) => level.id === experienceLevel)?.label}</strong>
                  <span className="wizard-change-label">Cambiar</span>
                </summary>
                <h4 id="wizard-experience-title">¿Cómo te llevas con el entrenamiento?</h4>
                <p className="field-hint">Elige la frase que mejor te describe. Así ajustamos la cantidad de trabajo.</p>
                <fieldset className="wizard-choice-group wizard-options-row" aria-labelledby="wizard-experience-title">
                  {EXPERIENCE_LEVELS.map((exp) => (
                    <label
                      key={exp.id}
                      className={`wizard-pill-btn ${experienceLevel === exp.id ? 'active' : ''}`}
                    >
                      <input type="radio" className="wizard-choice-input" name="wizard-experience" value={exp.id}
                        checked={experienceLevel === exp.id} onChange={() => setExperienceLevel(exp.id)} />
                      <span><strong>{exp.label}</strong><small>{exp.desc}</small></span>
                    </label>
                  ))}
                </fieldset>
              </details>

              <div className="wizard-switch-box">
                <label className="wizard-checkbox-label">
                  <input
                    type="checkbox"
                    className="wizard-choice-input"
                    checked={reduceBodyFat}
                    onChange={(e) => setReduceBodyFat(e.target.checked)}
                  />
                  <div>
                    <strong>También quiero ayudar a reducir grasa</strong>
                    <p>Opcional. Incluye actividad suave, a un ritmo en el que puedas conversar.</p>
                  </div>
                </label>
              </div>

              <div className="wizard-nav-actions">
                <div />
                <button
                  type="button"
                  className="primary-button wizard-next-btn"
                  disabled={!currentGoalMeta}
                  onClick={() => {
                    setError('');
                    setStep(2);
                  }}
                >
                  Elegir mi ritmo <ArrowRight size={18} />
                </button>
              </div>
            </div>
          )}

          {/* ===================== PASO 2: FISIOLOGÍA Y DÍAS ===================== */}
          {step === 2 && (
            <div className="wizard-step-content page-enter">
              <div className="wizard-section-intro">
                <span className="step-num-badge">2</span>
                <div>
                  <h3 ref={stepHeading} tabIndex={-1}>Hagamos espacio en tu semana</h3>
                  <p>Un plan que puedas seguir empieza por el tiempo que realmente tienes.</p>
                </div>
              </div>

              <section className="wizard-profile-card" aria-labelledby="wizard-profile-title">
                <div className="wizard-profile-card-head">
                  <div>
                    <span className="wizard-kicker">Desde Mi perfil</span>
                    <h4 id="wizard-profile-title">Estos datos ya los tenemos</h4>
                  </div>
                  {onGoToProfile && <button type="button" className="secondary-button" onClick={onGoToProfile}>Actualizar en Mi perfil <ArrowRight size={16} /></button>}
                </div>
                <dl className="wizard-profile-facts">
                  <div><dt>Edad</dt><dd>{facts.age !== null ? `${facts.age} años` : 'Falta completar'}</dd></div>
                  <div><dt>Estatura</dt><dd>{facts.height !== null ? `${facts.height} cm` : 'Falta completar'}</dd></div>
                  <div><dt>Peso actual</dt><dd>{facts.weight !== null
                    ? `${Number((profile?.weightUnit === 'lb' ? facts.weight * 2.2046226218 : facts.weight).toFixed(1))} ${profile?.weightUnit === 'lb' ? 'lb' : 'kg'}`
                    : 'Falta completar'}</dd></div>
                </dl>
                <p>La edad se calcula desde tu fecha de nacimiento. Usamos estos datos para adaptar la selección de ejercicios; no necesitas volver a escribirlos.</p>
                <button type="button" className="text-button wizard-profile-refresh" onClick={() => setProfileRequest((request) => request + 1)}>
                  <RotateCcw size={16} /> Volver a cargar mis datos
                </button>
              </section>

              {!facts.ready && (
                <div className="wizard-help-note" role="status" id="wizard-profile-needed">
                  <AlertCircle size={20} />
                  <p>{facts.age !== null && (facts.age < 18 || facts.age > 100)
                    ? 'Este generador está disponible para personas de 18 a 100 años. Revisa tu fecha de nacimiento en Mi perfil.'
                    : 'Completa tu fecha de nacimiento, peso y estatura en Mi perfil para continuar. Luego vuelve al generador.'}</p>
                </div>
              )}

              <div className="wizard-sub-section">
                <h4>
                  ¿Cuántos días puedes dedicarle?
                </h4>
                <p className="field-hint">
                  Elige un ritmo realista. Los días de descanso también forman parte de tu rutina.
                </p>

                <div className="wizard-days-picker">
                  {[1, 2, 3, 4, 5, 6, 7].map((num) => (
                    <button
                      key={num}
                      type="button"
                      className={`wizard-day-num-btn ${trainingDaysPerWeek === num ? 'active' : ''}`}
                      aria-pressed={trainingDaysPerWeek === num}
                      aria-label={`${num} ${num === 1 ? 'día' : 'días'} por semana`}
                      onClick={() => setTrainingDaysPerWeek(num)}
                    >
                      <span>{num}</span>
                      <small>{num === 1 ? 'día' : 'días'}</small>
                    </button>
                  ))}
                </div>
                <p className="wizard-selection-feedback" role="status">
                  <CheckCircle2 size={18} /> {trainingDaysPerWeek} {trainingDaysPerWeek === 1 ? 'día' : 'días'} por semana
                  {trainingDaysPerWeek > 4 ? ' · Incluye días de actividad suave para recuperarte.' : ' · Organizaremos las sesiones y los descansos por ti.'}
                </p>
              </div>

              <section className="wizard-sub-section wizard-time-section" aria-labelledby="wizard-time-title">
                <div className="wizard-time-heading"><Clock size={22} /><div>
                  <h4 id="wizard-time-title">¿Cuánto tiempo tienes para cada sesión?</h4>
                  <p className="field-hint" id="wizard-time-help">Incluye calentamiento, descansos y cardio. Ajustaremos la cantidad de ejercicios al tiempo que tienes.</p>
                </div></div>
                <div className="wizard-time-presets" role="group" aria-label="Tiempo disponible por sesión">
                  {[45, 60, 90, 120, 180, 240].map((minutes) => (
                    <button type="button" key={minutes} aria-pressed={sessionMinutes === minutes}
                      className={sessionMinutes === minutes ? 'active' : ''} onClick={() => setSessionMinutes(minutes)}>
                      <strong>{formatDuration(minutes)}</strong><small>{minutes === 60 ? 'Un punto de partida' : minutes === 240 ? 'Máximo disponible' : 'Por sesión'}</small>
                    </button>
                  ))}
                </div>
                <label className="wizard-custom-time" htmlFor="wizard-session-minutes">
                  <span>O escribe tu tiempo</span>
                  <span className="wizard-time-input"><input id="wizard-session-minutes" type="number" min={45} max={240} step={1}
                    inputMode="numeric" value={Number.isFinite(sessionMinutes) ? sessionMinutes : ''}
                    aria-invalid={!validSessionTime(sessionMinutes)} aria-describedby="wizard-time-help wizard-time-range"
                    onChange={(event) => setSessionMinutes(event.target.valueAsNumber)} /><span>min</span></span>
                </label>
                <p className="field-hint" id="wizard-time-range">Entre 45 min y 4 horas. Es tu límite disponible; no necesitas ocuparlo entero.</p>
                <details className="wizard-daily-times">
                  <summary>¿Algunos días tienes más o menos tiempo?</summary>
                  <p className="field-hint">Esta es la agenda propuesta. Ajusta solo los días que cambian; el resto usará tu tiempo habitual.</p>
                  <div className="wizard-daily-time-grid">
                    {trainingWeekdays.map((day) => {
                      const minutes = dailyMinutes[day] ?? sessionMinutes;
                      return <label key={day} htmlFor={`wizard-time-day-${day}`}>
                        <span>{WEEK_DAYS[day - 1]}</span>
                        <span className="wizard-time-input"><input id={`wizard-time-day-${day}`} type="number" min={45} max={240} step={1}
                          inputMode="numeric" value={Number.isFinite(minutes) ? minutes : ''}
                          aria-invalid={!validSessionTime(minutes)} aria-describedby="wizard-time-range"
                          onChange={(event) => setDailyMinutes((previous) => ({ ...previous, [day]: event.target.valueAsNumber }))} /><span>min</span></span>
                      </label>;
                    })}
                  </div>
                  {hasDailyTimes && <button type="button" className="text-button" onClick={() => setDailyMinutes({})}><RotateCcw size={16} /> Usar mi tiempo habitual en todos los días</button>}
                </details>
                {!timeReady && <p className="wizard-time-error" role="alert">Revisa los tiempos: escribe minutos completos entre 45 y 240.</p>}
              </section>

              <fieldset className="wizard-cardio-order">
                <legend><Bike size={22} /> Tu cardio, en su propio espacio</legend>
                <p className="field-hint">Cuando tu plan incluya cardio, lo verás separado de los ejercicios de fuerza. ¿En qué momento prefieres hacerlo?</p>
                <div className="wizard-cardio-options">
                  {([{ value: 'before', title: 'Antes de los ejercicios', description: 'Empieza con el bloque de cardio.' },
                    { value: 'after', title: 'Después de los ejercicios', description: 'Empieza con fuerza y deja el cardio para el final.' }] as const).map((option) => (
                    <label key={option.value} className={`wizard-choice-card ${cardioPlacement === option.value ? 'selected' : ''}`}>
                      <input className="wizard-choice-input" type="radio" name="wizard-cardio-placement" value={option.value} checked={cardioPlacement === option.value}
                        onChange={() => setCardioPlacement(option.value)} />
                      <span className="wizard-choice-copy"><strong>{option.title}</strong><span>{option.description}</span></span>
                    </label>
                  ))}
                </div>
                <ol className="wizard-session-order" aria-label="Orden de tu sesión">
                  {(cardioPlacement === 'before' ? ['Calentamiento', 'Cardio', 'Ejercicios', 'Vuelta a la calma']
                    : ['Calentamiento', 'Ejercicios', 'Cardio', 'Vuelta a la calma']).map((label, index) => (
                    <li key={label} className={label === 'Cardio' ? 'cardio' : ''}><span>{index + 1}</span>{label}</li>
                  ))}
                </ol>
                <p className="field-hint">El calentamiento siempre va primero y la vuelta a la calma al final.</p>
              </fieldset>

              {/* Volleyball court days only when volleyball is selected as the goal */}
              {selectedGoal === 'volleyball' && (
                <div className="wizard-sub-section">
                  <h4>Días de entrenamiento o partidos de voleibol</h4>
                  <p className="field-hint">
                    Marca los días que ya juegas. Los tendremos en cuenta al organizar los saltos de la rutina. Puedes dejarlo vacío si aún no tienes un horario.
                  </p>
                  <div className="wizard-weekdays-grid">
                    {WEEK_DAYS.map((day, idx) => {
                      const dayNum = idx + 1;
                      const isSelected = sportDays.includes(dayNum);
                      return (
                        <button
                          key={day}
                          type="button"
                          className={`wizard-weekday-chip ${isSelected ? 'active' : ''}`}
                          aria-pressed={isSelected}
                          aria-label={day}
                          onClick={() => toggleSportDay(dayNum)}
                        >
                          <span className="weekday-letter">{day.slice(0, 3)}</span>
                          <span className="weekday-full">{day}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="wizard-nav-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setStep(1)}
                >
                  <ArrowLeft size={18} /> Anterior
                </button>
                <button
                  type="button"
                  className="primary-button wizard-next-btn"
                  disabled={!facts.ready || !timeReady}
                  aria-describedby={!facts.ready ? 'wizard-profile-needed' : undefined}
                  onClick={() => {
                    setError('');
                    setStep(3);
                  }}
                >
                  Elegir mi equipo <ArrowRight size={18} />
                </button>
              </div>
            </div>
          )}

          {/* ===================== PASO 3: EQUIPAMIENTO Y LESIONES ===================== */}
          {step === 3 && (
            <div className="wizard-step-content page-enter">
              <div className="wizard-section-intro">
                <span className="step-num-badge">3</span>
                <div>
                  <h3 ref={stepHeading} tabIndex={-1}>¿Con qué vas a entrenar?</h3>
                  <p>
                    Marca solo el equipo que tienes a mano. Si no conoces el nombre, la descripción te ayuda a reconocerlo.
                  </p>
                </div>
              </div>

              <div className="wizard-presets-bar">
                <span className="presets-label">Empieza con un grupo y ajusta lo que haga falta:</span>
                <div className="wizard-preset-options" role="group" aria-label="Selecciones rápidas de equipo">
                  {EQUIPMENT_PRESETS.map((preset) => (
                    <button key={preset.id} type="button" className="secondary-button"
                      aria-pressed={availableEquipment.length === preset.keys.length && preset.keys.every((key) => availableEquipment.includes(key))}
                      onClick={() => setAvailableEquipment([...preset.keys])}>
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <fieldset className="wizard-choice-group wizard-equipment-grid" aria-label="Equipo disponible">
                {EQUIPMENT_OPTIONS.map((equip) => {
                  const Icon = equip.icon;
                  const isChecked = availableEquipment.includes(equip.key);
                  return (
                    <label
                      key={equip.key}
                      className={`wizard-equipment-card ${isChecked ? 'selected' : ''}`}
                    >
                      <span className="equip-icon-wrap" aria-hidden="true">
                        <Icon size={20} />
                      </span>
                      <span className="wizard-equipment-copy">
                        <strong className="equip-title">{equip.label}</strong>
                        <span className="wizard-choice-description">{equip.description}</span>
                      </span>
                      <input type="checkbox" className="wizard-choice-input" checked={isChecked}
                        onChange={() => toggleEquipment(equip.key)} />
                    </label>
                  );
                })}
              </fieldset>
              <p className="wizard-selection-feedback" role="status">
                <CheckCircle2 size={18} /> {availableEquipment.length} {availableEquipment.length === 1 ? 'opción seleccionada' : 'opciones seleccionadas'}
              </p>
              {!equipmentReady && (
                <div className="wizard-help-note" id="wizard-equipment-needed" role="status">
                  <Info size={20} />
                  <p>{availableEquipment.length === 0
                    ? 'Marca el equipo que puedes usar para continuar. Con bandas elásticas ya puedes empezar.'
                    : 'Para incluir ejercicios de tirar y empujar, selecciona también bandas, mancuernas, remo en polea o jalón al pecho, si tienes acceso a ellos.'}</p>
                </div>
              )}

              {/* Injury and joint screening */}
              <div className="wizard-sub-section">
                <div className="wizard-injury-header">
                  <div>
                    <h4>También tenemos en cuenta tu perfil</h4>
                    <p className="field-hint">
                      Las lesiones que ya registraste ayudan a filtrar los ejercicios. Si algo te limita, actualízalo en Mi perfil antes de continuar.
                    </p>
                  </div>
                  {onGoToProfile && (
                    <button type="button" className="text-button" onClick={onGoToProfile}>
                      Revisar lesiones en Mi perfil <ArrowRight size={16} />
                    </button>
                  )}
                </div>

                {activeInjuries.length > 0 ? (
                  <div className="wizard-injuries-summary">
                    {activeInjuries.map((inj) => (
                      <div key={inj.id} className="wizard-injury-badge">
                        <ShieldAlert size={14} />
                        <strong>{inj.muscleName}:</strong>
                        <span>{inj.injuryName}</span>
                        <small className={`status-tag ${inj.status}`}>
                          {inj.status === 'active' ? 'Activa' : 'En recuperación'}
                        </small>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="wizard-no-injuries">
                    <CheckCircle2 size={18} className="green-text" />
                    <span>No hay lesiones activas registradas en tu perfil.</span>
                  </div>
                )}
              </div>

              <div className="wizard-nav-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setStep(2)}
                >
                  <ArrowLeft size={18} /> Anterior
                </button>
                <button
                  type="button"
                  className="primary-button wizard-next-btn"
                  disabled={!equipmentReady}
                  aria-describedby={!equipmentReady ? 'wizard-equipment-needed' : undefined}
                  onClick={() => {
                    setError('');
                    setStep(4);
                  }}
                >
                  Revisar mi plan <ArrowRight size={18} />
                </button>
              </div>
            </div>
          )}

          {/* ===================== PASO 4: DURACIÓN Y GENERAR ===================== */}
          {step === 4 && (
            <div className="wizard-step-content page-enter">
              <div className="wizard-section-intro">
                <span className="step-num-badge">4</span>
                <div>
                  <h3 ref={stepHeading} tabIndex={-1}>Todo listo para preparar tu rutina</h3>
                  <p>Elige cuántas semanas quieres organizar y revisa tus elecciones. Podrás ver los ejercicios antes de guardar la rutina.</p>
                </div>
              </div>

              <div className="wizard-weeks-selector">
                <div className="wizard-weeks-label" id="wizard-weeks-title">
                  <strong>¿Para cuántas semanas?</strong>
                  <span className="weeks-count-highlight">{weeks} {weeks === 1 ? 'semana' : 'semanas'}</span>
                </div>

                <div className="wizard-weeks-buttons" role="group" aria-labelledby="wizard-weeks-title">
                  {[1, 2, 4, 6, 8, 12].map((num) => (
                    <button
                      key={num}
                      type="button"
                      className={`wizard-weeks-btn ${weeks === num ? 'active' : ''}`}
                      aria-pressed={weeks === num}
                      aria-label={`${num} ${num === 1 ? 'semana' : 'semanas'}${num === 4 ? ', opción para empezar' : ''}`}
                      onClick={() => setWeeks(num)}
                    >
                      <strong>{num}</strong>
                      <span>{num === 1 ? 'semana' : 'semanas'}</span>
                      {num === 4 && <small>Para empezar</small>}
                    </button>
                  ))}
                </div>

                <details className="wizard-custom-weeks">
                  <summary>Elegir otra duración</summary>
                  <div className="wizard-weeks-input-row">
                    <label htmlFor="wizard-weeks-field">Número de semanas</label>
                    <input
                      id="wizard-weeks-field"
                      aria-label="Semanas del plan"
                      type="number"
                      min={1}
                      max={12}
                      step={1}
                      inputMode="numeric"
                      value={weeks}
                      onChange={(e) => setWeeks(Math.max(1, Math.min(12, Math.round(Number(e.target.value)) || 1)))}
                      className="text-input weeks-field"
                    />
                    <span>semanas (entre 1 y 12)</span>
                  </div>
                </details>
                <p className="field-hint">Si no sabes cuál elegir, 4 semanas te permiten empezar con un plan fácil de revisar.</p>
              </div>

              {/* Summary box before running the algorithm */}
              <div className="wizard-summary-card">
                <h4>Así será tu plan</h4>
                <div className="wizard-summary-grid">
                  <div>
                    <span>Tu objetivo</span>
                    <strong>{currentGoalMeta?.title}</strong>
                    <button type="button" className="text-button" onClick={() => setStep(1)} aria-label="Cambiar mi objetivo">Cambiar</button>
                  </div>
                  <div>
                    <span>Tu experiencia</span>
                    <strong>{EXPERIENCE_LEVELS.find((level) => level.id === experienceLevel)?.label}</strong>
                    <button type="button" className="text-button" onClick={() => setStep(1)} aria-label="Cambiar mi experiencia">Cambiar</button>
                  </div>
                  <div>
                    <span>Tu semana</span>
                    <strong>{trainingDaysPerWeek} días / semana</strong>
                    <button type="button" className="text-button" onClick={() => setStep(2)} aria-label="Cambiar mis días de entrenamiento">Cambiar</button>
                  </div>
                  <div>
                    <span>Tu equipo</span>
                    <strong>{availableEquipment.length} {availableEquipment.length === 1 ? 'opción' : 'opciones'}</strong>
                    <button type="button" className="text-button" onClick={() => setStep(3)} aria-label="Cambiar mi equipo">Cambiar</button>
                  </div>
                  <div>
                    <span>Tiempo disponible</span>
                    <strong>{timeReady ? `${formatDuration(sessionMinutes)} por sesión` : 'Revisa los minutos'}</strong>
                    {hasDailyTimes && <small>{trainingWeekdays.map((day) => `${WEEK_DAYS[day - 1].slice(0, 3)}: ${dailyMinutes[day] ?? sessionMinutes} min`).join(' · ')}</small>}
                    <button type="button" className="text-button" onClick={() => setStep(2)} aria-label="Cambiar mi tiempo disponible">Cambiar</button>
                  </div>
                  <div>
                    <span>Orden del cardio</span>
                    <strong>{cardioPlacement === 'before' ? 'Antes de los ejercicios' : 'Después de los ejercicios'}</strong>
                    <button type="button" className="text-button" onClick={() => setStep(2)} aria-label="Cambiar el orden del cardio">Cambiar</button>
                  </div>
                  <div>
                    <span>Objetivo adicional</span>
                    <strong>{reduceBodyFat ? 'Ayudar a reducir grasa' : 'Ninguno'}</strong>
                    <button type="button" className="text-button" onClick={() => setStep(1)} aria-label="Cambiar mi objetivo adicional">Cambiar</button>
                  </div>
                </div>
              </div>
              <p className="wizard-save-note"><Info size={18} /> Al continuar, actualizamos tus preferencias de entrenamiento en Mi perfil. La rutina se guarda cuando tú lo decidas.</p>

              <div className="wizard-nav-actions">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={generating}
                  onClick={() => setStep(3)}
                >
                  <ArrowLeft size={18} /> Anterior
                </button>
                <button
                  type="button"
                  className="primary-button wizard-generate-btn"
                  disabled={generating || !facts.ready || !equipmentReady || !timeReady || !currentGoalMeta || !Number.isInteger(weeks) || weeks < 1 || weeks > 12}
                  onClick={() => void handleGenerate()}
                >
                  {generating ? (
                    <>
                      <LoaderCircle className="spin" size={20} />
                      Preparando tu rutina…
                    </>
                  ) : (
                    <>
                      <Sparkles size={20} />
                      Ver mi rutina
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* ===================== PASO 5: VISTA PREVIA Y ACTIVACIÓN ===================== */}
          {step === 5 && preview && (
            <div className="wizard-step-content page-enter">
              <div className="wizard-preview-header">
                <div className="wizard-preview-meta">
                  <span className="pill green-pill"><CheckCircle2 size={15} /> Lista para ti</span>
                  <span className="pill">{trainingDaysPerWeek} días por semana</span>
                  <span className="pill">{weeks} semanas</span>
                </div>
                <h3 ref={stepHeading} tabIndex={-1}>Tu rutina está lista</h3>
                <p className="preview-desc">{currentGoalMeta?.title}. Mira los videos, elige ejercicios que te gusten y guarda tu rutina cuando esté a tu medida.</p>
                <details className="wizard-plan-explanation"><summary>Cómo se organizó mi rutina</summary><p>{preview.description}</p></details>
              </div>

              {/* Warnings from algorithm */}
              {preview.metadata.warnings.length > 0 && (
                <div className="wizard-warnings-box">
                  <div className="warnings-title">
                    <ShieldAlert size={18} />
                    <strong>Antes de empezar</strong>
                  </div>
                  <ul>
                    {preview.metadata.warnings.map((warning, i) => (
                      <li key={i}>{warning}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Progression Note */}
              {preview.metadata.generation?.progression && (
                <div className="wizard-progression-box">
                  <Info size={18} />
                  <div>
                    <strong>Cómo ir avanzando</strong>
                    <p>{preview.metadata.generation.progression}</p>
                    <small>«Repeticiones en reserva» significa terminar una serie sintiendo que aún podrías hacer unas pocas más con buena técnica.</small>
                  </div>
                </div>
              )}

              {/* Compact weekly schedule preview */}
              <div className="wizard-days-preview-section">
                <div className="preview-section-heading">
                  <div><span>Revisa y personaliza</span><h4>Tu agenda de entrenamiento</h4></div>
                  <label className="wizard-preview-week">Semana
                    <select value={previewWeek} onChange={(event) => {
                      const week = Number(event.target.value);
                      setPreviewWeek(week);
                      setActivePreviewDay((week - 1) * 7 + ((activePreviewDay - 1) % 7) + 1);
                    }}>{previewWeeks.map((week) => <option key={week} value={week}>{week} de {previewWeeks.length}</option>)}</select>
                  </label>
                </div>
                <p className="wizard-preview-edit-help">Elige un día. Puedes ver videos, cambiar ejercicios y moverlos con las flechas dentro de su sección.
                  Los cambios afectan solo al día que estás viendo.</p>
                <div className="wizard-preview-edit-status">
                  <p role="status" aria-live="polite">{previewEditMessage || 'Tus cambios se guardarán junto con la rutina.'}</p>
                  {previewUndo.length > 0 && <button type="button" className="secondary-button" onClick={() => {
                    setPreview(previewUndo[previewUndo.length - 1]);
                    setPreviewUndo((previous) => previous.slice(0, -1));
                    setPreviewEditMessage('Último cambio deshecho.');
                  }}><RotateCcw size={16} /> Deshacer último cambio</button>}
                </div>
                <div className="wizard-day-tabs" role="tablist" aria-label={`Días de la semana ${previewWeek}`}>
                  {previewDays.map((day) => {
                    const total = day.sections.find((section) => section.id === 'main')?.exercises.length || 0;
                    const cardioMinutes = day.sections.find((section) => section.id === 'cardio')?.estimatedMinutes || 0;
                    return (
                      <button key={day.id} type="button" role="tab" aria-selected={selectedPreviewDay?.id === day.id}
                        id={`wizard-day-tab-${day.day}`} aria-controls="wizard-day-panel"
                        tabIndex={selectedPreviewDay?.id === day.id ? 0 : -1}
                        aria-label={`${WEEK_DAYS[(day.day - 1) % 7]}, ${day.isRest ? 'descanso' : `${day.estimatedMinutes} minutos de entrenamiento`}`}
                        onKeyDown={(event) => {
                          const index = previewDays.findIndex((item) => item.id === day.id);
                          const nextIndex = event.key === 'ArrowRight' ? (index + 1) % previewDays.length
                            : event.key === 'ArrowLeft' ? (index - 1 + previewDays.length) % previewDays.length
                              : event.key === 'Home' ? 0 : event.key === 'End' ? previewDays.length - 1 : null;
                          if (nextIndex === null) return;
                          event.preventDefault();
                          const nextDay = previewDays[nextIndex];
                          setActivePreviewDay(nextDay.day);
                          document.getElementById(`wizard-day-tab-${nextDay.day}`)?.focus();
                        }}
                        className={`wizard-day-tab ${selectedPreviewDay?.id === day.id ? 'active' : ''} ${day.isRest ? 'rest' : ''}`}
                        onClick={() => setActivePreviewDay(day.day)}>
                        <span>{WEEK_DAYS[(day.day - 1) % 7]?.slice(0, 3)}</span>
                        <strong>{day.isRest ? 'Descanso' : `${day.estimatedMinutes} min`}</strong>
                        <small>{day.isRest ? 'Recuperar' : total ? `${total} ejercicios${cardioMinutes ? ' + cardio' : ''}` : 'Cardio suave'}</small>
                      </button>
                    );
                  })}
                </div>
                {selectedPreviewDay && (
                  <div className="wizard-day-panel" role="tabpanel" id="wizard-day-panel"
                    aria-labelledby={`wizard-day-tab-${selectedPreviewDay.day}`} tabIndex={0}>
                    <div className="wizard-day-panel-head">
                      <div><span>{WEEK_DAYS[(selectedPreviewDay.day - 1) % 7]} · Semana {previewWeek}</span><h5>{previewDayTitle}</h5></div>
                      {!selectedPreviewDay.isRest && <strong>{selectedPreviewDay.estimatedMinutes} min</strong>}
                    </div>
                    {!selectedPreviewDay.isRest && <p className="wizard-day-time-note"><Clock size={17} />
                      {selectedPreviewDay.estimatedMinutes} min estimados de {selectedPreviewDay.availableMinutes ?? sessionMinutes} min disponibles. Incluye descansos y preparación.
                    </p>}
                    {selectedPreviewDay.isRest ? (
                      <div className="wizard-rest-message"><CheckCircle2 size={22} /><span>Día libre para recuperar y llegar fuerte a la próxima sesión.</span></div>
                    ) : <>
                      <details className="wizard-exercise-guide">
                        <summary>¿Qué significan series, repeticiones y descanso?</summary>
                        <dl>
                          <div><dt>Repetición</dt><dd>Hacer el movimiento una vez.</dd></div>
                          <div><dt>Serie</dt><dd>Un grupo de repeticiones. Por ejemplo: 2 series de 8 = hacer 8, descansar y hacer otras 8.</dd></div>
                          <div><dt>Descanso</dt><dd>La pausa entre una serie y la siguiente.</dd></div>
                        </dl>
                      </details>
                    {selectedPreviewDay.sections.map((section) => section.exercises.length > 0 && (
                      <div key={section.id} className="wizard-day-section">
                        <div className={`section-title-tag ${section.id === 'cardio' ? 'cardio' : ''}`}>
                          {section.id === 'cardio' && <Bike size={17} />} {section.title}<span>{section.estimatedMinutes} min aprox.</span>
                        </div>
                        <div className="section-exercises-list">
                          {section.exercises.map((exercise, index) => (
                            <div key={exercise.id} id={`wizard-exercise-${exercise.id}`} className="wizard-exercise-item">
                              <div className="exercise-index wizard-preview-number" aria-label={`Posición ${index + 1}`}>{String(index + 1).padStart(2, '0')}</div>
                              <div className="exercise-main">
                                <div className="exercise-header-row">
                                  <strong className="exercise-name">{exercise.name}</strong>
                                </div>
                                <div className="exercise-dosing">
                                  <span>{exercise.sets} {exercise.sets === 1 ? 'serie' : 'series'} × {exercise.reps}{/^\d+(?:[–-]\d+)?$/.test(exercise.reps || '') ? ' repeticiones' : ''}</span>
                                  {exercise.restSeconds !== null && exercise.restSeconds > 0 && (
                                    <span>Descansa {exercise.restSeconds % 60 === 0 ? `${exercise.restSeconds / 60} min` : `${exercise.restSeconds} s`}</span>
                                  )}
                                </div>
                                <div className="wizard-preview-exercise-actions">
                                  <button type="button" className="wizard-watch-video" aria-label={`Ver video de ${exercise.name}`} onClick={() => setReviewTarget({
                                    dayId: selectedPreviewDay.id, sectionId: section.id, exerciseId: exercise.id, alternatives: false,
                                  })}><PlayerPlay size={17} /> Ver video</button>
                                  <button type="button" aria-label={`Cambiar ${exercise.name}`} onClick={() => setReviewTarget({
                                    dayId: selectedPreviewDay.id, sectionId: section.id, exerciseId: exercise.id, alternatives: true,
                                  })}><Cable size={17} /> Cambiar</button>
                                  {section.exercises.length > 1 && <div className="wizard-preview-order-controls" role="group" aria-label={`Orden de ${exercise.name}`}>
                                    <button type="button" data-direction="-1" disabled={index === 0} aria-label={`Subir ${exercise.name} en ${section.title}`}
                                      onClick={() => movePreviewExercise(section.id, exercise, -1)}><ChevronUp size={20} /></button>
                                    <button type="button" data-direction="1" disabled={index === section.exercises.length - 1} aria-label={`Bajar ${exercise.name} en ${section.title}`}
                                      onClick={() => movePreviewExercise(section.id, exercise, 1)}><ChevronDown size={20} /></button>
                                  </div>}
                                </div>
                                {(exercise.techniqueExplanation || exercise.techniqueSteps?.length) && (
                                  <details className="exercise-technique-details">
                                    <summary>Cómo hacer el ejercicio</summary>
                                    <div className="exercise-technique-body">
                                      {exercise.techniqueExplanation && <p>{exercise.techniqueExplanation}</p>}
                                      {!!exercise.techniqueSteps?.length && <ol>{exercise.techniqueSteps.map((item, index) => <li key={index}>{item}</li>)}</ol>}
                                    </div>
                                  </details>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                    </>}
                  </div>
                )}
              </div>

              {/* Scientific Sources */}
              {preview.metadata.generation?.sources && preview.metadata.generation.sources.length > 0 && (
                <details className="wizard-sources-details">
                  <summary>
                    <Award size={16} /> Base científica · revisión {preview.metadata.generation.evidenceReviewedAt}
                  </summary>
                  <ul className="sources-list">
                    {preview.metadata.generation.sources.map((src) => (
                      <li key={src.id}>
                        <a href={src.url} target="_blank" rel="noreferrer">
                          {src.title}
                        </a>
                        <span> — {src.scope}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}

              {/* FINAL ACTION BUTTONS */}
              <div className="wizard-nav-actions final-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setStep(4)}
                >
                  <RotateCcw size={16} /> Cambiar mis preferencias
                </button>
                <button
                  type="button"
                  className="primary-button save-routine-btn"
                  onClick={() => {
                    if (preview) {
                      onSave(preview);
                    }
                  }}
                >
                  <Check size={18} /> Guardar y usar esta rutina
                </button>
              </div>
            </div>
          )}
        </fieldset>
      )}
      {step === 5 && preview && reviewTarget && reviewDay && reviewSection && reviewExercise && <RoutineExerciseReview
        key={`${reviewDay.id}-${reviewExercise.id}-${reviewTarget.alternatives}`}
        exercise={reviewExercise} alternatives={routinePreviewAlternatives(preview, reviewSection, reviewExercise)}
        sectionTitle={reviewSection.title} dayLabel={`${WEEK_DAYS[(reviewDay.day - 1) % 7]}, semana ${reviewDay.week}`}
        startWithAlternatives={reviewTarget.alternatives} onReplace={replacePreviewExercise} onClose={() => setReviewTarget(null)} />}
    </div>
  );
}
