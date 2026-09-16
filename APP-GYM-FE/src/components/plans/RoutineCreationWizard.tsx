import { useEffect, useState } from 'react';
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
} from '@tabler/icons-react';
import type { Plan } from '../../types';
import {
  fetchUserProfile,
  generateRoutine,
  saveUserProfile,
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
  { key: 'dumbbells', label: 'Mancuernas', icon: Dumbbell },
  { key: 'bands', label: 'Bandas elásticas', icon: Activity },
  { key: 'leg-press', label: 'Prensa de piernas', icon: PersonStanding },
  { key: 'chest-press', label: 'Press de pecho (máq.)', icon: Dumbbell },
  { key: 'cable-row', label: 'Remo en polea', icon: Cable },
  { key: 'lat-pulldown', label: 'Jalón al pecho', icon: ArrowDownToLine },
  { key: 'leg-curl', label: 'Curl femoral', icon: RotateCcw },
  { key: 'bike', label: 'Bicicleta estática', icon: Bike },
  { key: 'court', label: 'Cancha / Espacio despejado', icon: LayoutGrid },
];

export const FITNESS_GOALS: Array<{
  id: string;
  title: string;
  desc: string;
  icon: typeof Target;
}> = [
  { id: 'muscle', title: 'Masa Muscular', desc: 'Hipertrofia y volumen con sobrecarga progresiva', icon: Dumbbell },
  { id: 'recomposition', title: 'Recomposición', desc: 'Ganar masa muscular y reducir porcentaje graso', icon: Flame },
  { id: 'strength', title: 'Fuerza Pura', desc: 'Máximo reclutamiento y progresión neuromuscular', icon: Zap },
  { id: 'volleyball', title: 'Atletismo para Voleibol', desc: 'Potencia de saltos, agilidad en cancha y acondicionamiento', icon: Volleyball },
  { id: 'tone', title: 'Tonificación', desc: 'Definición, resistencia muscular y control postural', icon: Activity },
  { id: 'weight-loss', title: 'Pérdida de Grasa', desc: 'Gasto metabólico con preservación de masa magra', icon: HeartPulse },
  { id: 'home', title: 'En Casa', desc: 'Rutina optimizada para poco material y peso corporal', icon: Home },
];

const EXPERIENCE_LEVELS: Array<{ id: UserProfile['experienceLevel']; label: string; desc: string }> = [
  { id: 'beginner', label: 'Principiante', desc: 'Menos de 1 año o retomando el entrenamiento' },
  { id: 'intermediate', label: 'Intermedio', desc: '1 a 3 años con técnica consolidada' },
  { id: 'advanced', label: 'Avanzado', desc: 'Más de 3 años de entrenamiento estructurado' },
];

const WEEK_DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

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
  const [injuries, setInjuries] = useState<UserInjury[]>([]);

  // Wizard state: volleyball is a first-class goal
  const [selectedGoal, setSelectedGoal] = useState<string>('recomposition');
  const [experienceLevel, setExperienceLevel] = useState<UserProfile['experienceLevel']>('intermediate');
  const [reduceBodyFat, setReduceBodyFat] = useState(false);

  const [weightKg, setWeightKg] = useState<number>(75);
  const [heightCm, setHeightCm] = useState<number>(175);
  const [birthDate, setBirthDate] = useState<string>('1998-05-15');
  const [trainingDaysPerWeek, setTrainingDaysPerWeek] = useState<number>(4);
  const [sportDays, setSportDays] = useState<number[]>([]);

  const [availableEquipment, setAvailableEquipment] = useState<string[]>([
    'dumbbells', 'bands', 'leg-press', 'chest-press', 'cable-row', 'lat-pulldown', 'leg-curl', 'bike'
  ]);

  const [weeks, setWeeks] = useState<number>(initialWeeks);
  const [preview, setPreview] = useState<Plan | null>(null);
  const [activePreviewDay, setActivePreviewDay] = useState<number>(1);

  // Load existing profile on mount
  useEffect(() => {
    let active = true;
    async function loadData() {
      try {
        const full = await fetchUserProfile();
        if (!active) return;
        const p = full.profile;
        if (p) {
          if (p.athleticGoal === 'volleyball') {
            setSelectedGoal('volleyball');
          } else if (p.fitnessGoal) {
            setSelectedGoal(p.fitnessGoal);
          }
          if (p.experienceLevel) setExperienceLevel(p.experienceLevel);
          if (p.reduceBodyFat != null) setReduceBodyFat(p.reduceBodyFat);
          if (p.weightKg) setWeightKg(p.weightKg);
          if (p.heightCm) setHeightCm(p.heightCm);
          if (p.birthDate) setBirthDate(p.birthDate);
          if (p.trainingDaysPerWeek) setTrainingDaysPerWeek(p.trainingDaysPerWeek);
          if (p.sportDays && Array.isArray(p.sportDays)) setSportDays(p.sportDays);
          if (p.availableEquipment && Array.isArray(p.availableEquipment) && p.availableEquipment.length > 0) {
            setAvailableEquipment(p.availableEquipment);
          }
        }
        if (full.injuries) {
          setInjuries(full.injuries);
        }
      } catch (err) {
        // Silently fall back to defaults
      } finally {
        if (active) setLoading(false);
      }
    }
    loadData();
    return () => {
      active = false;
    };
  }, []);

  // Compute calculated age
  const calculatedAge = (() => {
    if (!birthDate) return null;
    const birth = new Date(birthDate);
    if (isNaN(birth.getTime())) return null;
    const now = new Date();
    let age = now.getFullYear() - birth.getFullYear();
    const m = now.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) age--;
    return age;
  })();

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

  const selectPreset = (preset: 'gym' | 'home' | 'all' | 'minimal') => {
    if (preset === 'all') {
      setAvailableEquipment(EQUIPMENT_OPTIONS.map((e) => e.key));
    } else if (preset === 'gym') {
      setAvailableEquipment(['dumbbells', 'bands', 'leg-press', 'chest-press', 'cable-row', 'lat-pulldown', 'leg-curl', 'bike']);
    } else if (preset === 'home') {
      setAvailableEquipment(['dumbbells', 'bands']);
    } else if (preset === 'minimal') {
      setAvailableEquipment(['bands']);
    }
  };

  async function handleGenerate() {
    setError('');
    setGenerating(true);

    try {
      const isVolleyball = selectedGoal === 'volleyball';
      const fitnessGoalToSave = (isVolleyball ? 'strength' : selectedGoal) as UserProfile['fitnessGoal'];
      const athleticGoalToSave = isVolleyball ? 'volleyball' : 'none';

      // 1. Sync updated profile to server
      await saveUserProfile({
        fitnessGoal: fitnessGoalToSave,
        experienceLevel,
        athleticGoal: athleticGoalToSave,
        reduceBodyFat,
        weightKg,
        heightCm,
        birthDate,
        trainingDaysPerWeek,
        sportDays: isVolleyball ? sportDays : [],
        availableEquipment,
      });

      // 2. Call routine generator endpoint
      const generated = await generateRoutine(weeks);
      setPreview(generated);
      setStep(5);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo generar la rutina.');
    } finally {
      setGenerating(false);
    }
  }

  const stepTitles = [
    { num: 1, label: 'Objetivos', sub: 'Meta y nivel' },
    { num: 2, label: 'Fisiología', sub: 'Cuerpo y días' },
    { num: 3, label: 'Equipamiento', sub: 'Material y salud' },
    { num: 4, label: 'Duración', sub: 'Ciclo y generar' },
    { num: 5, label: 'Vista Previa', sub: 'Plan generado' },
  ];

  const currentGoalMeta = FITNESS_GOALS.find((g) => g.id === selectedGoal);
  const previewDays = preview?.days.filter((day) => day.week === 1) || [];
  const selectedPreviewDay = previewDays.find((day) => day.day === activePreviewDay) || previewDays[0];

  return (
    <div className="routine-wizard-container panel">
      {/* HEADER WITH WIZARD TITLE & STEPS */}
      <div className="routine-wizard-header">
        <div className="routine-wizard-title-row">
          <div className="routine-wizard-badge">
            <Sparkles size={15} /> Algoritmo inteligente
          </div>
          {onCancel && (
            <button type="button" className="text-button back-to-list-btn" onClick={onCancel}>
              <ArrowLeft size={16} /> Volver a mis rutinas
            </button>
          )}
        </div>
        <h2>Crea tu rutina personalizada paso a paso</h2>
        <p className="routine-wizard-subtext">
          Configura tu objetivo, fisiología, material y días. La vista previa de tu plan se generará al finalizar todos los pasos.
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
                onClick={() => {
                  if (isDone || (s.num === 5 && preview)) {
                    setStep(s.num as 1 | 2 | 3 | 4 | 5);
                  }
                }}
                disabled={!isDone && !(s.num === 5 && preview) && !isCurrent}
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
          <div className="mobile-step-progress-bar">
            <div className="mobile-step-progress-fill" style={{ width: `${(step / 5) * 100}%` }} />
          </div>
        </div>
      </div>

      {loading ? (
        <div className="wizard-loading-box">
          <LoaderCircle className="spin" size={32} />
          <p>Cargando tus datos y preferencias…</p>
        </div>
      ) : (
        <div className="routine-wizard-body">
          {error && (
            <div className="wizard-error-banner" role="alert">
              <AlertCircle size={20} />
              <div>
                <strong>Error en la configuración</strong>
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
                  <h3>¿Cuál es tu objetivo de entrenamiento principal?</h3>
                  <p>El algoritmo dosificará las series, repeticiones, patrones y bloques de acuerdo al objetivo elegido.</p>
                </div>
              </div>

              <div className="wizard-goals-grid">
                {FITNESS_GOALS.map((goal) => {
                  const Icon = goal.icon;
                  const isSelected = selectedGoal === goal.id;
                  return (
                    <button
                      key={goal.id}
                      type="button"
                      className={`wizard-goal-card ${isSelected ? 'selected' : ''}`}
                      onClick={() => setSelectedGoal(goal.id)}
                    >
                      <div className="wizard-goal-icon">
                        <Icon size={24} />
                      </div>
                      <div className="wizard-goal-info">
                        <h4>{goal.title}</h4>
                        <p>{goal.desc}</p>
                      </div>
                      <div className="wizard-goal-check">
                        <Check size={16} />
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="wizard-sub-section">
                <h4>Nivel de experiencia con cargas</h4>
                <div className="wizard-options-row">
                  {EXPERIENCE_LEVELS.map((exp) => (
                    <button
                      key={exp.id}
                      type="button"
                      className={`wizard-pill-btn ${experienceLevel === exp.id ? 'active' : ''}`}
                      onClick={() => setExperienceLevel(exp.id)}
                    >
                      <strong>{exp.label}</strong>
                      <small>{exp.desc}</small>
                    </button>
                  ))}
                </div>
              </div>

              <div className="wizard-switch-box">
                <label className="wizard-checkbox-label">
                  <input
                    type="checkbox"
                    checked={reduceBodyFat}
                    onChange={(e) => setReduceBodyFat(e.target.checked)}
                  />
                  <div>
                    <strong>Incluir reducción de grasa corporal como meta adicional</strong>
                    <p>Añade un bloque aeróbico conversacional que optimiza el gasto calórico sin interferir con el estímulo de fuerza o saltos.</p>
                  </div>
                </label>
              </div>

              <div className="wizard-nav-actions">
                <div />
                <button
                  type="button"
                  className="primary-button wizard-next-btn"
                  onClick={() => {
                    setError('');
                    setStep(2);
                  }}
                >
                  Siguiente: Fisiología y Días <ArrowRight size={18} />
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
                  <h3>Tu Fisiología y Disponibilidad Semanal</h3>
                  <p>El algoritmo requiere edad (18-100), peso y altura para calcular el volumen, rangos de movimiento y tolerancia al impacto.</p>
                </div>
              </div>

              <div className="wizard-inputs-grid">
                <div className="wizard-field">
                  <label htmlFor="wizard-weight">
                    Peso corporal (kg) <span className="req">*</span>
                  </label>
                  <input
                    id="wizard-weight"
                    type="number"
                    min="30"
                    max="300"
                    step="0.5"
                    className="text-input"
                    value={weightKg}
                    onChange={(e) => setWeightKg(Number(e.target.value))}
                    required
                  />
                  <small>Utilizado para valorar la carga mecánica articular.</small>
                </div>

                <div className="wizard-field">
                  <label htmlFor="wizard-height">
                    Altura (cm) <span className="req">*</span>
                  </label>
                  <input
                    id="wizard-height"
                    type="number"
                    min="100"
                    max="250"
                    className="text-input"
                    value={heightCm}
                    onChange={(e) => setHeightCm(Number(e.target.value))}
                    required
                  />
                  <small>Permite adaptar el rango de movimiento y máquinas.</small>
                </div>

                <div className="wizard-field">
                  <label htmlFor="wizard-birth">
                    Fecha de nacimiento <span className="req">*</span>
                  </label>
                  <input
                    id="wizard-birth"
                    type="date"
                    className="text-input"
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    required
                  />
                  {calculatedAge !== null ? (
                    <small className={calculatedAge < 18 || calculatedAge > 100 ? 'error-text' : 'green-text'}>
                      {calculatedAge} años ({calculatedAge >= 18 && calculatedAge <= 100 ? 'Válido' : 'Debe tener entre 18 y 100 años'})
                    </small>
                  ) : (
                    <small>Requerido por las directrices de seguridad.</small>
                  )}
                </div>
              </div>

              <div className="wizard-sub-section">
                <h4>
                  ¿Cuántos días a la semana entrenarás? ({trainingDaysPerWeek} {trainingDaysPerWeek === 1 ? 'día' : 'días'})
                </h4>
                <p className="field-hint">
                  {trainingDaysPerWeek <= 3
                    ? '1 a 3 días: Sesiones de cuerpo completo espaciadas para maximizar estímulo y recuperación.'
                    : '4 o más días: División de torso/pierna con días adicionales de actividad regenerativa.'}
                </p>

                <div className="wizard-days-picker">
                  {[1, 2, 3, 4, 5, 6, 7].map((num) => (
                    <button
                      key={num}
                      type="button"
                      className={`wizard-day-num-btn ${trainingDaysPerWeek === num ? 'active' : ''}`}
                      onClick={() => setTrainingDaysPerWeek(num)}
                    >
                      <span>{num}</span>
                      <small>{num === 1 ? 'día' : 'días'}</small>
                    </button>
                  ))}
                </div>
              </div>

              {/* Volleyball court days only when volleyball is selected as the goal */}
              {selectedGoal === 'volleyball' && (
                <div className="wizard-sub-section">
                  <h4>Días de entrenamiento o partidos de voleibol</h4>
                  <p className="field-hint">
                    El generador evitará programar saltos pesados los mismos días o días inmediatamente posteriores para cuidar tendones.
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
                  disabled={!weightKg || !heightCm || !birthDate || (calculatedAge !== null && (calculatedAge < 18 || calculatedAge > 100))}
                  onClick={() => {
                    setError('');
                    setStep(3);
                  }}
                >
                  Siguiente: Equipamiento <ArrowRight size={18} />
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
                  <h3>Equipamiento Disponible y Salud Articular</h3>
                  <p>
                    El algoritmo seleccionará únicamente ejercicios que puedas realizar con tu material real.
                  </p>
                </div>
              </div>

              <div className="wizard-presets-bar">
                <span className="presets-label">Atajos rápidos:</span>
                <button type="button" className="text-link-btn" onClick={() => selectPreset('gym')}>
                  Gimnasio comercial
                </button>
                <span>·</span>
                <button type="button" className="text-link-btn" onClick={() => selectPreset('home')}>
                  Mancuernas + Bandas
                </button>
                <span>·</span>
                <button type="button" className="text-link-btn" onClick={() => selectPreset('all')}>
                  Todo
                </button>
                <span>·</span>
                <button type="button" className="text-link-btn" onClick={() => selectPreset('minimal')}>
                  Solo bandas
                </button>
              </div>

              <div className="wizard-equipment-grid">
                {EQUIPMENT_OPTIONS.map((equip) => {
                  const Icon = equip.icon;
                  const isChecked = availableEquipment.includes(equip.key);
                  return (
                    <button
                      key={equip.key}
                      type="button"
                      className={`wizard-equipment-card ${isChecked ? 'selected' : ''}`}
                      onClick={() => toggleEquipment(equip.key)}
                      aria-pressed={isChecked}
                    >
                      <span className="equip-icon-wrap">
                        <Icon size={20} />
                      </span>
                      <span className="equip-title">{equip.label}</span>
                      <div className="equip-status-icon">
                        {isChecked ? <Check size={16} /> : <span className="empty-dot" />}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Injury and joint screening */}
              <div className="wizard-sub-section">
                <div className="wizard-injury-header">
                  <div>
                    <h4>Filtro de Lesiones y Limitaciones Físicas</h4>
                    <p className="field-hint">
                      Si tienes alguna lesión activa en tu perfil, el algoritmo excluirá automáticamente las zonas comprometidas y restringirá saltos de impacto.
                    </p>
                  </div>
                  {onGoToProfile && (
                    <button type="button" className="text-button" onClick={onGoToProfile}>
                      Gestionar lesiones en Perfil
                    </button>
                  )}
                </div>

                {injuries.length > 0 ? (
                  <div className="wizard-injuries-summary">
                    {injuries.map((inj) => (
                      <div key={inj.id} className="wizard-injury-badge">
                        <ShieldAlert size={14} />
                        <strong>{inj.muscleName}:</strong>
                        <span>{inj.injuryName}</span>
                        <small className={`status-tag ${inj.status}`}>
                          {inj.status === 'active' ? 'Activa' : inj.status === 'recovering' ? 'Recuperando' : 'Curada'}
                        </small>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="wizard-no-injuries">
                    <CheckCircle2 size={18} className="green-text" />
                    <span>No tienes lesiones activas registradas. Todos los grupos musculares son elegibles.</span>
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
                  disabled={availableEquipment.length === 0}
                  onClick={() => {
                    setError('');
                    setStep(4);
                  }}
                >
                  Siguiente: Duración y Generar <ArrowRight size={18} />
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
                  <h3>Duración del Plan y Generación</h3>
                  <p>Define la extensión del mesociclo. La 4ª semana incluye descarga de volumen para permitir la supercompensación.</p>
                </div>
              </div>

              <div className="wizard-weeks-selector">
                <label htmlFor="wizard-weeks-field" className="wizard-weeks-label">
                  <strong>Semanas del plan:</strong>
                  <span className="weeks-count-highlight">{weeks} {weeks === 1 ? 'semana' : 'semanas'}</span>
                </label>

                <div className="wizard-weeks-buttons">
                  {[1, 2, 4, 6, 8, 12].map((num) => (
                    <button
                      key={num}
                      type="button"
                      className={`wizard-weeks-btn ${weeks === num ? 'active' : ''}`}
                      onClick={() => setWeeks(num)}
                    >
                      {num} {num === 1 ? 'sem' : 'sems'}
                    </button>
                  ))}
                </div>

                <div className="wizard-weeks-input-row">
                  <label htmlFor="wizard-weeks-field">Ajuste manual:</label>
                  <input
                    id="wizard-weeks-field"
                    aria-label="Semanas del plan"
                    type="number"
                    min={1}
                    max={12}
                    value={weeks}
                    onChange={(e) => setWeeks(Math.max(1, Math.min(12, Number(e.target.value) || 1)))}
                    className="text-input weeks-field"
                  />
                  <span>semanas (entre 1 y 12)</span>
                </div>
              </div>

              {/* Summary box before running the algorithm */}
              <div className="wizard-summary-card">
                <h4>Resumen de tu configuración:</h4>
                <div className="wizard-summary-grid">
                  <div>
                    <span>Objetivo elegido:</span>
                    <strong>{currentGoalMeta?.title || selectedGoal}</strong>
                  </div>
                  <div>
                    <span>Nivel:</span>
                    <strong>{experienceLevel}</strong>
                  </div>
                  <div>
                    <span>Frecuencia semanal:</span>
                    <strong>{trainingDaysPerWeek} días / semana</strong>
                  </div>
                  <div>
                    <span>Equipo seleccionado:</span>
                    <strong>{availableEquipment.length} elementos</strong>
                  </div>
                  <div>
                    <span>Reducción de grasa:</span>
                    <strong>{reduceBodyFat ? 'Sí (con cardio conversacional)' : 'No'}</strong>
                  </div>
                </div>
              </div>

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
                  disabled={generating || weeks < 1 || weeks > 12}
                  onClick={() => void handleGenerate()}
                >
                  {generating ? (
                    <>
                      <LoaderCircle className="spin" size={20} />
                      Calculando biomecánica y programando…
                    </>
                  ) : (
                    <>
                      <Sparkles size={20} />
                      Generar vista previa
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
                  <span className="pill green-pill">Generada con éxito</span>
                  <span className="pill">{preview.days.length} días totales</span>
                  <span className="pill">{weeks} semanas</span>
                </div>
                <h3>{preview.name}</h3>
                <p className="preview-desc">{preview.description}</p>
              </div>

              {/* Warnings from algorithm */}
              {preview.metadata.warnings.length > 0 && (
                <div className="wizard-warnings-box">
                  <div className="warnings-title">
                    <ShieldAlert size={18} />
                    <strong>Consideraciones del algoritmo:</strong>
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
                    <strong>Progresión planificada:</strong>
                    <p>{preview.metadata.generation.progression}</p>
                  </div>
                </div>
              )}

              {/* Compact weekly schedule preview */}
              <div className="wizard-days-preview-section">
                <div className="preview-section-heading">
                  <div><span>Semana 1</span><h4>Tu agenda inicial</h4></div>
                  <small>Elige un día para ver ejercicios y técnica.</small>
                </div>
                <div className="wizard-day-tabs" role="tablist" aria-label="Días de la primera semana">
                  {previewDays.map((day) => {
                    const total = day.sections.reduce((count, section) => count + section.exercises.length, 0);
                    return (
                      <button key={day.id} type="button" role="tab" aria-selected={selectedPreviewDay?.id === day.id}
                        className={`wizard-day-tab ${selectedPreviewDay?.id === day.id ? 'active' : ''} ${day.isRest ? 'rest' : ''}`}
                        onClick={() => setActivePreviewDay(day.day)}>
                        <span>{WEEK_DAYS[day.day - 1]?.slice(0, 3)}</span>
                        <strong>{day.isRest ? 'Descanso' : `${day.estimatedMinutes} min`}</strong>
                        <small>{day.isRest ? 'Recuperar' : `${total} ejercicios`}</small>
                      </button>
                    );
                  })}
                </div>
                {selectedPreviewDay && (
                  <div className="wizard-day-panel" role="tabpanel">
                    <div className="wizard-day-panel-head">
                      <div><span>{WEEK_DAYS[selectedPreviewDay.day - 1]}</span><h5>{selectedPreviewDay.type}</h5></div>
                      {!selectedPreviewDay.isRest && <strong>{selectedPreviewDay.estimatedMinutes} min</strong>}
                    </div>
                    {selectedPreviewDay.isRest ? (
                      <div className="wizard-rest-message"><CheckCircle2 size={22} /><span>Día libre para recuperar y llegar fuerte a la próxima sesión.</span></div>
                    ) : selectedPreviewDay.sections.map((section) => section.exercises.length > 0 && (
                      <div key={section.id} className="wizard-day-section">
                        <div className="section-title-tag">{section.title}</div>
                        <div className="section-exercises-list">
                          {section.exercises.map((exercise) => (
                            <div key={exercise.id} className="wizard-exercise-item">
                              <div className="exercise-index"><Dumbbell size={17} /></div>
                              <div className="exercise-main">
                                <div className="exercise-header-row">
                                  <strong className="exercise-name">{exercise.name}</strong>
                                  {exercise.videos?.length > 0 && <span className="video-ready"><PlayerPlay size={13} /> Video</span>}
                                </div>
                                <div className="exercise-dosing">
                                  <span>{exercise.sets} series × {exercise.reps}</span>
                                  <span>Descanso {exercise.restSeconds ?? 60}s</span>
                                </div>
                                {(exercise.techniqueExplanation || exercise.techniqueSteps?.length) && (
                                  <details className="exercise-technique-details">
                                    <summary>Técnica y ejecución</summary>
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
                  <RotateCcw size={16} /> Ajustar parámetros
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
        </div>
      )}
    </div>
  );
}
