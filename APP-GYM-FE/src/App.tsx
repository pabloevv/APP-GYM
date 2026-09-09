import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  Activity,
  ArrowDown,
  ArrowRight,
  BarChart3,
  CalendarDays,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock3,
  Coffee,
  Dumbbell,
  Flame,
  Info,
  Leaf,
  ListChecks,
  Pencil,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Target,
  Trophy,
  Trash2,
  Upload,
  X,
  Zap,
} from "lucide-react";
import type {
  Exercise,
  ExerciseVideo,
  Plan,
  SectionId,
  WorkoutDay,
} from "./types";
import {
  categories,
  categoryLabel,
  formatDuration,
} from "./lib/storage";
import type { AppData } from "./lib/storage";
import { fetchAppData, saveAppData } from "./lib/api";
import { ImportPanel } from "./components/ImportPanel";
import { Modal } from "./components/Modal";
import { MuscleMap } from "./components/MuscleMap";
import { ExercisePlayer } from "./components/ExercisePlayer";
import { FullPlanEditor } from "./components/FullPlanEditor";
import { createId } from "./lib/id";

type Page = "plan" | "library" | "progress" | "import" | "edit-plan";
const sectionDescriptions = {
  warmup: "Prepara tu cuerpo para moverte.",
  main: "Aquí es donde construyes tu progreso.",
  cooldown: "Baja el ritmo. Recupera el equilibrio.",
};
const normalize = (value: string) => value.trim().toLocaleLowerCase("es");

function App() {
  const [storedData, setData] = useState<AppData | null>(null);
  const [page, setPage] = useState<Page>("plan");
  const [toast, setToast] = useState("");
  const [storageError, setStorageError] = useState("");
  const [dayNumber, setDayNumber] = useState(1);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarFilter, setCalendarFilter] = useState("all");
  const [activeSection, setActiveSection] = useState<SectionId>("main");
  const [started, setStarted] = useState(false);
  const [playerExercise, setPlayerExercise] = useState<Exercise | null>(null);
  const [exerciseEditor, setExerciseEditor] = useState<{
    section: SectionId;
    exercise?: Exercise;
  } | null>(null);
  const [libraryFilter, setLibraryFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [finishOpen, setFinishOpen] = useState(false);
  const [planInfoOpen, setPlanInfoOpen] = useState(false);
  const [planEditor, setPlanEditor] = useState<Plan | null>(null);
  const [deletingLibraryPlanId, setDeletingLibraryPlanId] = useState<string | null>(null);
  const sectionRef = useRef<HTMLDivElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    void fetchAppData()
      .then((loaded) => {
        setData(loaded);
        const activePlan = loaded.plans.find((plan) => plan.id === loaded.activePlanId) || loaded.plans[0];
        setDayNumber(activePlan.days.find((day) => !loaded.progress[activePlan.id]?.[day.id]?.completedAt)?.day || 1);
      })
      .catch((cause) => setStorageError(cause instanceof Error ? cause.message : "No se pudieron cargar los datos."));
  }, []);

  if (!storedData) {
    return <main className="app-shell"><p className="storage-error">{storageError || "Cargando tus rutinas…"}</p></main>;
  }
  const data = storedData;

  const plan =
    data.plans.find((p) => p.id === data.activePlanId) || data.plans[0];
  const day = plan.days.find((d) => d.day === dayNumber) || plan.days[0];
  const progress = data.progress[plan.id] || {};
  const completedDays = plan.days.filter((d) => progress[d.id]?.completedAt);
  const completedTraining = completedDays.filter((d) => !d.isRest);
  const trainingDays = plan.days.filter((d) => !d.isRest);
  const percentage = Math.round(
    (completedDays.length / plan.days.length) * 100,
  );
  const week = Math.ceil(day.day / 7);
  const totalWeeks = Math.ceil(plan.days.length / 7);
  const weekDays = plan.days.filter((d) => d.week === week);
  const currentProgress = progress[day.id] || { exercises: [] };
  const section =
    day.sections.find((s) => s.id === activeSection) || day.sections[1];
  const allExercises = day.sections.flatMap((s) => s.exercises);
  const selectedIsDone = Boolean(currentProgress.completedAt);

  function notify(message: string) {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = setTimeout(() => setToast(""), 6000);
  }
  function persist(next: AppData) {
    setData(next);
    setStorageError("");
    void saveAppData(next).catch((cause) =>
      setStorageError(cause instanceof Error ? cause.message : "No se pudo guardar en el servidor."),
    );
    return true;
  }
  function updatePlan(next: Plan) {
    return persist({
      ...data,
      plans: data.plans.map((p) => (p.id === next.id ? next : p)),
    });
  }
  function navigate(next: Page) {
    setPage(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function selectDay(next: WorkoutDay) {
    setDayNumber(next.day);
    setStarted(false);
    setActiveSection("main");
    setCalendarOpen(false);
    setPage("plan");
  }
  function selectPlan(next: Plan) {
    if (persist({ ...data, activePlanId: next.id })) {
      setDayNumber(
        next.days.find((d) => !data.progress[next.id]?.[d.id]?.completedAt)
          ?.day || 1,
      );
      setStarted(false);
      setPage("plan");
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }
  function saveImported(next: Plan) {
    if (
      !persist({ ...data, plans: [...data.plans, next], activePlanId: next.id })
    )
      return false;
    setDayNumber(1);
    setStarted(false);
    setPage("plan");
    setActiveSection("main");
    notify(`«${next.name}» se guardó en tus rutinas.`);
    window.scrollTo({ top: 0 });
    return true;
  }
  function toggleExercise(exercise: Exercise) {
    const checked = currentProgress.exercises.includes(exercise.id);
    const next = {
      ...currentProgress,
      exercises: checked
        ? currentProgress.exercises.filter((id) => id !== exercise.id)
        : [...currentProgress.exercises, exercise.id],
    };
    if (checked) delete next.completedAt;
    persist({
      ...data,
      progress: {
        ...data.progress,
        [plan.id]: { ...progress, [day.id]: next },
      },
    });
  }
  function finishDay() {
    const next = selectedIsDone
      ? { exercises: [] }
      : {
          exercises: allExercises.map((e) => e.id),
          completedAt: new Date().toISOString(),
        };
    if (
      persist({
        ...data,
        progress: {
          ...data.progress,
          [plan.id]: { ...progress, [day.id]: next },
        },
      })
    ) {
      setFinishOpen(false);
      notify(
        selectedIsDone
          ? "El día vuelve a estar pendiente."
          : day.isRest
            ? "Día de descanso registrado."
            : "¡Un paso más! Entrenamiento completado.",
      );
    }
  }
  function saveVideos(videos: ExerciseVideo[]) {
    if (!playerExercise) return false;
    const name = normalize(playerExercise.name);
    const next = {
      ...plan,
      days: plan.days.map((d) => ({
        ...d,
        sections: d.sections.map((s) => ({
          ...s,
          exercises: s.exercises.map((e) =>
            normalize(e.name) === name ? { ...e, videos } : e,
          ),
        })),
      })),
    };
    if (updatePlan(next)) {
      setPlayerExercise({ ...playerExercise, videos });
      notify("Vistas de vídeo guardadas en esta rutina.");
      return true;
    }
    return false;
  }
  function saveExercise(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!exerciseEditor) return;
    const fields = new FormData(event.currentTarget);
    const existing = exerciseEditor.exercise;
    const exercise: Exercise = {
      id: existing?.id || `exercise-${createId()}`,
      name: String(fields.get("name")).trim(),
      sets: fields.get("sets") ? Number(fields.get("sets")) : null,
      reps: String(fields.get("reps") || "").trim() || null,
      restSeconds: fields.get("rest") ? Number(fields.get("rest")) : null,
      estimatedMinutes: Number(fields.get("minutes") || 5),
      durationIsEstimated: true,
      material: String(fields.get("material") || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      materialIsInferred: false,
      muscles: existing?.muscles || [],
      notes: String(fields.get("notes") || "").trim() || null,
      videos: existing?.videos || [],
    };
    if (!exercise.name) return;
    const sections = day.sections.map((s) => {
      if (s.id !== exerciseEditor.section) return s;
      const exercises = existing
        ? s.exercises.map((e) => (e.id === existing.id ? exercise : e))
        : [...s.exercises, exercise];
      return {
        ...s,
        exercises,
        estimatedMinutes: exercises.reduce(
          (sum, e) => sum + e.estimatedMinutes,
          0,
        ),
        durationIsEstimated: true,
      };
    });
    const exercises = sections.flatMap((s) => s.exercises);
    const nextDay = {
      ...day,
      sections,
      estimatedMinutes: sections.reduce(
        (sum, s) => sum + s.estimatedMinutes,
        0,
      ),
      material: [...new Set(exercises.flatMap((e) => e.material))],
      muscles: [...new Set(exercises.flatMap((e) => e.muscles))],
      materialIsInferred: exercises.some((e) => e.materialIsInferred),
    };
    const nextPlan = {
      ...plan,
      days: plan.days.map((d) => (d.id === day.id ? nextDay : d)),
    };
    // A newly added exercise makes a previously finished day pending again.
    const nextProgress = { ...currentProgress };
    if (!existing) delete nextProgress.completedAt;
    if (
      persist({
        ...data,
        plans: data.plans.map((p) => (p.id === plan.id ? nextPlan : p)),
        progress: {
          ...data.progress,
          [plan.id]: { ...progress, [day.id]: nextProgress },
        },
      })
    ) {
      setExerciseEditor(null);
      notify(
        existing ? "Ejercicio actualizado." : "Ejercicio añadido a la sección.",
      );
    }
  }

  const navItems = [
    { id: "plan" as const, title: "Mi plan", icon: CalendarDays },
    { id: "library" as const, title: "Mis rutinas", icon: Dumbbell },
    { id: "progress" as const, title: "Mi progreso", icon: BarChart3 },
  ];
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a
          href="#"
          className="brand"
          aria-label="Pulso, ir a mi plan"
          onClick={(event) => {
            event.preventDefault();
            navigate("plan");
          }}
        >
          <span className="brand-symbol">
            <Activity size={27} strokeWidth={2.8} />
          </span>
          pulso<span className="brand-dot">.</span>
        </a>
        <span className="sidebar-label">TU ESPACIO</span>
        <nav aria-label="Navegación principal">
          {navItems.map((item) => (
            <button
              key={item.id}
              className={`nav-item ${page === item.id ? "active" : ""}`}
              onClick={() => navigate(item.id)}
              aria-current={page === item.id ? "page" : undefined}
            >
              <item.icon size={21} />
              <span>{item.title}</span>
              {page === item.id && <span className="nav-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-plan">
          <div className="sidebar-plan-icon">
            <Zap size={21} />
          </div>
          <p>
            El cambio empieza
            <br />
            con un movimiento.
          </p>
          <span>Haz que hoy cuente.</span>
          <div className="mini-progress">
            <i style={{ width: `${percentage}%` }} />
          </div>
          <small>
            {completedDays.length} de {plan.days.length} días completados
          </small>
        </div>
        <button
          className={`nav-item import-nav ${page === "import" ? "active" : ""}`}
          onClick={() => navigate("import")}
        >
          <Upload size={20} />
          <span>Importar rutina</span>
          <Plus size={16} />
        </button>
        <div className="sidebar-footer">
          <span className="avatar">TÚ</span>
          <div>
            <strong>Tu espacio personal</strong>
            <span>
              <span className="status-dot" /> Sincronizado con la API
            </span>
          </div>
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            Mi espacio
            <ChevronRight size={14} />
            <span>
              {page === "import"
                ? "Importar rutina"
                : navItems.find((n) => n.id === page)?.title}
            </span>
          </div>
          <a
            className="mobile-brand"
            href="#"
            onClick={(e) => {
              e.preventDefault();
              navigate("plan");
            }}
          >
            <Activity size={24} />
            pulso.
          </a>
          <div className="topbar-right">
            <span className="today-date">
              {new Intl.DateTimeFormat("es", {
                weekday: "long",
                day: "numeric",
                month: "long",
              }).format(new Date())}
            </span>
            <span className="topbar-divider" />
            <span className="small-avatar">TÚ</span>
          </div>
        </header>
        <main id="main-content">
          {storageError && (
            <div className="storage-error" role="alert">
              <Info size={19} />
              <p>{storageError}</p>
              <button
                className="icon-button"
                aria-label="Cerrar aviso"
                onClick={() => setStorageError("")}
              >
                <X size={18} />
              </button>
            </div>
          )}
          {page === "plan" && (
            <div className="page-enter">
              <div className="page-title">
                <div>
                  <div className="eyebrow">CONSTANCIA ANTES QUE PERFECCIÓN</div>
                  <h1>
                    Mi plan<span className="heading-dot">.</span>
                  </h1>
                  <p>Un nuevo día para acercarte a tu objetivo.</p>
                </div>
                <button
                  className="secondary-button desktop-import"
                  onClick={() => navigate("import")}
                >
                  <Plus size={17} /> Importar rutina
                </button>
              </div>

              <section className="plan-hero" aria-label="Resumen de tu plan">
                <img
                  src="/images/gym.jpg"
                  alt="Zona de entrenamiento con pesas y máquinas"
                  className="hero-image"
                />
                <div className="hero-gradient" />
                <div className="hero-content">
                  <span className="pill hero-pill">
                    <span /> {categoryLabel(plan.category)}
                  </span>
                  <h2>
                    Más fuerte.
                    <br />
                    Un día a la vez.
                  </h2>
                  <p className="hero-plan-name">{plan.name}</p>
                  <div className="hero-meta">
                    <span>
                      <CalendarDays size={16} />
                      {totalWeeks} semanas
                    </span>
                    <span className="meta-dot">·</span>
                    <span>
                      <Dumbbell size={16} />
                      {trainingDays.length} entrenamientos
                    </span>
                  </div>
                  <button
                    className="hero-link"
                    onClick={() => setCalendarOpen(true)}
                  >
                    Ver plan completo <ArrowUpRightIcon />
                  </button>
                </div>
                <div className="hero-bottom">
                  <div className="hero-progress-copy">
                    <span>Tu camino hasta aquí</span>
                    <strong>
                      {completedDays.length}
                      <small> / {plan.days.length} días</small>
                    </strong>
                  </div>
                  <div className="hero-progress-track">
                    <span style={{ width: `${percentage}%` }} />
                  </div>
                  <strong className="hero-percentage">{percentage}%</strong>
                </div>
                <div className="hero-corner">
                  <Activity size={21} />
                  <span>
                    PROGRESO REAL.
                    <br />A TU RITMO.
                  </span>
                </div>
              </section>

              <section
                className="week-section"
                aria-label="Días de la semana del plan"
              >
                <div className="week-heading">
                  <div>
                    <h2>
                      Tu semana <span>{String(week).padStart(2, "0")}</span>
                      <small> / {totalWeeks}</small>
                    </h2>
                    <span className="week-phase">{day.phase}</span>
                  </div>
                  <div className="week-actions">
                    <button
                      className="text-button calendar-link"
                      onClick={() => setCalendarOpen(true)}
                    >
                      <CalendarDays size={16} /> Ver calendario
                    </button>
                    <div className="arrow-pair">
                      <button
                        className="icon-button"
                        disabled={week <= 1}
                        onClick={() => selectDay(plan.days[(week - 2) * 7])}
                        aria-label="Semana anterior"
                      >
                        <ChevronLeft size={19} />
                      </button>
                      <button
                        className="icon-button"
                        disabled={week >= totalWeeks}
                        onClick={() => selectDay(plan.days[week * 7])}
                        aria-label="Semana siguiente"
                      >
                        <ChevronRight size={19} />
                      </button>
                    </div>
                  </div>
                </div>
                <div className="week-grid">
                  {weekDays.map((d) => {
                    const done = Boolean(progress[d.id]?.completedAt);
                    return (
                      <button
                        key={d.id}
                        className={`day-card ${d.id === day.id ? "selected" : ""} ${done ? "completed" : ""} ${d.isRest ? "rest" : ""}`}
                        onClick={() => selectDay(d)}
                        aria-label={`Día ${d.day}: ${d.type}${done ? ", completado" : ""}`}
                        aria-pressed={d.id === day.id}
                      >
                        <span className="day-card-top">
                          DÍA
                          {done ? (
                            <CheckCircle2 size={15} />
                          ) : d.isRest ? (
                            <Coffee size={14} />
                          ) : (
                            <Dumbbell size={14} />
                          )}
                        </span>
                        <strong>{String(d.day).padStart(2, "0")}</strong>
                        <span className="day-card-type">
                          <span className="day-type-full">{d.type}</span>
                          <span className="day-type-short">
                            {d.type.replace(/^Fuerza\s+/i, "")}
                          </span>
                        </span>
                        <span className="day-card-status">
                          {done
                            ? "Completado"
                            : d.id === day.id
                              ? "Seleccionado"
                              : d.isRest
                                ? "Recuperación"
                                : "Por completar"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <div className="workout-heading">
                <div>
                  <div className="eyebrow">
                    {selectedIsDone
                      ? "UN PASO MÁS, CONSEGUIDO"
                      : "TU SIGUIENTE MOVIMIENTO"}
                  </div>
                  <h2>
                    Día {day.day}
                    <span className="title-separator">/</span>
                    {day.type}
                  </h2>
                </div>
                <span
                  className={`pill workout-status ${selectedIsDone ? "done" : ""}`}
                >
                  {selectedIsDone ? (
                    <CheckCircle2 size={14} />
                  ) : (
                    <span className="status-dot" />
                  )}
                  {selectedIsDone ? "Completado" : "A tu ritmo"}
                </span>
              </div>

              {day.isRest ? (
                <section className="rest-panel panel">
                  <div className="rest-illustration">
                    <Coffee size={50} strokeWidth={1.3} />
                    <span>
                      <Leaf size={22} />
                    </span>
                  </div>
                  <div className="eyebrow">RECUPERAR TAMBIÉN ES AVANZAR</div>
                  <h2>Hoy toca bajar el ritmo.</h2>
                  <p>
                    Tu plan tiene un día de descanso. Disfruta de la pausa y
                    vuelve cuando estés listo.
                  </p>
                  <button
                    className="primary-button"
                    onClick={() => setFinishOpen(true)}
                  >
                    {selectedIsDone ? (
                      <CheckCircle2 size={18} />
                    ) : (
                      <Check size={18} />
                    )}{" "}
                    {selectedIsDone
                      ? "Descanso registrado"
                      : "Registrar día de descanso"}
                  </button>
                  <button
                    className="text-button"
                    onClick={() => {
                      const next = plan.days.find(
                        (d) => d.day > day.day && !d.isRest,
                      );
                      if (next) selectDay(next);
                      else setCalendarOpen(true);
                    }}
                  >
                    Ver próximo entrenamiento <ArrowRight size={16} />
                  </button>
                </section>
              ) : (
                <div className="workout-layout">
                  <div className="routine-column">
                    <section className="routine-cover">
                      <img
                        src="/images/training.jpg"
                        alt="Persona preparándose para entrenar junto a una barra de pesas"
                      />
                      <div className="routine-cover-shade" />
                      <div className="routine-cover-content">
                        <span className="eyebrow">TU SESIÓN DE HOY</span>
                        <h3>Entra en movimiento.</h3>
                        <div>
                          <span>
                            <Clock3 size={15} />
                            {formatDuration(day.estimatedMinutes)} estimados*
                          </span>
                          <span>
                            <ListChecks size={15} />
                            {allExercises.length} ejercicios
                          </span>
                        </div>
                      </div>
                      <button
                        className="start-button"
                        onClick={() => {
                          setStarted(true);
                          setActiveSection(
                            day.sections.find((s) => s.exercises.length)?.id ||
                              "main",
                          );
                          setTimeout(
                            () =>
                              sectionRef.current?.scrollIntoView({
                                behavior: "smooth",
                                block: "start",
                              }),
                            30,
                          );
                        }}
                      >
                        <Play size={18} fill="currentColor" />
                        {started
                          ? "Continuar"
                          : selectedIsDone
                            ? "Ver rutina"
                            : "Empezar rutina"}
                      </button>
                    </section>
                    <div className="section-card panel" ref={sectionRef}>
                      <div
                        className="section-tabs"
                        role="tablist"
                        aria-label="Secciones de entrenamiento"
                      >
                        {day.sections.map((s, i) => (
                          <button
                            role="tab"
                            aria-selected={s.id === activeSection}
                            aria-controls={`section-${s.id}`}
                            id={`tab-${s.id}`}
                            tabIndex={s.id === activeSection ? 0 : -1}
                            onKeyDown={(event) => {
                              if (
                                event.key === "ArrowRight" ||
                                event.key === "ArrowLeft"
                              ) {
                                event.preventDefault();
                                const next =
                                  day.sections[
                                    (i + (event.key === "ArrowRight" ? 1 : 2)) %
                                      3
                                  ];
                                setActiveSection(next.id);
                                document
                                  .getElementById(`tab-${next.id}`)
                                  ?.focus();
                              }
                            }}
                            key={s.id}
                            className={s.id === activeSection ? "active" : ""}
                            onClick={() => setActiveSection(s.id)}
                          >
                            <span>0{i + 1}</span>
                            {s.title}
                          </button>
                        ))}
                      </div>
                      <div
                        role="tabpanel"
                        id={`section-${section.id}`}
                        aria-labelledby={`tab-${section.id}`}
                        className="section-body"
                      >
                        <div className="section-intro">
                          <div>
                            <p>{sectionDescriptions[section.id]}</p>
                            <div className="section-duration">
                              <Clock3 size={14} />
                              {section.exercises.length
                                ? `${formatDuration(section.estimatedMinutes)} estimados`
                                : "Duración pendiente"}
                              <span>·</span>
                              {section.exercises.length} ejercicios
                            </div>
                          </div>
                          <button
                            className="icon-button add-exercise"
                            aria-label={`Añadir ejercicio a ${section.title}`}
                            onClick={() =>
                              setExerciseEditor({ section: section.id })
                            }
                          >
                            <Plus size={20} />
                          </button>
                        </div>
                        {section.exercises.length ? (
                          <div className="exercise-list">
                            {section.exercises.map((exercise, index) => {
                              const done = currentProgress.exercises.includes(
                                exercise.id,
                              );
                              return (
                                <div
                                  className={`exercise-row ${done ? "is-complete" : ""}`}
                                  key={exercise.id}
                                >
                                  <button
                                    className="exercise-thumbnail"
                                    aria-label={`Ver vídeo de ${exercise.name}`}
                                    onClick={() => setPlayerExercise(exercise)}
                                  >
                                    <span className="exercise-number">
                                      {String(index + 1).padStart(2, "0")}
                                    </span>
                                    <Dumbbell size={23} strokeWidth={1.4} />
                                    <span className="thumbnail-play">
                                      <Play size={9} fill="currentColor" />
                                    </span>
                                  </button>
                                  <button
                                    className="exercise-info"
                                    onClick={() => setPlayerExercise(exercise)}
                                  >
                                    <h4>{exercise.name}</h4>
                                    <p>
                                      {exercise.sets
                                        ? `${exercise.sets} series`
                                        : "Series por definir"}
                                      <span>·</span>
                                      {exercise.reps
                                        ? /^\d+$/.test(exercise.reps)
                                          ? `${exercise.reps} rep.`
                                          : exercise.reps
                                        : `${exercise.estimatedMinutes} min est.`}
                                    </p>
                                    <span
                                      className={`video-indicator ${exercise.videos.length ? "available" : ""}`}
                                    >
                                      <Play size={10} />
                                      {exercise.videos.length
                                        ? `${exercise.videos.length} ${exercise.videos.length === 1 ? "vista disponible" : "vistas disponibles"}`
                                        : "Añadir vídeo"}
                                    </span>
                                  </button>
                                  <button
                                    className="icon-button edit-exercise"
                                    onClick={() =>
                                      setExerciseEditor({
                                        section: section.id,
                                        exercise,
                                      })
                                    }
                                    aria-label={`Editar ${exercise.name}`}
                                  >
                                    <Pencil size={15} />
                                  </button>
                                  <button
                                    className={`exercise-check ${done ? "checked" : ""}`}
                                    onClick={() => toggleExercise(exercise)}
                                    aria-label={`${done ? "Desmarcar" : "Completar"} ${exercise.name}`}
                                    aria-pressed={done}
                                  >
                                    {done ? (
                                      <Check size={18} />
                                    ) : (
                                      <Circle size={22} strokeWidth={1.3} />
                                    )}
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="empty-section">
                            <span>
                              {section.id === "warmup" ? (
                                <Flame size={28} />
                              ) : (
                                <Leaf size={28} />
                              )}
                            </span>
                            <h3>Esta parte está por completar</h3>
                            <p>
                              Tu Excel no incluye ejercicios de{" "}
                              {section.title.toLocaleLowerCase("es")}. Añade los
                              de tu plan para tener toda la sesión aquí.
                            </p>
                            <button
                              className="secondary-button"
                              onClick={() =>
                                setExerciseEditor({ section: section.id })
                              }
                            >
                              <Plus size={16} /> Añadir ejercicio
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="section-footer">
                        <Info size={14} />
                        <span>
                          Las series y repeticiones vienen del Excel; puedes
                          completar vídeos y descansos en cada ejercicio.
                        </span>
                      </div>
                    </div>
                    <div className="finish-row">
                      <div>
                        <span className="finish-icon">
                          <CheckCheck size={21} />
                        </span>
                        <div>
                          <strong>
                            {selectedIsDone
                              ? "¡Sesión completada!"
                              : "Cada ejercicio cuenta"}
                          </strong>
                          <p>
                            {currentProgress.exercises.length} de{" "}
                            {allExercises.length} ejercicios completados
                          </p>
                        </div>
                      </div>
                      <button
                        className={
                          selectedIsDone ? "secondary-button" : "primary-button"
                        }
                        onClick={() => setFinishOpen(true)}
                      >
                        {selectedIsDone ? "Editar estado" : "Finalizar sesión"}
                        <Check size={16} />
                      </button>
                    </div>
                  </div>
                  <aside className="workout-aside">
                    <section className="panel muscles-card">
                      <div className="card-heading">
                        <span className="icon-label">
                          <Target size={18} /> Enfoque muscular
                        </span>
                        <span className="tiny-pill">HOY</span>
                      </div>
                      <MuscleMap muscles={day.muscles} />
                      <p className="muted-note">
                        Orientativo según los ejercicios del plan.
                      </p>
                    </section>
                    <section className="panel equipment-card">
                      <h3>
                        <Dumbbell size={18} /> Prepara tu material
                      </h3>
                      <div className="equipment-list">
                        {day.material.length ? (
                          day.material.map((item) => (
                            <span key={item}>
                              <Check size={14} />
                              {item}
                            </span>
                          ))
                        ) : (
                          <span>Material por especificar</span>
                        )}
                      </div>
                      <p className="muted-note">
                        {day.materialIsInferred
                          ? "Sugerido por el nombre de los ejercicios. Puedes ajustarlo en cada ficha."
                          : "Material indicado en tus ejercicios."}
                      </p>
                    </section>
                    <div className="estimate-note">
                      <Clock3 size={16} />
                      <p>
                        * {formatDuration(day.estimatedMinutes)} es la suma de
                        las secciones con ejercicios. Base: 5 min por ejercicio
                        sin duración definida. Calentamiento y vuelta a la calma
                        pendientes no están incluidos.
                      </p>
                    </div>
                  </aside>
                </div>
              )}
            </div>
          )}

          {page === "library" && (
            <div className="page-enter">
              <div className="page-title">
                <div>
                  <div className="eyebrow">
                    DIFERENTES OBJETIVOS. EL MISMO IMPULSO.
                  </div>
                  <h1>
                    Mis rutinas<span className="heading-dot">.</span>
                  </h1>
                  <p>Todos tus planes, en un solo lugar.</p>
                </div>
                <button
                  className="primary-button"
                  onClick={() => navigate("import")}
                >
                  <Plus size={18} /> Nueva rutina
                </button>
              </div>
              <div className="library-toolbar">
                <div className="category-filters">
                  <button
                    className={libraryFilter === "all" ? "active" : ""}
                    onClick={() => setLibraryFilter("all")}
                  >
                    Todas <span>{data.plans.length}</span>
                  </button>
                  {categories.map((c) => (
                    <button
                      className={libraryFilter === c.id ? "active" : ""}
                      key={c.id}
                      onClick={() => setLibraryFilter(c.id)}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
                <label className="search-field">
                  <Search size={17} />
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Buscar rutina"
                    aria-label="Buscar rutina"
                  />
                </label>
              </div>
              <div className="library-grid">
                {data.plans
                  .filter(
                    (p) =>
                      (libraryFilter === "all" ||
                        p.category === libraryFilter) &&
                      normalize(p.name).includes(normalize(search)),
                  )
                  .map((p) => {
                    const done = p.days.filter(
                      (d) => data.progress[p.id]?.[d.id]?.completedAt,
                    ).length;
                    return (
                      <article className="library-card panel" key={p.id}>
                        <div className="library-card-image">
                          <img
                            src={
                              p.category === "home"
                                ? "/images/training.jpg"
                                : "/images/gym.jpg"
                            }
                            alt=""
                          />
                          <span className="pill">
                            {categoryLabel(p.category)}
                          </span>
                          {p.id === plan.id && (
                            <span className="active-plan-badge">
                              <span /> Plan activo
                            </span>
                          )}
                        </div>
                        <div className="library-card-content">
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                            <div style={{ paddingRight: '0.5rem' }}>
                              <span className="eyebrow">
                                {Math.ceil(p.days.length / 7)} SEMANAS ·{" "}
                                {p.days.length} DÍAS
                              </span>
                              <h2>{p.name}</h2>
                            </div>
                            <div style={{ display: 'flex', gap: '0.5rem' }}>
                              {deletingLibraryPlanId === p.id ? (
                                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                                  <button
                                    className="text-button"
                                    onClick={() => setDeletingLibraryPlanId(null)}
                                    style={{ fontSize: '0.8rem', padding: '0.2rem 0.5rem' }}
                                  >
                                    Cancelar
                                  </button>
                                  <button
                                    className="primary-button"
                                    onClick={() => {
                                      if (data.plans.length === 1) {
                                        notify("La última rutina no se puede eliminar.");
                                        setDeletingLibraryPlanId(null);
                                        return;
                                      }
                                      const nextPlans = data.plans.filter(planItem => planItem.id !== p.id);
                                      const nextActiveId = data.activePlanId === p.id ? nextPlans[0].id : data.activePlanId;
                                      
                                      if (persist({ ...data, plans: nextPlans, activePlanId: nextActiveId })) {
                                        notify("Rutina eliminada.");
                                        setDeletingLibraryPlanId(null);
                                      }
                                    }}
                                    style={{ backgroundColor: '#ff3b30', fontSize: '0.8rem', padding: '0.4rem 0.8rem' }}
                                  >
                                    Confirmar
                                  </button>
                                </div>
                              ) : (
                                <button
                                  className="icon-button"
                                  onClick={() => setDeletingLibraryPlanId(p.id)}
                                  aria-label={`Eliminar ${p.name}`}
                                  title="Eliminar rutina"
                                  style={{ color: '#ff3b30' }}
                                >
                                  <Trash2 size={18} />
                                </button>
                              )}
                              <button
                                className="icon-button"
                                onClick={() => {
                                  setPlanEditor(p);
                                  navigate("edit-plan");
                                }}
                                aria-label={`Editar ${p.name}`}
                                title="Editar rutina"
                              >
                                <Pencil size={18} />
                              </button>
                            </div>
                          </div>
                          <p>{p.description}</p>
                          <div className="library-progress-label">
                            <span>{done} días completados</span>
                            <strong>
                              {Math.round((done / p.days.length) * 100)}%
                            </strong>
                          </div>
                          <div className="mini-progress">
                            <i
                              style={{
                                width: `${(done / p.days.length) * 100}%`,
                              }}
                            />
                          </div>
                          <button
                            className="secondary-button full-width"
                            onClick={() => selectPlan(p)}
                          >
                            {p.id === plan.id
                              ? "Continuar mi plan"
                              : "Elegir esta rutina"}
                            <ArrowRight size={17} />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                <button
                  className="new-routine-card"
                  onClick={() => navigate("import")}
                >
                  <span>
                    <Plus size={28} />
                  </span>
                  <h3>
                    Tu próximo objetivo
                    <br />
                    empieza aquí.
                  </h3>
                  <p>Importa un Excel y crea una nueva rutina.</p>
                  <strong>
                    Importar rutina <ArrowRight size={16} />
                  </strong>
                </button>
              </div>
              {data.plans.filter(
                (p) =>
                  (libraryFilter === "all" || p.category === libraryFilter) &&
                  normalize(p.name).includes(normalize(search)),
              ).length === 0 && (
                <p className="empty-filter">
                  No hay rutinas con estos filtros. Importa una o selecciona
                  otra categoría.
                </p>
              )}
              <div className="library-note">
                <ShieldCheck size={19} />
                <p>
                  Tus rutinas y tu progreso se guardan en el servidor y están
                  disponibles para cualquier cliente autorizado de la API.
                </p>
              </div>
            </div>
          )}

          {page === "progress" && (
            <div className="page-enter">
              <div className="page-title">
                <div>
                  <div className="eyebrow">CADA PASO DEJA HUELLA</div>
                  <h1>
                    Mi progreso<span className="heading-dot">.</span>
                  </h1>
                  <p>{plan.name}</p>
                </div>
                <button
                  className="secondary-button"
                  onClick={() => setCalendarOpen(true)}
                >
                  <CalendarDays size={17} /> Ver calendario
                </button>
              </div>
              <div className="stat-grid">
                <div className="panel stat-card">
                  <span>
                    <Trophy size={21} />
                  </span>
                  <strong>
                    {completedTraining.length}
                    <small> / {trainingDays.length}</small>
                  </strong>
                  <p>Entrenamientos completados</p>
                </div>
                <div className="panel stat-card">
                  <span>
                    <Clock3 size={21} />
                  </span>
                  <strong>
                    {formatDuration(
                      completedTraining.reduce(
                        (sum, d) => sum + d.estimatedMinutes,
                        0,
                      ),
                    )}
                  </strong>
                  <p>Tiempo estimado acumulado</p>
                </div>
                <div className="panel stat-card">
                  <span>
                    <Target size={21} />
                  </span>
                  <strong>
                    {percentage}
                    <small>%</small>
                  </strong>
                  <p>Del camino recorrido</p>
                </div>
              </div>
              <section className="panel progress-overview">
                <div className="card-heading">
                  <h2>Un día a la vez</h2>
                  <span className="muted-note">
                    {completedDays.length} de {plan.days.length} días
                  </span>
                </div>
                <div className="progress-heatmap">
                  {plan.days.map((d) => (
                    <button
                      title={`Día ${d.day}: ${d.type}`}
                      aria-label={`Ver día ${d.day}${progress[d.id]?.completedAt ? " completado" : ""}`}
                      key={d.id}
                      className={`${progress[d.id]?.completedAt ? "done" : ""} ${d.isRest ? "rest" : ""}`}
                      onClick={() => selectDay(d)}
                    >
                      {d.day}
                    </button>
                  ))}
                </div>
                <div className="calendar-legend">
                  <span>
                    <i className="legend-done" />
                    Completado
                  </span>
                  <span>
                    <i />
                    Pendiente
                  </span>
                  <span>
                    <i className="legend-rest" />
                    Descanso
                  </span>
                </div>
              </section>
              <section className="panel history-section">
                <h2>Tu historial</h2>
                {completedDays.length ? (
                  [...completedDays]
                    .sort((a, b) =>
                      (progress[b.id]?.completedAt || "").localeCompare(
                        progress[a.id]?.completedAt || "",
                      ),
                    )
                    .map((d) => (
                      <button
                        className="history-row"
                        key={d.id}
                        onClick={() => selectDay(d)}
                      >
                        <span className="history-check">
                          <Check size={20} />
                        </span>
                        <div>
                          <strong>
                            Día {d.day} · {d.type}
                          </strong>
                          <span>
                            {new Intl.DateTimeFormat("es", {
                              day: "numeric",
                              month: "long",
                              year: "numeric",
                            }).format(new Date(progress[d.id].completedAt!))}
                          </span>
                        </div>
                        <span className="history-time">
                          {d.isRest
                            ? "Descanso"
                            : `${formatDuration(d.estimatedMinutes)} est.`}
                        </span>
                        <ChevronRight size={18} />
                      </button>
                    ))
                ) : (
                  <div className="history-empty">
                    <Activity size={35} />
                    <h3>Tu historia está por empezar.</h3>
                    <p>Completa tu primera sesión y verás tus avances aquí.</p>
                    <button
                      className="primary-button"
                      onClick={() => navigate("plan")}
                    >
                      Ir a mi entrenamiento <ArrowRight size={17} />
                    </button>
                  </div>
                )}
              </section>
            </div>
          )}
          {page === "import" && (
            <ImportPanel
              onSave={saveImported}
              onBack={() => navigate("library")}
            />
          )}
          {page === "edit-plan" && planEditor && (
            <FullPlanEditor
              plan={planEditor}
              onSave={(edited) => {
                if (updatePlan(edited)) {
                  setPlanEditor(null);
                  notify("Rutina actualizada correctamente.");
                  navigate("library");
                }
              }}
              onCancel={() => {
                setPlanEditor(null);
                navigate("library");
              }}
              onDelete={(id) => {
                if (data.plans.length === 1) {
                  notify("La última rutina no se puede eliminar.");
                  return;
                }
                const nextPlans = data.plans.filter(p => p.id !== id);
                const nextActiveId = data.activePlanId === id ? nextPlans[0].id : data.activePlanId;

                if (persist({ ...data, plans: nextPlans, activePlanId: nextActiveId })) {
                  setPlanEditor(null);
                  notify("Rutina eliminada.");
                  navigate("library");
                }
              }}
            />
          )}
          <footer className="page-footer">
            <span>
              <Activity size={15} /> pulso. <span>Tu ritmo. Tu progreso.</span>
            </span>
            <button
              className="text-button"
              onClick={() => setPlanInfoOpen(true)}
            >
              <Info size={14} /> Acerca de tu plan
            </button>
          </footer>
        </main>
      </div>

      <nav className="mobile-nav" aria-label="Navegación móvil">
        {navItems.map((item) => (
          <button
            key={item.id}
            className={page === item.id ? "active" : ""}
            onClick={() => navigate(item.id)}
          >
            <item.icon size={21} />
            <span>{item.title}</span>
          </button>
        ))}
        <button
          className={page === "import" ? "active" : ""}
          onClick={() => navigate("import")}
        >
          <Plus size={22} />
          <span>Importar</span>
        </button>
      </nav>
      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={19} />
          <span>{toast}</span>
          <button onClick={() => setToast("")} aria-label="Cerrar notificación">
            <X size={16} />
          </button>
        </div>
      )}

      {calendarOpen && (
        <Modal
          title="Tu plan completo"
          onClose={() => setCalendarOpen(false)}
          wide
        >
          <div className="calendar-modal-intro">
            <div>
              <p>{plan.name}</p>
              <span>
                {completedDays.length} de {plan.days.length} días completados ·{" "}
                {percentage}%
              </span>
            </div>
            <select
              aria-label="Filtrar días del calendario"
              value={calendarFilter}
              onChange={(event) => setCalendarFilter(event.target.value)}
            >
              <option value="all">Todos los días</option>
              <option value="completed">Completados</option>
              <option value="pending">Pendientes</option>
            </select>
          </div>
          <div className="calendar-legend">
            <span>
              <i className="legend-done" />
              Completado
            </span>
            <span>
              <i />
              Entrenamiento
            </span>
            <span>
              <i className="legend-rest" />
              Descanso
            </span>
          </div>
          <div className="calendar-weeks">
            {Array.from({ length: totalWeeks }, (_, index) => {
              const days = plan.days.filter((d) => d.week === index + 1);
              const filtered = days.filter(
                (d) =>
                  calendarFilter === "all" ||
                  (calendarFilter === "completed"
                    ? progress[d.id]?.completedAt
                    : !progress[d.id]?.completedAt),
              );
              if (!filtered.length) return null;
              return (
                <section key={index}>
                  <div className="calendar-week-label">
                    <h3>Semana {String(index + 1).padStart(2, "0")}</h3>
                    <span>{days[0]?.phase}</span>
                  </div>
                  <div className="calendar-day-grid">
                    {days.map((d) => {
                      const done = Boolean(progress[d.id]?.completedAt);
                      const show = filtered.some((f) => f.id === d.id);
                      return (
                        <button
                          disabled={!show}
                          onClick={() => selectDay(d)}
                          key={d.id}
                          className={`${done ? "done" : ""} ${d.isRest ? "rest" : ""} ${d.id === day.id ? "current" : ""}`}
                          aria-label={`Día ${d.day}, ${d.type}${done ? ", completado" : ""}`}
                        >
                          <span>
                            DÍA {d.day}
                            {done ? (
                              <Check size={13} />
                            ) : d.isRest ? (
                              <Coffee size={13} />
                            ) : null}
                          </span>
                          <strong>{d.type}</strong>
                          <small>
                            {done
                              ? "Completado"
                              : d.isRest
                                ? "Recuperación"
                                : `${formatDuration(d.estimatedMinutes)} est.`}
                          </small>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
            {calendarFilter === "completed" && completedDays.length === 0 && (
              <div className="history-empty">
                <Trophy size={30} />
                <p>Aún no hay días completados. Tu primer paso te espera.</p>
              </div>
            )}
            {calendarFilter === "pending" &&
              completedDays.length === plan.days.length && (
                <div className="history-empty">
                  <Trophy size={30} />
                  <p>¡Completaste todos los días del plan!</p>
                </div>
              )}
          </div>
        </Modal>
      )}
      {playerExercise && (
        <ExercisePlayer
          exercise={playerExercise}
          onClose={() => setPlayerExercise(null)}
          onSaveVideos={saveVideos}
        />
      )}
      {finishOpen && (
        <Modal
          title={
            selectedIsDone
              ? "Actualizar estado del día"
              : day.isRest
                ? "Registrar tu descanso"
                : "¡Buen trabajo!"
          }
          onClose={() => setFinishOpen(false)}
        >
          <div className="finish-modal-icon">
            {selectedIsDone ? (
              <CheckCircle2 size={36} />
            ) : day.isRest ? (
              <Coffee size={36} />
            ) : (
              <Trophy size={36} />
            )}
          </div>
          <p className="modal-copy">
            {selectedIsDone
              ? "Este día ya está completado. Puedes volver a dejarlo pendiente para repetir la sesión; sus ejercicios también se desmarcarán."
              : day.isRest
                ? "Marca este día como completado para registrar también la recuperación en tu plan."
                : `Se marcará el día ${day.day} y sus ${allExercises.length} ejercicios como completados.`}
          </p>
          {!selectedIsDone &&
            !day.isRest &&
            day.sections.some((s) => !s.exercises.length) && (
              <p className="muted-note centered">
                Las secciones sin ejercicios seguirán pendientes de configurar.
              </p>
            )}
          <button className="primary-button full-width" onClick={finishDay}>
            {selectedIsDone
              ? "Volver a dejar pendiente"
              : "Confirmar y guardar"}
            <Check size={18} />
          </button>
          <button
            className="text-button full-width modal-cancel"
            onClick={() => setFinishOpen(false)}
          >
            Volver al entrenamiento
          </button>
        </Modal>
      )}
      {exerciseEditor && (
        <Modal
          title={
            exerciseEditor.exercise
              ? "Editar ejercicio"
              : `Añadir a ${day.sections.find((s) => s.id === exerciseEditor.section)?.title}`
          }
          onClose={() => setExerciseEditor(null)}
        >
          <form className="exercise-form" onSubmit={saveExercise}>
            <label className="field">
              Nombre del ejercicio
              <input
                name="name"
                required
                maxLength={150}
                defaultValue={exerciseEditor.exercise?.name}
                placeholder="Nombre según tu plan"
              />
            </label>
            <div className="form-grid">
              <label className="field">
                Series
                <input
                  name="sets"
                  type="number"
                  min="1"
                  max="100"
                  defaultValue={exerciseEditor.exercise?.sets || ""}
                  placeholder="Sin especificar"
                />
              </label>
              <label className="field">
                Repeticiones
                <input
                  name="reps"
                  maxLength={40}
                  defaultValue={exerciseEditor.exercise?.reps || ""}
                  placeholder="Ej. 10–12"
                />
              </label>
              <label className="field">
                Descanso (segundos)
                <input
                  name="rest"
                  type="number"
                  min="0"
                  max="3600"
                  defaultValue={exerciseEditor.exercise?.restSeconds ?? ""}
                  placeholder="Sin especificar"
                />
              </label>
              <label className="field">
                Duración estimada (min)
                <input
                  name="minutes"
                  type="number"
                  required
                  min="1"
                  max="240"
                  defaultValue={exerciseEditor.exercise?.estimatedMinutes || 5}
                />
              </label>
            </div>
            <label className="field">
              Material <span>Separado por comas</span>
              <input
                name="material"
                maxLength={250}
                defaultValue={exerciseEditor.exercise?.material.join(", ")}
                placeholder="Ej. Mancuernas, banco"
              />
            </label>
            <label className="field">
              Notas
              <textarea
                name="notes"
                maxLength={1000}
                rows={3}
                defaultValue={exerciseEditor.exercise?.notes || ""}
                placeholder="Indicaciones de tu plan…"
              />
            </label>
            <p className="muted-note">
              El cambio se aplicará a este día. Los vídeos se añaden desde la
              ficha del ejercicio.
            </p>
            <button className="primary-button full-width" type="submit">
              <Check size={17} /> Guardar ejercicio
            </button>
          </form>
        </Modal>
      )}
      {planInfoOpen && (
        <Modal title="Acerca de tu plan" onClose={() => setPlanInfoOpen(false)}>
          <div className="about-plan">
            <span className="pill">{categoryLabel(plan.category)}</span>
            <h3>{plan.name}</h3>
            <p>Origen: {plan.sourceFile}</p>
            <p>{plan.metadata.estimationNote}</p>
            {plan.metadata.warnings.map((warning, i) => (
              <p key={i}>
                <Info size={15} />
                {warning}
              </p>
            ))}
            <hr />
            <p>
              Las rutinas, vídeos y días completados se guardan mediante la API.
              El backend actual comparte un único espacio y todavía no incluye
              cuentas ni autenticación.
            </p>
            <a
              className="secondary-button full-width"
              download
              href="/Plan_Grefg_84_Dias_Ejercicios_Exactos_Series_y_Repeticiones.xlsx"
            >
              <ArrowDown size={17} /> Descargar Excel original
            </a>
          </div>
        </Modal>
      )}

    </div>
  );
}

function ArrowUpRightIcon() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M7 17 17 7M7 7h10v10" />
    </svg>
  );
}
export default App;
