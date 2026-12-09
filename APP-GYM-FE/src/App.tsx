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
  Play,
  Plus,
  Target,
  Trophy,
  TrendingUp,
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
  WorkoutSection,
} from "./types";
import { categoryLabel, formatDuration } from "./lib/storage";
import { findPersonalRecord } from "./lib/personal-record";
import { latestExerciseSets, retainExerciseHistory } from './lib/exercise-history';
import { exerciseCatalogChanged, replaceExercisesAcrossPlan } from "./lib/plan-exercise-replacements";
import type { AppData } from "./lib/storage";
import { fetchAdminCatalog, fetchAppData, fetchAuthStatus, logout, saveAppData, scheduleRoutine } from "./services/api.service";
import type { AuthStatus, SessionUser } from "./services/api.service";
import { ImportPanel } from "./components/plans/ImportPanel";
import { Modal } from "./components/ui/Modal";
import { MuscleMap } from "./components/training/MuscleMap";
import { ExercisePlayer } from "./components/exercises/ExercisePlayer";
import { ExerciseThumb } from "./components/exercises/ExerciseThumb";
import { ReorderExercisesModal } from "./components/exercises/ReorderExercisesModal";
import { FullPlanEditor } from "./components/plans/FullPlanEditor";
import { AuthScreen } from "./components/auth/AuthScreen";
import { AdminManagementPage } from "./pages/AdminManagementPage";
import { ExerciseCatalogAdmin } from "./components/exercises/ExerciseCatalogAdmin";
import { ProgressPage } from "./pages/ProgressPage";
import { StrengthProgressPage } from "./pages/StrengthProgressPage";
import { RoutinesPage } from "./pages/RoutinesPage";
import { ProfilePage } from "./pages/ProfilePage";
import { NutritionShell } from "./pages/NutritionPage";
import { historyIndex, readRoute, routePath, type AppRoute, type Page } from "./routes/app-routes";
import { MobileNavigation } from './components/ui/MobileNavigation';
import { RenderBoundary } from './components/ui/RenderBoundary';
import { SaveStatus } from './components/training/SaveStatus';
import { SessionSummary } from './components/training/SessionSummary';
import { LatestSaveQueue, type SaveState } from './lib/workout-save';
import { clearDrafts, draftKey } from './lib/workout-draft';
import { normalizeSetWeight } from './lib/workout-session';
import { QuickSwapModal } from './components/exercises/QuickSwapModal';
import { applyQuickSwap } from './lib/quick-swap';
import { ApiError } from './services/api.service';
import { SessionRecovery } from './components/auth/SessionRecovery';

const sectionDescriptions = {
  warmup: "Prepara tu cuerpo para moverte.",
  main: "Aquí es donde construyes tu progreso.",
  cardio: "Tu bloque de cardio, separado de la fuerza. Sigue el orden que elegiste para esta sesión.",
  cooldown: "Baja el ritmo. Recupera el equilibrio.",
};
function App() {
  const [session, setSession] = useState<AuthStatus | null>(null);
  const [storedData, setData] = useState<AppData | null>(null);
  const [catalog, setCatalog] = useState<CatalogExercise[]>([]);
  const [route, setRoute] = useState<AppRoute>(readRoute);
  const [toast, setToast] = useState("");
  const [storageError, setStorageError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [dayNumber, setDayNumber] = useState(1);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarFilter, setCalendarFilter] = useState("all");
  const [activeSection, setActiveSection] = useState<SectionId>("main");
  const [libraryFilter, setLibraryFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [finishOpen, setFinishOpen] = useState(false);
  const [cancelWorkoutOpen, setCancelWorkoutOpen] = useState(false);
  const [planInfoOpen, setPlanInfoOpen] = useState(false);
  const [dayReorderOpen, setDayReorderOpen] = useState(false);
  const [quickSwapOpen, setQuickSwapOpen] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [sessionExpired, setSessionExpired] = useState(false);
  const draftDirty = useRef(false);
  const [planEditor, setPlanEditor] = useState<Plan | null>(null);
  const [deletingLibraryPlanId, setDeletingLibraryPlanId] = useState<string | null>(null);
  const sectionRef = useRef<HTMLDivElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveVersion = useRef(0);
  const saveQueueRef = useRef<LatestSaveQueue<AppData> | null>(null);
  const accountIdRef = useRef<string | null>(null);
  accountIdRef.current = session?.user?.id || null;
  if (!saveQueueRef.current) saveQueueRef.current = new LatestSaveQueue(async value => {
    const status = await fetchAuthStatus();
    if (!status.user || status.user.id !== accountIdRef.current) throw new ApiError('Restablece la sesión con la cuenta original para guardar estos cambios.', 401);
    return saveAppData(value);
  }, setSaveState, saved => {
    setData(saved);
    if (accountIdRef.current) try {
      for (const [planId, days] of Object.entries(saved.progress)) for (const [dayId, progress] of Object.entries(days)) {
        if (progress.completedAt) clearDrafts(window.sessionStorage, accountIdRef.current, planId, dayId);
      }
    } catch { /* Storage disabled. */ }
  }, cause => {
    setStorageError(cause instanceof Error ? cause.message : 'No se pudo guardar en el servidor.');
    if (cause instanceof ApiError && cause.status === 401) setSessionExpired(true);
  });
  const saveQueue = saveQueueRef.current;

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (saveQueue.dirty || draftDirty.current) { event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [saveQueue]);

  const page = route.page;

  useEffect(() => {
    window.history.replaceState(
      { ...(window.history.state || {}), pulsoIndex: historyIndex() },
      "",
      routePath(readRoute()),
    );
    const handlePopState = () => {
      const next = readRoute();
      setRoute(next);
      if (next.day) setDayNumber(next.day);
      window.scrollTo({ top: 0, behavior: "smooth" });
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    void fetchAuthStatus()
      .then((status) => {
        setSession(status);
      })
      .catch((cause) => setStorageError(cause instanceof Error ? cause.message : "No se pudieron cargar los datos."));
  }, []);

  useEffect(() => {
    if (!session?.user || page === "management" || page === "nutrition") return;
    let cancelled = false;
    setStorageError("");
    void Promise.all([
      storedData ? Promise.resolve() : loadWorkspace(() => !cancelled),
      catalog.length ? Promise.resolve() : fetchAdminCatalog().then((exercises) => { if (!cancelled) setCatalog(exercises); }),
    ]).catch((cause) => {
      if (!cancelled) setStorageError(cause instanceof Error ? cause.message : "No se pudieron cargar los datos.");
    });
    return () => { cancelled = true; };
  }, [session?.user, page === "management", page === "nutrition"]);

  async function loadWorkspace(isCurrent: () => boolean) {
    const loaded = await fetchAppData();
    if (!isCurrent()) return;
    setData(loaded);
    setStorageError("");
    const activePlan = loaded.plans.find((plan) => plan.id === loaded.activePlanId) || loaded.plans[0];
    const requestedDay = readRoute().day;
    setDayNumber(
      activePlan.days.find((day) => day.day === requestedDay)?.day ||
        activePlan.days.find((day) => !loaded.progress[activePlan.id]?.[day.id]?.completedAt)?.day ||
        1,
    );
  }

  if (!session) return <main className="app-shell"><p className="storage-error">{storageError || "Comprobando acceso…"}{storageError && <button className="secondary-button" onClick={() => window.location.reload()}>Reintentar</button>}</p></main>;
  if (!session.user) return <AuthScreen status={session} onAuthenticated={(user: SessionUser) => setSession({ setupRequired: false, user })} />;
  const sessionRecovery = sessionExpired && <SessionRecovery originalUserId={session.user.id} onRecovered={user => {
    setSessionExpired(false); setStorageError(''); setSession({ setupRequired: false, user }); saveQueue.retry();
  }} />;

  // Administration needs only authentication and its own user list, never a routine.
  if (page === "management") return <main className="management-shell">
    {sessionRecovery}
    <nav className="management-heading" aria-label="Administración">
      <button className="secondary-button" onClick={() => navigate("plan")}>Volver a mi plan</button>
      <button className="secondary-button" disabled={signingOut} onClick={() => void signOut()}>Cerrar sesión</button>
    </nav>
    <SaveStatus state={saveState} onRetry={() => { setStorageError(''); saveQueue.retry(); }} />
    <RenderBoundary key={page}>{session.user.role === "admin" ? <AdminManagementPage currentUserId={session.user.id} />
      : <section><h1>Acceso restringido</h1><p>Solo los administradores pueden gestionar usuarios.</p></section>}
    </RenderBoundary>
    <MobileNavigation page={page} admin={session.user.role === 'admin'} onNavigate={navigate} />
  </main>;

  if (page === "nutrition") return <NutritionShell user={session.user} onNavigate={navigate} onLogout={() => void signOut()} saveStatus={<>{sessionRecovery}<SaveStatus state={saveState} onRetry={() => { setStorageError(''); saveQueue.retry(); }} /></>} />;

  if (!storedData) {
    return <main className="app-shell"><section className="workspace-recovery">
      <nav aria-label="Navegación de recuperación">
        <button className="secondary-button" onClick={() => navigate("plan")}>Mi plan</button>
        <button className="secondary-button" onClick={() => navigate("library")}>Mis rutinas</button>
        <button className="secondary-button" onClick={() => navigate("strength")}>Progreso de pesos</button>
        <button className="secondary-button" onClick={() => navigate("nutrition")}>Nutrición</button>
      </nav>
      <p className="storage-error" role={storageError ? 'alert' : 'status'}>{storageError || "Cargando tus rutinas…"}</p>
      {storageError && <button className="primary-button" onClick={() => window.location.reload()}>Reintentar</button>}
    </section><MobileNavigation page={page} admin={session.user.role === 'admin'} onNavigate={navigate} /></main>;
  }
  const data = storedData;
  const currentUser = session.user;
  const userInitials = currentUser.fullName.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join("").toUpperCase();

  async function signOut() {
    if ((saveQueue.dirty || draftDirty.current) && !window.confirm('Hay cambios sin guardar o entradas pendientes. ¿Cerrar sesión y descartar lo que no se haya guardado?')) return;
    setSigningOut(true);
    try {
      await saveQueue.settled();
      await logout();
      if (session?.user) { try { clearDrafts(window.sessionStorage, session.user.id); } catch { /* Storage disabled. */ } }
      draftDirty.current = false;
      setSessionExpired(false);
      saveQueue.reset();
      ++saveVersion.current;
      setData(null);
      setCatalog([]);
      setSession({ setupRequired: false, user: null });
      navigate("plan", { replace: true });
      setStorageError("");
      setToast("");
      setSearch("");
      setLibraryFilter("all");
      setPlanEditor(null);
      setCalendarOpen(false);
      setFinishOpen(false);
      setCancelWorkoutOpen(false);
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
  const started = Boolean(currentProgress.startedAt) && !currentProgress.completedAt;
  const section =
    day.sections.find((s) => s.id === activeSection) || day.sections[1];
  const mainMuscles = [...new Set(
    (day.sections.find((candidate) => candidate.id === "main")?.exercises || [])
      .flatMap((exercise) => exercise.muscles || []),
  )];
  const allExercises = day.sections.flatMap((s) => s.exercises);
  const cardioSection = day.sections.find((candidate) => candidate.id === "cardio");
  const strengthExerciseCount = day.sections.find((candidate) => candidate.id === "main")?.exercises.length || 0;
  const playerExercise = route.exerciseId
    ? allExercises.find((exercise) => exercise.id === route.exerciseId) || null
    : null;
  const playerSection = playerExercise
    ? day.sections.find((candidate) => candidate.exercises.some((exercise) => exercise.id === playerExercise.id))
    : null;
  const playerPersonalRecord = playerExercise
    ? findPersonalRecord(data, playerExercise)
    : null;
  const fullPlanExercises = plan?.days
    ? plan.days.flatMap((d) => (d.sections || []).flatMap((s) => s.exercises || []))
    : [];
  const selectedIsDone = Boolean(currentProgress.completedAt);

  function notify(message: string) {
    void saveQueue.settled().then(ok => {
      if (!ok) return;
      if (toastTimer.current) clearTimeout(toastTimer.current);
      setToast(message);
      toastTimer.current = setTimeout(() => setToast(""), 6000);
    });
  }
  function persist(next: AppData) {
    if (signingOut) return false;
    next = retainExerciseHistory(data, next);
    ++saveVersion.current;
    setData(next);
    setStorageError("");
    saveQueue.submit(next);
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

    const currentSection = day.sections.find((candidate) => candidate.id === targetSectionId);
    const replacements = (currentSection?.exercises || []).flatMap((original) => {
      const updated = updatedExercises.find((candidate) => candidate.id === original.id);
      return updated && exerciseCatalogChanged(original, updated)
        ? [{ source: original, replacement: updated }]
        : [];
    });
    const globallyUpdatedPlan = replaceExercisesAcrossPlan(plan, replacements);
    const globallyUpdatedDay = globallyUpdatedPlan.days.find((candidate) => candidate.id === day.id) || day;

    const nextSections = globallyUpdatedDay.sections.map((s) => {
      if (s.id === targetSectionId) {
        return {
          ...s,
          generation: { ...s.generation, mode: "manual" as const },
          exercises: updatedExercises,
        };
      }
      return s;
    });

    const allSecExs = nextSections.flatMap((s) => s.exercises);
    const mainExercises = nextSections.find((candidate) => candidate.id === "main")?.exercises || [];
    const nextDay = {
      ...globallyUpdatedDay,
      sections: nextSections,
      muscles: [...new Set(mainExercises.flatMap((e) => e.muscles || []))],
      material: [...new Set(allSecExs.flatMap((e) => e.material || []))],
    };

    const nextDays = globallyUpdatedPlan.days.map((d) => (d.id === day.id ? nextDay : d));
    const nextPlan = { ...globallyUpdatedPlan, days: nextDays };

    if (updatePlan(nextPlan)) {
      notify(replacements.length
        ? "Alternativa aplicada en todo el plan."
        : "Orden de ejercicios actualizado correctamente.");
    }
  }
  function handleUpdateDaySections(updatedSections: WorkoutSection[]) {
    const replacements = day.sections.flatMap((currentSection) =>
      currentSection.exercises.flatMap((original) => {
        const updated = updatedSections
          .find((candidate) => candidate.id === currentSection.id)
          ?.exercises.find((candidate) => candidate.id === original.id);
        return updated && exerciseCatalogChanged(original, updated)
          ? [{ source: original, replacement: updated }]
          : [];
      }),
    );
    const globallyUpdatedPlan = replaceExercisesAcrossPlan(plan, replacements);
    const globallyUpdatedDay = globallyUpdatedPlan.days.find((candidate) => candidate.id === day.id) || day;
    const nextSections = globallyUpdatedDay.sections.map((currentSection) => {
      const updated = updatedSections.find((candidate) => candidate.id === currentSection.id);
      if (!updated) return currentSection;
      const globallyUpdatedSection = globallyUpdatedDay.sections.find(
        (candidate) => candidate.id === currentSection.id,
      );
      const exercises = updated.exercises.map((exercise) =>
        globallyUpdatedSection?.exercises.find((candidate) => candidate.id === exercise.id) || exercise,
      );
      const sectionChanged =
        exercises.length !== currentSection.exercises.length ||
        exercises.some((exercise, index) => {
          const original = currentSection.exercises[index];
          return !original ||
            exercise.id !== original.id ||
            exercise.catalogId !== original.catalogId ||
            exercise.name !== original.name;
        });
      const estimatedMinutes = exercises.reduce(
        (total, exercise) => total + (exercise.estimatedMinutes || 0),
        0,
      );
      return {
        ...currentSection,
        ...updated,
        exercises,
        estimatedMinutes,
        durationIsEstimated: exercises.length > 0,
        generation: sectionChanged
          ? { ...currentSection.generation, ...updated.generation, mode: "manual" as const }
          : currentSection.generation,
      };
    });
    const allSectionExercises = nextSections.flatMap((candidate) => candidate.exercises);
    const mainExercises = nextSections.find((candidate) => candidate.id === "main")?.exercises || [];
    const nextDay = {
      ...globallyUpdatedDay,
      sections: nextSections,
      estimatedMinutes: nextSections.reduce((total, candidate) => total + candidate.estimatedMinutes, 0),
      durationIsEstimated: allSectionExercises.length > 0,
      muscles: [...new Set(mainExercises.flatMap((exercise) => exercise.muscles || []))],
      material: [...new Set(allSectionExercises.flatMap((exercise) => exercise.material || []))],
    };
    const nextPlan = {
      ...globallyUpdatedPlan,
      days: globallyUpdatedPlan.days.map((candidate) => candidate.id === day.id ? nextDay : candidate),
    };

    if (updatePlan(nextPlan)) {
      notify(replacements.length
        ? "Alternativa aplicada en todo el plan."
        : "Orden de ejercicios actualizado correctamente.");
    }
  }
  function navigate(
    next: Page,
    options: { day?: number; exerciseId?: string; planId?: string; replace?: boolean; scroll?: boolean } = {},
  ) {
    const nextRoute: AppRoute = {
      page: next,
      ...(next === "plan" && { day: options.day ?? dayNumber, exerciseId: options.exerciseId }),
      ...(next === "edit-plan" && { planId: options.planId }),
    };
    const state = { ...(window.history.state || {}), pulsoIndex: options.replace ? historyIndex() : historyIndex() + 1 };
    window.history[options.replace ? "replaceState" : "pushState"](state, "", routePath(nextRoute));
    setRoute(nextRoute);
    if (options.scroll !== false) window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function selectDay(next: WorkoutDay) {
    setDayNumber(next.day);
    setActiveSection("main");
    setCalendarOpen(false);
    navigate("plan", { day: next.day });
  }
  function selectPlan(next: Plan) {
    if (persist({ ...data, activePlanId: next.id })) {
      setDayNumber(
        next.days.find((d) => !data.progress[next.id]?.[d.id]?.completedAt)
          ?.day || 1,
      );
      navigate("plan", { day: next.days.find((d) => !data.progress[next.id]?.[d.id]?.completedAt)?.day || 1 });
    }
  }
  function saveImported(next: Plan) {
    if (
      !persist({ ...data, plans: [...data.plans, next], activePlanId: next.id })
    )
      return false;
    setDayNumber(1);
    navigate("plan", { day: 1 });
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
          ...currentProgress,
          exercises: currentProgress.exercises,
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
      if (!selectedIsDone) void saveQueue.settled().then(ok => {
        if (ok) { try { clearDrafts(window.sessionStorage, currentUser.id, plan.id, day.id); } catch { /* Storage disabled. */ } }
      });
      notify(
        selectedIsDone
          ? "El día vuelve a estar pendiente."
          : day.isRest
            ? "Día de descanso registrado."
            : "¡Un paso más! Entrenamiento completado.",
      );
    }
  }
  function startWorkout() {
    if (!currentProgress.startedAt && !selectedIsDone) {
      persist({
        ...data,
        progress: {
          ...data.progress,
          [plan.id]: {
            ...progress,
            [day.id]: { ...currentProgress, startedAt: new Date().toISOString() },
          },
        },
      });
    }
    const allDayExs = day.sections.flatMap((section) => section.exercises);
    const nextPending =
      allDayExs.find((exercise) => !currentProgress.exercises.includes(exercise.id)) ||
      allDayExs[0];
    if (nextPending) {
      navigate("plan", { day: day.day, exerciseId: nextPending.id, scroll: false });
    }
  }
  function cancelWorkout() {
    const nextPlanProgress = { ...progress };
    delete nextPlanProgress[day.id];
    if (persist({
      ...data,
      progress: { ...data.progress, [plan.id]: nextPlanProgress },
    })) {
      setCancelWorkoutOpen(false);
      navigate("plan", { day: day.day, replace: true, scroll: false });
      notify("Entrenamiento cancelado. Las series completadas permanecen en tu historial.");
      try { clearDrafts(window.sessionStorage, currentUser.id, plan.id, day.id); } catch { /* Storage disabled. */ }
      draftDirty.current = false;
    }
  }
  function saveExercisePerformance(exercise: Exercise, sets: ExerciseSetPerformance[]) {
    sets = sets.map(set => {
      const confirmed = currentProgress.sets?.[exercise.id]?.find(existing => existing.setNumber === set.setNumber && existing.completedAt);
      return confirmed && JSON.stringify(confirmed) === JSON.stringify(set) ? confirmed : normalizeSetWeight(set);
    });
    const exerciseCompleted =
      sets.length > 0 && sets.every((set) => Boolean(set.completedAt));
    const completedExercises = exerciseCompleted && !currentProgress.exercises.includes(exercise.id)
      ? [...currentProgress.exercises, exercise.id]
      : currentProgress.exercises;
    persist({
      ...data,
      progress: {
        ...data.progress,
        [plan.id]: {
          ...progress,
          [day.id]: {
            ...currentProgress,
            exercises: completedExercises,
            sets: { ...(currentProgress.sets || {}), [exercise.id]: sets },
          },
        },
      },
    });
    return true;
  }
  const navItems = [
    { id: "plan" as const, title: "Mi plan", shortTitle: "Plan", icon: CalendarDays },
    { id: "library" as const, title: "Mis rutinas", shortTitle: "Rutinas", icon: Dumbbell },
    { id: "progress" as const, title: "Mi progreso", shortTitle: "Progreso", icon: BarChart3 },
    { id: "strength" as const, title: "Progreso de pesos", shortTitle: "Pesos", icon: TrendingUp },
    { id: "nutrition" as const, title: "Nutrición", shortTitle: "Nutrición", icon: Leaf },
    ...(currentUser.role === "admin" ? [{ id: "exercises" as const, title: "Ejercicios", shortTitle: "Ejercicios", icon: BookOpenCheck }] : []),
    ...(currentUser.role === "admin" ? [{ id: "management" as const, title: "Usuarios", shortTitle: "Usuarios", icon: ListChecks }] : []),
  ];
  return (
    <div className="app-shell">
      {sessionRecovery}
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
          <button
            type="button"
            className="sidebar-user-trigger"
            title="Ver y editar mi perfil"
            aria-label="Ver y editar mi perfil"
            onClick={() => navigate("profile")}
          >
            <span className="avatar avatar-clickable">
              {userInitials}
            </span>
            <div>
              <strong>{currentUser.fullName}</strong>
              
            </div>
          </button>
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
                : page === "profile"
                ? "Mi perfil físico"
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
            <button
              type="button"
              className={`small-avatar avatar-clickable ${page === "profile" ? "active" : ""}`}
              title="Mi perfil físico y entrenamiento"
              aria-label="Mi perfil físico y entrenamiento"
              onClick={() => navigate("profile")}
            >
              {userInitials}
            </button>
            <button className="icon-button mobile-logout" title="Cerrar sesión" aria-label="Cerrar sesión" disabled={signingOut} onClick={() => void signOut()}><LogOut size={19} /></button>
          </div>
        </header>
        <main id="main-content">
          <SaveStatus state={saveState} onRetry={() => { setStorageError(''); saveQueue.retry(); }} />
          <RenderBoundary key={page}>
          {storageError && (
            <div className="storage-error" role="alert">
              <Info size={19} />
              <p>{storageError}</p>
              <button className="secondary-button" onClick={() => {
                if (saveQueue.dirty) { setStorageError(''); saveQueue.retry(); }
                else { setStorageError(''); void fetchAdminCatalog().then(setCatalog).catch(cause => setStorageError(cause.message)); }
              }}>Reintentar</button>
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
              {currentProgress.completedAt && !day.isRest && <SessionSummary day={day} progress={currentProgress} />}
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
                    <section className={`routine-cover ${cardioSection ? 'has-cardio' : ''}`}>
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
                          {day.availableMinutes != null && <span>{formatDuration(day.availableMinutes)} disponibles</span>}
                          <span>
                            <ListChecks size={15} />
                            {cardioSection ? strengthExerciseCount
                              ? `${strengthExerciseCount} ejercicios${cardioSection.exercises.length ? ' + cardio' : ''}`
                              : 'Cardio suave' : `${allExercises.length} ejercicios`}
                          </span>
                        </div>
                      </div>
                      <div className="routine-cover-actions">
                        <button className="start-button" onClick={startWorkout}>
                          <Play size={18} fill="currentColor" />
                          {started
                            ? "Continuar"
                            : selectedIsDone
                              ? "Ver rutina"
                              : "Empezar rutina"}
                        </button>
                        {started && (
                          <button
                            type="button"
                            className="cancel-workout-button"
                            onClick={() => setCancelWorkoutOpen(true)}
                          >
                            Cancelar entrenamiento
                          </button>
                        )}
                      </div>
                    </section>
                    <div className="section-card panel" ref={sectionRef}>
                      <div
                        className={`section-tabs ${day.sections.some((item) => item.id === 'cardio') ? 'has-cardio' : ''}`}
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
                                    (i + (event.key === "ArrowRight" ? 1 : -1) + day.sections.length) %
                                      day.sections.length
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
                                    onClick={() => navigate("plan", { day: day.day, exerciseId: exercise.id, scroll: false })}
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
                                    onClick={() => navigate("plan", { day: day.day, exerciseId: exercise.id, scroll: false })}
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
                              No hay movimientos asignados a {section.title.toLocaleLowerCase("es")}.
                              Añádelos desde el editor del plan o usa «Asignar según músculos».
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
                      <MuscleMap muscles={mainMuscles} />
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
                        {day.availableMinutes != null ? <>
                          * {formatDuration(day.estimatedMinutes)} estimados de {formatDuration(day.availableMinutes)} disponibles.
                          Incluye calentamiento, descansos, ajustes, cardio y vuelta a la calma. Puedes terminar antes; no necesitas ocupar todo tu tiempo.
                        </> : <>* {formatDuration(day.estimatedMinutes)} es la suma de
                        las secciones con ejercicios. Base: 5 min por ejercicio
                        sin duración definida. Calentamiento y vuelta a la calma
                        pendientes no están incluidos.</>}
                      </p>
                    </div>
                  </aside>
                </div>
              )}
            </div>
          )}

          {page === "library" && (
            <RoutinesPage
              data={data}
              activePlan={plan}
              filter={libraryFilter}
              search={search}
              deletingPlanId={deletingLibraryPlanId}
              onFilterChange={setLibraryFilter}
              onSearchChange={setSearch}
              onImport={() => navigate("import")}
              onGenerated={saveImported}
              onProfile={() => navigate('profile')}
              onSelectPlan={selectPlan}
              onEditPlan={(nextPlan) => {
                setPlanEditor(nextPlan);
                navigate("edit-plan", { planId: nextPlan.id });
              }}
              onDeleteRequest={setDeletingLibraryPlanId}
              onSchedule={async (planId, action) => {
                try {
                  if (!await saveQueue.settled()) throw new Error('Reintenta el guardado pendiente antes de organizar los días.');
                  const version = saveVersion.current;
                  const saved = await scheduleRoutine(planId, action);
                  if (version === saveVersion.current) setData(saved);
                  setStorageError('');
                  notify(action.kind === 'move' ? 'Entrenamiento movido al día correcto. Se conservaron los registros y récords.' : 'Día extra añadido a tu rutina.');
                } catch (cause) {
                  setStorageError(cause instanceof Error ? cause.message : 'No se pudieron guardar los días. Reintenta la carga.');
                  throw cause;
                }
              }}
              onDelete={(nextPlan) => {
                if (data.plans.length === 1) {
                  notify("La última rutina no se puede eliminar.");
                  setDeletingLibraryPlanId(null);
                  return;
                }
                const nextPlans = data.plans.filter((planItem) => planItem.id !== nextPlan.id);
                const activePlanId = data.activePlanId === nextPlan.id ? nextPlans[0].id : data.activePlanId;
                if (persist({ ...data, plans: nextPlans, activePlanId })) {
                  notify("Rutina eliminada.");
                  setDeletingLibraryPlanId(null);
                }
              }}
            />
          )}

          {page === "progress" && (
            <ProgressPage
              plan={plan}
              progress={progress}
              completedDays={completedDays}
              completedTraining={completedTraining}
              trainingDays={trainingDays}
              percentage={percentage}
              onOpenCalendar={() => setCalendarOpen(true)}
              onSelectDay={selectDay}
              onGoToPlan={() => navigate("plan")}
            />
          )}
          {page === "strength" && <StrengthProgressPage data={data} initialDayId={day.id} onGoToPlan={() => navigate("plan")} />}
          {page === "import" && (
            <ImportPanel
              onSave={saveImported}
              onBack={() => navigate("library")}
              onProfile={() => navigate("profile")}
              catalog={catalog}
            />
          )}
          {page === "edit-plan" && (planEditor || data.plans.find((p) => p.id === route.planId)) && (
            <FullPlanEditor
              plan={planEditor || data.plans.find((p) => p.id === route.planId)!}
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
            <ExerciseCatalogAdmin
              onBack={() => navigate("library")}
              onSyncComplete={async () => {
                const [loaded, exercises] = await Promise.all([fetchAppData(), fetchAdminCatalog()]);
                setData(loaded);
                setCatalog(exercises);
              }}
            />
          )}
          {page === "profile" && (
            <ProfilePage currentUser={currentUser} onNotify={notify} />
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
          </RenderBoundary>
        </main>
      </div>

      <MobileNavigation page={page} admin={currentUser.role === 'admin'} onNavigate={navigate} />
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
        <RenderBoundary key={playerExercise.id}><ExercisePlayer
          exercise={playerExercise}
          draftStorageKey={draftKey(currentUser.id, plan.id, day.id, `${playerExercise.id}:${playerExercise.catalogId || playerExercise.name}`)}
          onDraftDirty={dirty => { draftDirty.current = dirty; }}
          saveState={saveState}
          onRetrySave={() => { setStorageError(''); saveQueue.retry(); }}
          onQuickSwap={exercise => {
            if (exercise) navigate('plan', { day: day.day, exerciseId: exercise.id, scroll: false });
            setQuickSwapOpen(true);
          }}
          performance={currentProgress.sets?.[playerExercise.id]}
          priorPerformance={latestExerciseSets(data, playerExercise)}
          personalRecord={playerPersonalRecord}
          timersActive={started}
          onSavePerformance={(sets) => saveExercisePerformance(playerExercise, sets)}
          fixedRestSeconds={
            (playerSection?.id || section.id) === "main"
              ? playerExercise.restSeconds ?? 90
              : 0
          }
          onClose={() => {
            navigate("plan", { day: day.day, replace: true, scroll: false });
          }}
          editable={false}
          allExercises={allExercises}
          reorderExercises={playerSection?.exercises}
          reorderSections={day.sections}
          catalog={catalog}
          allPlanExercises={fullPlanExercises}
          onUpdateExercises={(reordered) => handleUpdateExercises(reordered, playerSection?.id)}
          onUpdateSections={handleUpdateDaySections}
          onSelectExercise={(nextEx) =>
            navigate("plan", { day: day.day, exerciseId: nextEx.id, scroll: false })
          }
          onCompleteDay={() => {
            navigate("plan", { day: day.day, replace: true, scroll: false });
            setFinishOpen(true);
          }}
          blockTitle={playerSection?.title || "Principal"}
        /></RenderBoundary>
      )}
      {quickSwapOpen && playerExercise && <QuickSwapModal exercise={playerExercise} plan={plan} dayId={day.id}
        sectionId={playerSection?.id || 'main'} progress={progress} catalog={catalog} onClose={() => setQuickSwapOpen(false)}
        onApply={(candidate, scope) => {
          if (draftDirty.current && !window.confirm('El cambio descartará las entradas todavía sin guardar de este ejercicio. ¿Cambiar ejercicio?')) return;
          try { window.sessionStorage.removeItem(draftKey(currentUser.id, plan.id, day.id, `${playerExercise.id}:${playerExercise.catalogId || playerExercise.name}`)); } catch { /* Storage disabled. */ }
          draftDirty.current = false;
          updatePlan(applyQuickSwap(plan, playerExercise, candidate, day.id, scope, progress));
          setQuickSwapOpen(false);
          notify(scope === 'day' ? 'Alternativa guardada para este día.' : 'Alternativa guardada en las apariciones pendientes del plan.');
        }} />}
      {dayReorderOpen && (
        <ReorderExercisesModal
          isOpen={dayReorderOpen}
          onClose={() => setDayReorderOpen(false)}
          exercises={allExercises}
          sections={day.sections}
          catalog={catalog}
          allPlanExercises={fullPlanExercises}
          allDayExercises={allExercises}
          onSaveSections={handleUpdateDaySections}
          onRequestSwap={exercise => {
            navigate('plan', { day: day.day, exerciseId: exercise.id, scroll: false });
            setQuickSwapOpen(true);
          }}
          title="Reordenar ejercicios"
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
                : `Finalizarás el día ${day.day}. ${allExercises.filter(e => !currentProgress.exercises.includes(e.id)).length} ejercicios quedan sin completar; sus resultados no se inventarán.`}
          </p>
          {!day.isRest && <SessionSummary day={day} progress={currentProgress} />}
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
              : !day.isRest && allExercises.some(e => !currentProgress.exercises.includes(e.id)) ? 'Finalizar con ejercicios pendientes' : "Confirmar y guardar"}
            <Check size={18} />
          </button>
          <button
            className="text-button full-width modal-cancel"
            onClick={() => {
              setFinishOpen(false);
            }}
          >
            Salir
          </button>
        </Modal>
      )}
      {cancelWorkoutOpen && (
        <Modal title="¿Cancelar entrenamiento?" onClose={() => setCancelWorkoutOpen(false)}>
          <div className="centered cancel-workout-modal">
            <p>
              Se descartará el progreso de este día. Las series ya guardadas permanecerán en tu historial.
            </p>
          </div>
          <button className="danger-button full-width" onClick={cancelWorkout}>
            Cancelar y descartar día
          </button>
          <button
            className="text-button full-width modal-cancel"
            onClick={() => setCancelWorkoutOpen(false)}
          >
            Seguir entrenando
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
            {plan.metadata.generation && <>
              <p>{plan.metadata.generation.progression}</p>
              <details><summary>Base científica · {plan.metadata.generation.evidenceReviewedAt}</summary>
                <ul>{plan.metadata.generation.sources.map((source) => <li key={source.id}><a href={source.url} target="_blank" rel="noreferrer">{source.title}</a></li>)}</ul>
              </details>
            </>}
            {plan.metadata.warnings.map((warning, i) => (
              <p key={i}>
                <Info size={15} />
                {warning}
              </p>
            ))}
            <hr />
            <p>
              Tu historial de series y récords se guarda por cuenta y ejercicio,
              y permanece disponible al cambiar o eliminar rutinas.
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
