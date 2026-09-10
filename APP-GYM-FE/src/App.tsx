import { useEffect, useRef, useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  CalendarDays,
  BookOpenCheck,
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
  LogOut,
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
  CatalogExercise,
  Exercise,
  ExerciseSetPerformance,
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
import { fetchAdminCatalog, fetchAppData, fetchAuthStatus, logout, saveAppData } from "./lib/api";
import type { AuthStatus, SessionUser } from "./lib/api";
import { ImportPanel } from "./components/ImportPanel";
import { Modal } from "./components/Modal";
import { MuscleMap } from "./components/MuscleMap";
import { ExercisePlayer } from "./components/ExercisePlayer";
import { ExerciseThumb } from "./components/ExerciseThumb";
import { ReorderExercisesModal } from "./components/ReorderExercisesModal";
import { FullPlanEditor } from "./components/FullPlanEditor";
import { AuthScreen } from "./components/AuthScreen";
import { ExerciseCatalogAdmin } from "./components/ExerciseCatalogAdmin";

type Page = "plan" | "library" | "progress" | "import" | "edit-plan" | "exercises";
const sectionDescriptions = {
  warmup: "Prepara tu cuerpo para moverte.",
  main: "Aquí es donde construyes tu progreso.",
  cooldown: "Baja el ritmo. Recupera el equilibrio.",
};
const normalize = (value: string) => value.trim().toLocaleLowerCase("es");

function App() {
  const [session, setSession] = useState<AuthStatus | null>(null);
  const [storedData, setData] = useState<AppData | null>(null);
  const [catalog, setCatalog] = useState<CatalogExercise[]>([]);
  const [page, setPage] = useState<Page>("plan");
  const [toast, setToast] = useState("");
  const [storageError, setStorageError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [dayNumber, setDayNumber] = useState(1);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarFilter, setCalendarFilter] = useState("all");
  const [activeSection, setActiveSection] = useState<SectionId>("main");
  const [started, setStarted] = useState(false);
  const [playerExercise, setPlayerExercise] = useState<Exercise | null>(null);
  const [libraryFilter, setLibraryFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [finishOpen, setFinishOpen] = useState(false);
  const [planInfoOpen, setPlanInfoOpen] = useState(false);
  const [dayReorderOpen, setDayReorderOpen] = useState(false);
  const [planEditor, setPlanEditor] = useState<Plan | null>(null);
  const [deletingLibraryPlanId, setDeletingLibraryPlanId] = useState<string | null>(null);
  const sectionRef = useRef<HTMLDivElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveVersion = useRef(0);

  useEffect(() => {
    void fetchAuthStatus()
      .then((status) => {
        setSession(status);
        if (status.user) return loadWorkspace(status.user);
      })
      .catch((cause) => setStorageError(cause instanceof Error ? cause.message : "No se pudieron cargar los datos."));
  }, []);

  async function loadWorkspace(user: SessionUser) {
    // La primera lectura importa el plan legado y crea sus ejercicios; después se consulta el catálogo.
    const loaded = await fetchAppData();
    const exercises = await fetchAdminCatalog();
    setSession({ setupRequired: false, user });
    setData(loaded);
    setCatalog(exercises);
    setStorageError("");
    const activePlan = loaded.plans.find((plan) => plan.id === loaded.activePlanId) || loaded.plans[0];
    setDayNumber(activePlan.days.find((day) => !loaded.progress[activePlan.id]?.[day.id]?.completedAt)?.day || 1);
  }

  if (!session) return <main className="app-shell"><p className="storage-error">{storageError || "Comprobando acceso…"}</p></main>;
  if (!session.user) return <AuthScreen status={session} onAuthenticated={loadWorkspace} />;

  if (!storedData) {
    return <main className="app-shell"><p className="storage-error">{storageError || "Cargando tus rutinas…"}</p></main>;
  }
  const data = storedData;
  const currentUser = session.user;
  const userInitials = currentUser.fullName.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join("").toUpperCase();

  async function signOut() {
    setSigningOut(true);
    try {
      await logout();
      ++saveVersion.current;
      setData(null);
      setCatalog([]);
      setSession({ setupRequired: false, user: null });
      setPage("plan");
      setStorageError("");
      setToast("");
      setSearch("");
      setLibraryFilter("all");
      setStarted(false);
      setPlayerExercise(null);
      setPlanEditor(null);
      setCalendarOpen(false);
      setFinishOpen(false);
      setPlanInfoOpen(false);
      setDayReorderOpen(false);
      setDeletingLibraryPlanId(null);
      setActiveSection("main");
    } catch (cause) {
      setStorageError(cause instanceof Error ? cause.message : "No se pudo cerrar sesión.");
    } finally {
      setSigningOut(false);
    }
  }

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
  const fullPlanExercises = plan?.days
    ? plan.days.flatMap((d) => (d.sections || []).flatMap((s) => s.exercises || []))
    : [];
  const selectedIsDone = Boolean(currentProgress.completedAt);

  function notify(message: string) {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = setTimeout(() => setToast(""), 6000);
  }
  function persist(next: AppData) {
    if (signingOut) return false;
    const version = ++saveVersion.current;
    setData(next);
    setStorageError("");
    void saveAppData(next)
      .then((saved) => {
        if (saveVersion.current === version) setData(saved);
      })
      .catch((cause) =>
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
  function handleUpdateExercises(updatedExercises: Exercise[], sectionId?: string) {
    const targetSectionId =
      sectionId ||
      day.sections.find((s) =>
        s.exercises.some((e) => updatedExercises.some((u) => u.id === e.id)),
      )?.id ||
      section.id;

    const nextSections = day.sections.map((s) => {
      if (s.id === targetSectionId) {
        return {
          ...s,
          exercises: updatedExercises,
        };
      }
      return s;
    });

    const allSecExs = nextSections.flatMap((s) => s.exercises);
    const nextDay = {
      ...day,
      sections: nextSections,
      muscles: [...new Set(allSecExs.flatMap((e) => e.muscles || []))],
      material: [...new Set(allSecExs.flatMap((e) => e.material || []))],
    };

    const nextDays = plan.days.map((d) => (d.id === day.id ? nextDay : d));
    const nextPlan = { ...plan, days: nextDays };

    if (updatePlan(nextPlan)) {
      notify("Orden de ejercicios actualizado correctamente.");
    }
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
      ? { exercises: [], sets: currentProgress.sets }
      : {
          exercises: allExercises.map((e) => e.id),
          completedAt: new Date().toISOString(),
          sets: currentProgress.sets,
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
  function saveExercisePerformance(exercise: Exercise, sets: ExerciseSetPerformance[]) {
    persist({
      ...data,
      progress: {
        ...data.progress,
        [plan.id]: {
          ...progress,
          [day.id]: {
            ...currentProgress,
            sets: { ...(currentProgress.sets || {}), [exercise.id]: sets },
          },
        },
      },
    });
    return true;
  }
  const navItems = [
    { id: "plan" as const, title: "Mi plan", icon: CalendarDays },
    { id: "library" as const, title: "Mis rutinas", icon: Dumbbell },
    { id: "progress" as const, title: "Mi progreso", icon: BarChart3 },
    ...(currentUser.role === "admin" ? [{ id: "exercises" as const, title: "Ejercicios", icon: BookOpenCheck }] : []),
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
              aria-label={item.title}
              title={item.title}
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
          aria-label="Importar rutina"
          title="Importar rutina"
          onClick={() => navigate("import")}
        >
          <Upload size={20} />
          <span>Importar rutina</span>
          <Plus size={16} />
        </button>
        <div className="sidebar-footer">
          <span className="avatar">
            {userInitials}
          </span>
          <div>
            <strong>{currentUser.fullName}</strong>
            <span>
              <span className="status-dot" /> Sincronizado con la API
            </span>
          </div>
          <button className="icon-button" title="Cerrar sesión" aria-label="Cerrar sesión" disabled={signingOut} onClick={() => void signOut()}><LogOut size={16} /></button>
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
            <span className="small-avatar" title={currentUser.fullName} aria-label={currentUser.fullName}>{userInitials}</span>
            <button className="icon-button mobile-logout" title="Cerrar sesión" aria-label="Cerrar sesión" disabled={signingOut} onClick={() => void signOut()}><LogOut size={19} /></button>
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
                          const allDayExs = day.sections.flatMap((s) => s.exercises);
                          const nextPending = allDayExs.find((e) => !currentProgress.exercises.includes(e.id)) || allDayExs[0];
                          if (nextPending) {
                            setPlayerExercise(nextPending);
                          }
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
                          {section.exercises.length > 1 && (
                            <button
                              type="button"
                              className="reorder-trigger-btn"
                              title="Reordenar ejercicios o cambiar alternativas"
                              onClick={() => setDayReorderOpen(true)}
                            >
                              <ArrowLeftRight size={14} />
                              <span>Reordenar</span>
                            </button>
                          )}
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
                                    <ExerciseThumb
                                      exercise={exercise}
                                      number={index + 1}
                                      showPlayBadge
                                      fallbackIconSize={23}
                                    />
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
                                        : "Sin vídeo disponible"}
                                    </span>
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
                          </div>
                        )}
                      </div>
                      <div className="section-footer">
                        <Info size={14} />
                        <span>
                          Las series, repeticiones y vídeos forman parte de tu
                          rutina. Aquí solo registras tu entrenamiento.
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
              catalog={catalog}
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
          {page === "exercises" && currentUser.role === "admin" && (
            <ExerciseCatalogAdmin onBack={() => navigate("library")} />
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
          performance={currentProgress.sets?.[playerExercise.id]}
          onSavePerformance={(sets) => saveExercisePerformance(playerExercise, sets)}
          fixedRestSeconds={
            (day.sections.find((s) => s.exercises.some((e) => e.id === playerExercise.id))?.id || section.id) === "main"
              ? 90
              : 0
          }
          onClose={() => setPlayerExercise(null)}
          editable={false}
          allExercises={allExercises}
          catalog={catalog}
          allPlanExercises={fullPlanExercises}
          onUpdateExercises={(reordered) => handleUpdateExercises(reordered)}
          onSelectExercise={(nextEx) => setPlayerExercise(nextEx)}
          onCompleteDay={finishDay}
          blockTitle={
            day.sections.find((s) => s.exercises.some((e) => e.id === playerExercise.id))?.title || "Principal"
          }
        />
      )}
      {dayReorderOpen && (
        <ReorderExercisesModal
          isOpen={dayReorderOpen}
          onClose={() => setDayReorderOpen(false)}
          exercises={section.exercises}
          catalog={catalog}
          allPlanExercises={fullPlanExercises}
          allDayExercises={allExercises}
          onSave={(reordered) => handleUpdateExercises(reordered, section.id)}
          title={`Reordenar ${section.title.toLowerCase()}`}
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
