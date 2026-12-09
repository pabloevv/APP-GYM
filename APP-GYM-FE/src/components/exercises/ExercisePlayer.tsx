import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  Check,
  Clock3,
  Coffee,
  Dumbbell,
  Maximize2,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat2,
  RotateCcw,
  Trash2,
  Video,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { CatalogExercise, Exercise, ExerciseSetPerformance, ExerciseVideo, WorkoutSection } from "../../types";
import { MuscleMap } from "../training/MuscleMap";
import { ReorderExercisesModal } from "./ReorderExercisesModal";
import { createId } from "../../lib/id";
import type { PersonalRecord } from "../../lib/personal-record";
import { elapsedSeconds, remainingSeconds } from "../../lib/workout-timer";
import { getVideoPresentation } from "../../lib/video-presentation";
import { driveThumbnailUrl, driveVideoUrl } from "../../services/api.service";
import "./exercise.css";
import { readDraft, writeDraft, mergeDraftSets, type WorkoutDraft } from '../../lib/workout-draft';
import { SaveStatus } from '../training/SaveStatus';
import type { SaveState } from '../../lib/workout-save';
import { normalizeSetWeight, weightInUnit } from '../../lib/workout-session';

interface ExercisePlayerProps {
  exercise: Exercise;
  onClose: () => void;
  editable?: boolean;
  onSaveVideos?: (videos: ExerciseVideo[]) => boolean;
  performance?: ExerciseSetPerformance[];
  priorPerformance?: ExerciseSetPerformance[];
  personalRecord?: PersonalRecord | null;
  onSavePerformance?: (sets: ExerciseSetPerformance[]) => boolean;
  timersActive?: boolean;
  fixedRestSeconds?: number;
  allExercises?: Exercise[];
  reorderExercises?: Exercise[];
  reorderSections?: WorkoutSection[];
  onSelectExercise?: (exercise: Exercise) => void;
  onCompleteDay?: () => void;
  blockTitle?: string;
  catalog?: CatalogExercise[];
  allPlanExercises?: Exercise[];
  onUpdateExercises?: (exercises: Exercise[]) => void;
  onUpdateSections?: (sections: WorkoutSection[]) => void;
  previewMode?: boolean;
  footer?: ReactNode;
  draftStorageKey?: string;
  onDraftDirty?: (dirty: boolean) => void;
  saveState?: SaveState;
  onRetrySave?: () => void;
  onQuickSwap?: (exercise?: Exercise) => void;
}

type VideoSource = { type: "file" | "youtube"; src: string };
const emptyPerformance: ExerciseSetPerformance[] = [];

function driveFileId(input: string) {
  try {
    const parsed = new URL(input);
    if (!["drive.google.com", "www.drive.google.com"].includes(parsed.hostname)) return null;
    const pathMatch = parsed.pathname.match(/\/file\/d\/([\w-]+)/);
    return pathMatch?.[1] || parsed.searchParams.get("id");
  } catch {
    return null;
  }
}

function preferredOrientation(): ExerciseVideo["orientation"] {
  return typeof window !== "undefined" &&
    window.matchMedia("(max-width: 760px) and (orientation: portrait)").matches
    ? "portrait"
    : "landscape";
}

function initialVideoId(videos: ExerciseVideo[]) {
  return videos.find(({ orientation }) => orientation === preferredOrientation())?.id ?? videos[0]?.id ?? "";
}

function resolveVideoUrl(input: string): VideoSource | null {
  try {
    const url = new URL(input.trim());
    if (
      !["https:", "http:"].includes(url.protocol) ||
      url.username ||
      url.password
    )
      return null;
    const youtubeHosts = [
      "youtube.com",
      "www.youtube.com",
      "m.youtube.com",
      "youtu.be",
      "www.youtu.be",
      "youtube-nocookie.com",
      "www.youtube-nocookie.com",
    ];
    if (youtubeHosts.includes(url.hostname)) {
      const segments = url.pathname.split("/").filter(Boolean);
      const id = url.hostname.endsWith("youtu.be")
        ? segments[0]
        : ["embed", "shorts", "live"].includes(segments[0])
          ? segments[1]
          : url.pathname === "/watch"
            ? url.searchParams.get("v")
            : null;
      if (!id || !/^[\w-]{11}$/.test(id)) return null;
      return {
        type: "youtube",
        src: `https://www.youtube-nocookie.com/embed/${id}`,
      };
    }
    const driveId = driveFileId(url.href);
    if (driveId) {
      return {
        type: "file",
        src: driveVideoUrl(driveId),
      };
    }
    return /\.(mp4|webm)$/i.test(url.pathname)
      ? { type: "file", src: url.href }
      : null;
  } catch {
    return null;
  }
}

export function ExercisePlayer({
  exercise,
  onClose,
  editable = false,
  onSaveVideos,
  performance = emptyPerformance,
  priorPerformance = emptyPerformance,
  personalRecord = null,
  onSavePerformance,
  timersActive = false,
  fixedRestSeconds = 0,
  allExercises,
  reorderExercises,
  reorderSections,
  onSelectExercise,
  onCompleteDay,
  blockTitle = "Principal",
  catalog = [],
  allPlanExercises,
  onUpdateExercises,
  onUpdateSections,
  previewMode = false,
  footer,
  draftStorageKey,
  onDraftDirty,
  saveState = 'idle',
  onRetrySave,
  onQuickSwap,
}: ExercisePlayerProps) {
  const headingId = useId();
  const labelOptionsId = useId();
  const urlHelpId = useId();
  const urlErrorId = useId();
  const dialogRef = useRef<HTMLElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const editorRef = useRef<HTMLFormElement>(null);
  const closeCallback = useRef(onClose);
  const playback = useRef({ time: 0, playing: false });
  const videoControlsTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [videos, setVideos] = useState(exercise.videos);
  const [selectedId, setSelectedId] = useState(() => initialVideoId(exercise.videos));
  const [viewportOrientation, setViewportOrientation] =
    useState<ExerciseVideo["orientation"]>(preferredOrientation);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [label, setLabel] = useState("Frontal");
  const [url, setUrl] = useState("");
  const [orientation, setOrientation] =
    useState<ExerciseVideo["orientation"]>("portrait");
  const [formError, setFormError] = useState("");
  const [playbackError, setPlaybackError] = useState("");
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [videoMuted, setVideoMuted] = useState(false);
  const [videoCurrentTime, setVideoCurrentTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [videoControlsVisible, setVideoControlsVisible] = useState(true);
  const [persistenceError, setPersistenceError] = useState("");
  const [notice, setNotice] = useState("");
  const [entryError, setEntryError] = useState('');
  const [activeTab, setActiveTab] = useState<"registro" | "tecnica" | "historial">(previewMode ? "tecnica" : "registro");
  const [lastCompletedIndex, setLastCompletedIndex] = useState<number | null>(null);
  const [reorderOpen, setReorderOpen] = useState(false);

  const handleSaveReordered = (newExercises: Exercise[]) => {
    if (onUpdateExercises) {
      onUpdateExercises(newExercises);
    }
    const updatedCurrent = newExercises.find((item) => item.id === exercise.id);
    const currentChanged = updatedCurrent && (
      updatedCurrent.catalogId !== exercise.catalogId || updatedCurrent.name !== exercise.name
    );
    if (currentChanged && onSelectExercise) {
      onSelectExercise(updatedCurrent);
    } else if (!updatedCurrent) {
      const replacement =
        currentIndex >= 0 && currentIndex < newExercises.length
          ? newExercises[currentIndex]
          : newExercises[0];
      if (replacement && onSelectExercise) {
        onSelectExercise(replacement);
      }
    }
  };

  const handleSaveSections = (newSections: WorkoutSection[]) => {
    onUpdateSections?.(newSections);
    const newExercises = newSections.flatMap((section) => section.exercises);
    const updatedCurrent = newExercises.find((item) => item.id === exercise.id);
    const currentChanged = updatedCurrent && (
      updatedCurrent.catalogId !== exercise.catalogId || updatedCurrent.name !== exercise.name
    );
    if (currentChanged && onSelectExercise) {
      onSelectExercise(updatedCurrent);
    } else if (!updatedCurrent) {
      const replacement = newExercises[currentIndex] || newExercises[0];
      if (replacement && onSelectExercise) onSelectExercise(replacement);
    }
  };

  const currentIndex = allExercises
    ? allExercises.findIndex((item) => item.id === exercise.id)
    : -1;
  const totalCount = allExercises ? allExercises.length : 0;
  const prevExercise =
    currentIndex > 0 && allExercises ? allExercises[currentIndex - 1] : null;
  const nextExercise =
    currentIndex >= 0 && allExercises && currentIndex < totalCount - 1
      ? allExercises[currentIndex + 1]
      : null;
  const progressPercent =
    totalCount > 0 ? Math.round(((currentIndex + 1) / totalCount) * 100) : 0;

  const parseRoutineReps = (repsStr: string | null) => {
    if (!repsStr) return 12;
    const match = repsStr.match(/\d+/);
    return match ? parseInt(match[0], 10) || 12 : 12;
  };
  const defaultReps = parseRoutineReps(exercise.reps);

  const makePerformance = () =>
    Array.from({ length: Math.max(exercise.sets ?? 1, ...performance.map((set) => set.setNumber)) }, (_, index) => {
      const existing = performance.find((item) => item.setNumber === index + 1);
      const reference = priorPerformance.find((item) => item.setNumber === index + 1);
      return (
        existing || {
          setNumber: index + 1,
          actualReps: exercise.prescription?.durationSeconds ? null : reference?.actualReps ?? null,
          weight: reference?.weight ?? null,
          weightUnit: reference?.weightUnit || exercise.weightUnit || "kg",
          rir: reference?.rir ?? null,
          secondsPerRep: null,
        }
      );
    });

  const [setPerformance, setSetPerformance] = useState<ExerciseSetPerformance[]>(makePerformance);
  const [exerciseWeightUnit, setExerciseWeightUnit] = useState<'kg' | 'lb'>(() => makePerformance()[0]?.weightUnit || exercise.weightUnit || 'kg');
  const [restRemaining, setRestRemaining] = useState<number | null>(null);
  const [restPaused, setRestPaused] = useState(false);
  const [elapsedSetSeconds, setElapsedSetSeconds] = useState(0);
  const [setTimerPaused, setSetTimerPaused] = useState(false);
  const exerciseIdentity = `${exercise.id}:${exercise.catalogId || exercise.name}`;
  const lastExerciseIdentityRef = useRef(exerciseIdentity);
  const setTimerStartedAtRef = useRef<number | null>(null);
  const restEndsAtRef = useRef<number | null>(null);
  const [recovery, setRecovery] = useState<WorkoutDraft | null>(null);
  const [draftWarning, setDraftWarning] = useState('');
  const restoredTimerRef = useRef(false);
  const skipDraftWrite = useRef(true);

  useEffect(() => {
    skipDraftWrite.current = true;
    setRecovery(null);
    if (!draftStorageKey) return;
    try {
      const draft = readDraft(window.sessionStorage, draftStorageKey);
      if (draft) setRecovery(draft);
    } catch { setDraftWarning('La recuperación temporal no está disponible. Guarda tus resultados antes de salir.'); }
  }, [draftStorageKey]);

  useEffect(() => {
    if (skipDraftWrite.current) { skipDraftWrite.current = false; return; }
    if (!draftStorageKey || recovery) return;
    const normalized = (sets: ExerciseSetPerformance[]) => sets.map(s => {
      const n = normalizeSetWeight(s);
      return [n.setNumber, n.actualReps, n.weight, n.weightUnit, n.rir, n.completedAt || null];
    });
    const inputsChanged = JSON.stringify(normalized(setPerformance)) !== JSON.stringify(normalized(makePerformance()));
    const hasTimer = restRemaining !== null || elapsedSetSeconds > 0;
    onDraftDirty?.(inputsChanged);
    if (!inputsChanged && !hasTimer) {
      try { window.sessionStorage.removeItem(draftStorageKey); } catch { /* Storage disabled. */ }
      return;
    }
    try {
      const ok = writeDraft(window.sessionStorage, draftStorageKey, { version: 1, savedAt: Date.now(),
        sets: setPerformance.map(s => ({ setNumber: s.setNumber, actualReps: s.actualReps, weight: s.weight,
          weightUnit: s.weightUnit, rir: s.rir, secondsPerRep: s.secondsPerRep, durationSeconds: s.durationSeconds, completedAt: s.completedAt })),
        restEndsAt: restEndsAtRef.current, restRemaining, restPaused,
        setStartedAt: setTimerStartedAtRef.current, elapsed: elapsedSetSeconds, setPaused: setTimerPaused, weightUnit: exerciseWeightUnit });
      if (!ok) setDraftWarning('No pudimos guardar el borrador temporal. Mantén esta pestaña abierta y guarda tus resultados.');
    } catch { setDraftWarning('La recuperación temporal no está disponible. Guarda tus resultados antes de salir.'); }
  }, [draftStorageKey, setPerformance, restRemaining, restPaused, elapsedSetSeconds, setTimerPaused, recovery, performance, exerciseWeightUnit]);

  function recoverDraft(restore: boolean) {
    if (!recovery) return;
    if (restore) {
      const merged = mergeDraftSets(recovery, performance);
      setSetPerformance(merged);
      setExerciseWeightUnit(recovery.weightUnit || recovery.sets[0]?.weightUnit || 'kg');
      const last = merged.reduce<number | null>((latest, set, index) => set.completedAt ? index : latest, null);
      setLastCompletedIndex(last);
      restEndsAtRef.current = recovery.restEndsAt;
      setRestRemaining(recovery.restEndsAt && !recovery.restPaused ? remainingSeconds(recovery.restEndsAt) : recovery.restRemaining);
      setRestPaused(recovery.restPaused);
      setTimerStartedAtRef.current = recovery.setStartedAt;
      setElapsedSetSeconds(recovery.setStartedAt && !recovery.setPaused ? elapsedSeconds(recovery.setStartedAt) : recovery.elapsed);
      setSetTimerPaused(recovery.setPaused);
      restoredTimerRef.current = true;
      setNotice('Entradas recuperadas. Las series guardadas prevalecen; confirma las series pendientes al terminarlas.');
    } else {
      try { if (draftStorageKey) window.sessionStorage.removeItem(draftStorageKey); } catch { /* Storage disabled. */ }
      skipDraftWrite.current = true;
      onDraftDirty?.(false);
    }
    setRecovery(null);
  }

  const activeSetIndex = setPerformance.findIndex((s) => !s.completedAt);
  const allSetsCompleted =
    setPerformance.length > 0 &&
    setPerformance.every((s) => Boolean(s.completedAt));

  const selected = videos.find((video) => video.id === selectedId) ?? videos[0];
  const source = selected ? resolveVideoUrl(selected.url) : null;
  const externalVideoUrl = (() => {
    if (!selected) return null;
    try {
      const url = new URL(selected.url);
      return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url.href : null;
    } catch { return null; }
  })();
  const videoPresentation = getVideoPresentation(
    videos,
    selected,
    viewportOrientation,
  );
  const currentFormatVideos = selected
    ? videos.filter(({ orientation }) => orientation === selected.orientation)
    : [];

  useEffect(() => {
    if (!previewMode || source?.type !== "file") return;
    const timeout = window.setTimeout(() => {
      if (videoRef.current && videoRef.current.readyState < 2) {
        setPlaybackError("El vídeo está tardando en cargar. Reintenta o ábrelo en otra pestaña.");
      }
    }, 15000);
    return () => window.clearTimeout(timeout);
  }, [previewMode, source?.type, source?.src]);

  useEffect(() => {
    closeCallback.current = onClose;
  }, [onClose]);

  useEffect(() => () => {
    if (videoControlsTimeoutRef.current) clearTimeout(videoControlsTimeoutRef.current);
  }, []);

  useEffect(() => {
    setVideos(exercise.videos);
    setSelectedId((id) =>
      exercise.videos.some((video) => video.id === id)
        ? id
        : initialVideoId(exercise.videos),
    );
  }, [exercise.id, exercise.videos]);

  // Reset local session state when occurrence or selected catalog exercise changes.
  useEffect(() => {
    if (lastExerciseIdentityRef.current !== exerciseIdentity) {
      lastExerciseIdentityRef.current = exerciseIdentity;
      setSetPerformance(makePerformance());
      setExerciseWeightUnit(makePerformance()[0]?.weightUnit || exercise.weightUnit || 'kg');
      setRestRemaining(null);
      setRestPaused(false);
      setLastCompletedIndex(null);
      setElapsedSetSeconds(0);
      setSetTimerPaused(false);
      setTimerStartedAtRef.current = timersActive ? Date.now() : null;
      restEndsAtRef.current = null;
    }
  }, [exerciseIdentity, timersActive]);

  function readElapsedSetSeconds() {
    const startedAt = setTimerStartedAtRef.current;
    return startedAt === null ? elapsedSetSeconds : elapsedSeconds(startedAt);
  }

  function refreshElapsedSetTimer() {
    const elapsed = readElapsedSetSeconds();
    setElapsedSetSeconds(elapsed);
    return elapsed;
  }

  function refreshRestTimer() {
    const endsAt = restEndsAtRef.current;
    const remaining = endsAt === null ? restRemaining : remainingSeconds(endsAt);
    setRestRemaining(remaining);
    return remaining;
  }

  // Derive displayed time from timestamps. Browser timers can pause in background.
  useEffect(() => {
    if (!timersActive || recovery || activeSetIndex === -1 || restRemaining !== null || setTimerPaused) {
      setTimerStartedAtRef.current = null;
      return;
    }
    if (setTimerStartedAtRef.current === null) {
      setTimerStartedAtRef.current = Date.now() - elapsedSetSeconds * 1_000;
    }
    const refresh = () => refreshElapsedSetTimer();
    refresh();
    const timer = window.setInterval(refresh, 1_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [timersActive, activeSetIndex, restRemaining, setTimerPaused, recovery]);

  // Rest deadline keeps counting even when browser stops intervals in background.
  useEffect(() => {
    if (!timersActive || recovery || restRemaining === null || restRemaining <= 0 || restPaused) return;
    if (restEndsAtRef.current === null) {
      restEndsAtRef.current = Date.now() + restRemaining * 1_000;
    }
    const refresh = () => refreshRestTimer();
    refresh();
    const timer = window.setInterval(refresh, 1_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [timersActive, restRemaining, restPaused, recovery]);

  // Automatic advance to next exercise after rest finishes when exercise is fully completed
  useEffect(() => {
    if (restRemaining === 0) {
      restEndsAtRef.current = null;
      setRestRemaining(null);
      if (restoredTimerRef.current || recovery) return;
      if (allSetsCompleted) {
        if (nextExercise && onSelectExercise) {
          onSelectExercise(nextExercise);
        } else if (!nextExercise && onCompleteDay) {
          onCompleteDay();
        }
      }
    }
  }, [restRemaining, allSetsCompleted, nextExercise, onSelectExercise, onCompleteDay]);

  function skipRest() {
    restEndsAtRef.current = null;
    setRestRemaining(null);
    if (allSetsCompleted) {
      if (nextExercise && onSelectExercise) {
        onSelectExercise(nextExercise);
      } else if (!nextExercise && onCompleteDay) {
        onCompleteDay();
      }
    }
  }

  useEffect(() => {
    if (typeof window === "undefined") return;
    const media = window.matchMedia("(max-width: 760px) and (orientation: portrait)");
    const selectAutomaticFormat = () => {
      const targetOrientation: ExerciseVideo["orientation"] = media.matches
        ? "portrait"
        : "landscape";
      setViewportOrientation(targetOrientation);
      setSelectedId((currentId) => {
        const current = videos.find(({ id }) => id === currentId);
        const sameAngle = videos.find(
          (video) =>
            video.orientation === targetOrientation && video.label === current?.label,
        );
        const frontal = videos.find(
          (video) => video.orientation === targetOrientation && /frontal/i.test(video.label),
        );
        return sameAngle?.id ?? frontal?.id ?? videos.find(
          ({ orientation: itemOrientation }) => itemOrientation === targetOrientation,
        )?.id ?? videos[0]?.id ?? "";
      });
    };
    selectAutomaticFormat();
    media.addEventListener("change", selectAutomaticFormat);
    return () => media.removeEventListener("change", selectAutomaticFormat);
  }, [editable, exercise.id, videos]);

  useEffect(() => {
    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();
    const handleKey = (event: KeyboardEvent) => {
      const dialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (dialogs[dialogs.length - 1] !== dialogRef.current) return;
      if (event.key === "Escape") {
        event.preventDefault();
        if (!nextExercise && allSetsCompleted && onCompleteDay) {
          onCompleteDay();
        } else {
          closeCallback.current();
        }
      }
      if (event.key !== "Tab") return;
      const elements = [
        ...(dialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), video[controls], iframe, [tabindex="0"]',
        ) ?? []),
      ].filter((element) => element.getClientRects().length > 0);
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (!first) {
        event.preventDefault();
        dialogRef.current?.focus();
        return;
      }
      const focused = document.activeElement;
      if (
        event.shiftKey &&
        (focused === first || !dialogRef.current?.contains(focused))
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (focused === last || !dialogRef.current?.contains(focused))
      ) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKey);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  useEffect(() => {
    if (editorOpen) {
      editorRef.current?.scrollIntoView?.({
        block: "nearest",
        behavior: "smooth",
      });
      editorRef.current?.querySelector("input")?.focus({ preventScroll: true });
    }
  }, [editorOpen, editingId]);

  function changeAngle(id: string) {
    if (id === selected?.id) return;
    const player = videoRef.current;
    playback.current = {
      time: player?.currentTime ?? 0,
      playing: player ? !player.paused : false,
    };
    setPlaybackError("");
    setSelectedId(id);
  }

  function openEditor(video?: ExerciseVideo) {
    setEditingId(video?.id ?? null);
    setLabel(
      video?.label ??
        (videos.some((item) => item.label === "Frontal")
          ? "Lateral"
          : "Frontal"),
    );
    setUrl(video?.url ?? "");
    setOrientation(video?.orientation ?? "portrait");
    setFormError("");
    setPersistenceError("");
    setNotice("");
    setEditorOpen(true);
  }

  function saveVideo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    const parsed = resolveVideoUrl(url);
    if (!parsed) {
      setFormError(
        "Usa un enlace público de Google Drive, un archivo .mp4/.webm o un vídeo de YouTube.",
      );
      return;
    }
    if (!label.trim()) {
      setFormError("Escribe un nombre para identificar esta vista.");
      return;
    }
    const video: ExerciseVideo = {
      id: editingId ?? createId(),
      label: label.trim(),
      url: parsed.src,
      orientation,
    };
    const updated = editingId
      ? videos.map((item) => (item.id === editingId ? video : item))
      : [...videos, video];
    if (
      !persistVideoChanges(
        updated,
        "No se pudo guardar el vídeo. Tus cambios siguen en el formulario; vuelve a intentarlo.",
      )
    )
      return;
    setVideos(updated);
    setSelectedId(video.id);
    playback.current = { time: 0, playing: false };
    setPlaybackError("");
    setEditorOpen(false);
    setNotice(
      editingId ? "Vista actualizada." : "Vídeo añadido a este ejercicio.",
    );
  }

  function removeVideo() {
    if (!selected) return;
    const updated = videos.filter((item) => item.id !== selected.id);
    if (
      !persistVideoChanges(
        updated,
        "No se pudo eliminar la vista. El vídeo guardado sigue disponible; vuelve a intentarlo.",
      )
    )
      return;
    setVideos(updated);
    setSelectedId(updated[0]?.id ?? "");
    setPlaybackError("");
    playback.current = { time: 0, playing: false };
    setEditorOpen(false);
    setNotice("Vista eliminada.");
  }

  function persistVideoChanges(updated: ExerciseVideo[], errorMessage: string) {
    setNotice("");
    if (!editable || !onSaveVideos) return false;
    try {
      if (onSaveVideos(updated)) {
        setPersistenceError("");
        return true;
      }
    } catch {
      // Preserve the saved views and any form edits if the storage callback fails.
    }
    setPersistenceError(errorMessage);
    return false;
  }

  function restorePlayback() {
    const player = videoRef.current;
    if (!player) return;
    if (Number.isFinite(player.duration) && playback.current.time > 0) {
      player.currentTime = Math.min(
        playback.current.time,
        Math.max(0, player.duration - 0.1),
      );
    }
    if (playback.current.playing)
      void player.play().catch(() => {
        /* Native controls remain available. */
      });
  }

  function showVideoControls() {
    setVideoControlsVisible(true);
    if (videoControlsTimeoutRef.current) clearTimeout(videoControlsTimeoutRef.current);
    if (!videoRef.current?.paused) {
      videoControlsTimeoutRef.current = setTimeout(() => setVideoControlsVisible(false), 2_500);
    }
  }

  function toggleVideoPlayback() {
    const player = videoRef.current;
    if (!player) return;
    showVideoControls();
    if (player.paused) {
      void player.play().catch(() => setPlaybackError("No se pudo iniciar el vídeo."));
    } else {
      player.pause();
    }
  }

  function seekVideo(time: number) {
    const player = videoRef.current;
    if (!player) return;
    player.currentTime = time;
    setVideoCurrentTime(time);
    showVideoControls();
  }

  function toggleVideoMute() {
    const player = videoRef.current;
    if (!player) return;
    player.muted = !player.muted;
    setVideoMuted(player.muted);
    showVideoControls();
  }

  function openVideoFullscreen() {
    const player = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    const screen = screenRef.current;
    if (videoPresentation.cropsLandscapeToPortrait && screen?.requestFullscreen) {
      void screen.requestFullscreen().catch(() => undefined);
      return;
    }
    if (player?.requestFullscreen) void player.requestFullscreen().catch(() => undefined);
    else player?.webkitEnterFullscreen?.();
  }

  function savePerformance() {
    if (!onSavePerformance) return;
    if (!validPerformance()) return;
    if (onSavePerformance(setPerformance)) {
      setNotice("Cambios enviados. Comprueba el estado del guardado. Marca ✓ al terminar cada serie.");
    }
  }

  const formatSeconds = (secs: number | null | undefined) => {
    if (secs == null) return "--";
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  function validPerformance() {
    const valid = !setPerformance.some(s => [s.weight, s.actualReps, s.rir].some(v => v != null && (!Number.isFinite(v) || v < 0))
      || (s.weight != null && s.weight > 99999) || (s.actualReps != null && (!Number.isInteger(s.actualReps) || s.actualReps > 10000)) || (s.rir != null && s.rir > 10));
    setEntryError(valid ? '' : 'Revisa los valores: peso de 0 a 99999, repeticiones enteras de 0 a 10000 y RIR de 0 a 10.');
    return valid;
  }

  function completeSet(index: number) {
    if (recovery || setPerformance[index]?.completedAt) return;
    if (!validPerformance()) return;
    restoredTimerRef.current = false;
    // Sets must be registered in order. This also protects the rule if this
    // handler is reached without using the disabled button in the UI.
    if (index > 0 && !setPerformance[index - 1]?.completedAt) return;

    const currentElapsed = readElapsedSetSeconds();
    const secondsTaken =
      activeSetIndex === index && currentElapsed > 0
        ? currentElapsed
        : setPerformance[index]?.secondsPerRep || 30;
    const actualRepsValue = exercise.prescription?.durationSeconds ? null : setPerformance[index]?.actualReps ?? defaultReps;

    let updated = setPerformance.map((set, itemIndex) =>
      itemIndex === index
        ? {
            ...set,
            actualReps: actualRepsValue,
            durationSeconds: secondsTaken,
            secondsPerRep: actualRepsValue ? Math.min(600, Math.round((secondsTaken / actualRepsValue) * 100) / 100) : null,
            completedAt: new Date().toISOString(),
          }
        : set,
    );
    const nextSet = updated[index + 1];
    if (nextSet && !nextSet.completedAt) {
      const completedSet = updated[index];
      updated = updated.map((set, itemIndex) =>
        itemIndex === index + 1
          ? {
              ...set,
              actualReps: set.actualReps ?? completedSet.actualReps,
              weight: set.weight ?? completedSet.weight,
              weightUnit:
                set.weight === null && completedSet.weight !== null
                  ? completedSet.weightUnit
                  : set.weightUnit,
              rir: set.rir ?? completedSet.rir,
            }
          : set,
      );
    }
    setSetPerformance(updated);
    setLastCompletedIndex(index);
    setElapsedSetSeconds(0);
    setTimerStartedAtRef.current = null;
    const allNowDone = updated.length > 0 && updated.every((s) => Boolean(s.completedAt));
    if (timersActive && (!allNowDone || nextExercise)) {
      const restSecs = Math.max(0, fixedRestSeconds);
      restEndsAtRef.current = Date.now() + restSecs * 1_000;
      setRestRemaining(restSecs);
      setRestPaused(false);
    }

    if (onSavePerformance) {
      onSavePerformance(updated);
    }
    if (allNowDone) {
      setNotice(
        nextExercise
          ? "¡Ejercicio completado! Descansa antes de pasar al siguiente."
          : "¡Último ejercicio completado! Puedes finalizar el entrenamiento.",
      );
    } else {
      setNotice(`Serie ${index + 1} completada.`);
    }
  }

  function toggleSetTimer() {
    if (!setTimerPaused) {
      refreshElapsedSetTimer();
      setTimerStartedAtRef.current = null;
    }
    setSetTimerPaused((paused) => !paused);
  }

  function toggleRestTimer() {
    if (!restPaused) {
      refreshRestTimer();
      restEndsAtRef.current = null;
    } else if (restRemaining !== null) {
      restEndsAtRef.current = Date.now() + restRemaining * 1_000;
    }
    setRestPaused((paused) => !paused);
  }

  return (
    <div
      className="ep-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          if (!nextExercise && allSetsCompleted && onCompleteDay) {
            onCompleteDay();
          } else {
            onClose();
          }
        }
      }}
    >
      <section
        ref={dialogRef}
        className="ep-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        tabIndex={-1}
      >
        <header className="ep-header">
          <div className="ep-header-left">
            {prevExercise && onSelectExercise && (
              <button
                type="button"
                className="ep-icon-button ep-prev-btn"
                aria-label={`Ejercicio anterior: ${prevExercise.name}`}
                onClick={() => {
                  if (typeof window !== "undefined" && window.history.length > 1) {
                    window.history.back();
                  } else {
                    onSelectExercise(prevExercise);
                  }
                }}
              >
                <ArrowLeft size={18} />
              </button>
            )}
            <div>
              <span className="ep-eyebrow">
                Bloque: <strong>{blockTitle}</strong> {currentIndex >= 0 ? `${currentIndex + 1}º ejer.` : ""}
              </span>
              <h2 id={headingId}>{exercise.name}</h2>
            </div>
          </div>
          <div className="ep-header-right">
            {onQuickSwap && <button type="button" className="ep-reorder-trigger-btn" onClick={() => onQuickSwap()} disabled={Boolean(recovery)}>
              <ArrowLeftRight size={15} /><span>Cambiar ejercicio</span>
            </button>}
            {allExercises && allExercises.length > 1 && (
              <button
                type="button"
                className="ep-reorder-trigger-btn"
                title="Reordenar ejercicios o cambiar por alternativas"
                onClick={() => setReorderOpen(true)}
              >
                <ArrowLeftRight size={15} />
                <span>Reordenar</span>
              </button>
            )}
            <button
              ref={closeButtonRef}
              type="button"
              className="ep-icon-button ep-close"
              aria-label="Cerrar ejercicio"
              onClick={() => {
                if (!nextExercise && allSetsCompleted && onCompleteDay) {
                  onCompleteDay();
                } else {
                  onClose();
                }
              }}
            >
              <X size={22} />
            </button>
          </div>
        </header>
        <SaveStatus state={saveState} onRetry={() => onRetrySave?.()} />
        {!editable && entryError && <p className="ep-error" role="alert">{entryError}</p>}
        {!editable && notice && saveState === 'saved' && <p className="ep-notice" role="status">{notice}</p>}
        {draftWarning && <p className="ep-notice" role="alert">{draftWarning}</p>}
        {recovery && <section className="draft-recovery" aria-label="Recuperar entrenamiento" role="region">
          <h3>Hay un borrador de esta sesión</h3>
          <p>Revisa las entradas recuperadas antes de guardarlas. Los resultados confirmados en el servidor se conservan.</p>
          <button className="primary-button" onClick={() => recoverDraft(true)}>Recuperar entradas</button>
          <button className="secondary-button" onClick={() => recoverDraft(false)}>Descartar borrador</button>
        </section>}

        {totalCount > 0 && (
          <div className="ep-between-progress">
            <span className="ep-progress-nums">
              {String(currentIndex + 1).padStart(2, "0")}|{String(totalCount).padStart(2, "0")}
            </span>
            <div className="ep-progress-track">
              <div
                className="ep-progress-fill"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <span className="ep-progress-pct">{progressPercent}%</span>
          </div>
        )}
        <div className="ep-layout">
          <div className="ep-main">
            <div
              ref={screenRef}
              className={`ep-screen${!selected ? " ep-screen--empty" : ` ep-screen--${videoPresentation.frameOrientation}`}${videoPresentation.cropsLandscapeToPortrait ? " ep-screen--adaptive-portrait" : ""}`}
            >
              {selected && source ? (
                source.type === "file" ? (
                  <div className="ep-video-shell">
                    <video
                      key={`${selected.id}-${source.src}`}
                      ref={videoRef}
                      src={source.src}
                      className={`ep-video ep-video--${selected.orientation}`}
                      playsInline
                      preload="metadata"
                      aria-label={`${exercise.name}, vista ${selected.label}`}
                      onClick={() => {
                        if (!videoControlsVisible) showVideoControls();
                        else toggleVideoPlayback();
                      }}
                      onLoadedMetadata={(event) => {
                        setVideoDuration(event.currentTarget.duration || 0);
                        setVideoCurrentTime(event.currentTarget.currentTime || 0);
                        restorePlayback();
                      }}
                      onLoadedData={() => setPlaybackError("")}
                      onPlay={() => {
                        setVideoPlaying(true);
                        showVideoControls();
                      }}
                      onPause={() => {
                        setVideoPlaying(false);
                        setVideoControlsVisible(true);
                      }}
                      onTimeUpdate={(event) => setVideoCurrentTime(event.currentTarget.currentTime)}
                      onError={() =>
                        setPlaybackError(
                          editable
                            ? "No se pudo cargar el vídeo. Comprueba que el enlace es público y apunta al archivo de vídeo. Puedes editarlo abajo."
                            : "No se pudo cargar el vídeo. Reintenta o ábrelo en otra pestaña.",
                        )
                      }
                    />
                    <div className={`ep-video-controls${videoControlsVisible ? "" : " is-hidden"}`}>
                      <button
                        type="button"
                        aria-label={videoPlaying ? "Pausar vídeo" : "Reproducir vídeo"}
                        onClick={toggleVideoPlayback}
                      >
                        {videoPlaying ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
                      </button>
                      <input
                        aria-label="Avance del vídeo"
                        type="range"
                        min="0"
                        max={videoDuration || 0}
                        step="0.1"
                        value={Math.min(videoCurrentTime, videoDuration || 0)}
                        onChange={(event) => seekVideo(Number(event.target.value))}
                      />
                      <span>{formatSeconds(videoCurrentTime)} / {formatSeconds(videoDuration)}</span>
                      <button type="button" aria-label={videoMuted ? "Activar sonido" : "Silenciar vídeo"} onClick={toggleVideoMute}>
                        {videoMuted ? <VolumeX size={17} /> : <Volume2 size={17} />}
                      </button>
                      <button type="button" aria-label="Ver vídeo en pantalla completa" onClick={openVideoFullscreen}>
                        <Maximize2 size={17} />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="ep-video-shell">
                    <iframe
                      key={`${selected.id}-${source.src}`}
                      className={`ep-video ep-video--${selected.orientation}`}
                      src={source.src}
                      title={`${exercise.name}, vista ${selected.label}`}
                      allow={`accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share${videoPresentation.cropsLandscapeToPortrait ? "" : "; fullscreen"}`}
                      referrerPolicy="strict-origin-when-cross-origin"
                      allowFullScreen={!videoPresentation.cropsLandscapeToPortrait}
                    />
                  </div>
                )
              ) : (
                <div className="ep-empty-state">
                  <span className="ep-empty-icon">
                    <Video size={32} strokeWidth={1.5} />
                  </span>
                  <span className="ep-eyebrow">CADA MOVIMIENTO CUENTA</span>
                  <h3>
                    {selected
                      ? editable
                        ? "Revisa el enlace del vídeo"
                        : "Vídeo no disponible"
                      : editable
                        ? "Añade el vídeo de este ejercicio"
                        : "Vídeo no disponible"}
                  </h3>
                  <p>
                    {selected
                      ? editable
                        ? "Esta dirección no corresponde a un vídeo compatible. Edita la vista para actualizarla."
                        : "La demostración asociada no se puede reproducir en este momento."
                      : editable
                        ? "Guarda una demostración y elige el ángulo que mejor te ayude a seguir la técnica."
                        : "Este ejercicio todavía no tiene una demostración asociada a la rutina."}
                  </p>
                  {editable && (
                    <button
                      className="ep-primary"
                      type="button"
                      onClick={() => openEditor(selected)}
                    >
                      <Plus size={17} />
                      {selected ? "Editar enlace" : "Añadir vídeo"}
                    </button>
                  )}
                </div>
              )}
              {selected && source && currentFormatVideos.length > 1 && (
                <div className="ep-view-picker" aria-label="Vistas del ejercicio">
                  {currentFormatVideos.map((video) => {
                    const fileId = driveFileId(video.url);
                    return (
                      <button
                        type="button"
                        key={video.id}
                        aria-pressed={selected.id === video.id}
                        aria-label={`Vista ${video.label}`}
                        onClick={() => changeAngle(video.id)}
                      >
                        <span
                          className="ep-view-thumbnail"
                          style={
                            fileId
                              ? { backgroundImage: `url(${driveThumbnailUrl(fileId)})` }
                              : undefined
                          }
                        >
                          {!fileId && <Video size={18} />}
                        </span>
                        <span>{video.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              {selected && source?.type === "file" && !playbackError && (
                <span className="ep-screen-hint">
                  <Maximize2 size={12} /> Pantalla completa en el reproductor
                </span>
              )}
              {selected && source?.type === "youtube" && videoPresentation.cropsLandscapeToPortrait && (
                <button
                  type="button"
                  className="ep-frame-fullscreen"
                  aria-label="Ver marco vertical en pantalla completa"
                  onClick={openVideoFullscreen}
                >
                  <Maximize2 size={17} />
                </button>
              )}
            </div>
            {playbackError && (
              <p className="ep-error" role="alert">
                <AlertCircle size={17} />
                {playbackError}
              </p>
            )}
            {(previewMode || playbackError) && externalVideoUrl && <div className="ep-video-recovery">
              {playbackError && source?.type === "file" && <button type="button" className="ep-secondary" onClick={() => {
                setPlaybackError("");
                setVideoPlaying(false);
                videoRef.current?.load();
              }}><RotateCcw size={16} /> Reintentar vídeo</button>}
              <a href={externalVideoUrl} target="_blank" rel="noreferrer"><ArrowUpRight size={16} /> Abrir vídeo</a>
            </div>}
            {editable && selected && (
              <div className="ep-angle-area">
                <span className="ep-eyebrow">GESTIONAR VÍDEO</span>
                <div className="ep-video-edit-actions">
                  <button
                    type="button"
                    onClick={() => openEditor()}
                    aria-label="Añadir otra vista"
                  >
                    <Plus size={15} /> Añadir vista
                  </button>
                  <button type="button" onClick={() => openEditor(selected)}>
                    <Pencil size={13} /> Editar {selected.label}
                  </button>
                  <button
                    type="button"
                    onClick={removeVideo}
                    aria-label={`Eliminar vista ${selected.label}`}
                  >
                    <Trash2 size={14} /> Eliminar
                  </button>
                </div>
                <p className="ep-current-view">
                  Formato automático: {videoPresentation.frameOrientation === "portrait" ? "vertical" : "horizontal"}
                  {videoPresentation.cropsLandscapeToPortrait ? " · video horizontal adaptado" : ""}
                </p>
                {source?.type === "youtube" && (
                  <a
                    className="ep-external-link"
                    href={source.src.replace(
                      "www.youtube-nocookie.com/embed/",
                      "www.youtube.com/watch?v=",
                    )}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Abrir en YouTube si no se reproduce
                    <ArrowUpRight size={13} />
                  </a>
                )}
              </div>
            )}
            {editable && editorOpen && (
              <form className="ep-editor" ref={editorRef} onSubmit={saveVideo}>
                <div className="ep-editor-heading">
                  <h3>{editingId ? "Editar vista" : "Nueva vista"}</h3>
                  <button
                    type="button"
                    className="ep-icon-button"
                    aria-label="Cerrar formulario de vídeo"
                    onClick={() => setEditorOpen(false)}
                  >
                    <X size={18} />
                  </button>
                </div>
                <div className="ep-form-row">
                  <label>
                    Nombre de la vista
                    <input
                      value={label}
                      onChange={(event) => setLabel(event.target.value)}
                      list={labelOptionsId}
                      placeholder="Frontal, Lateral, Posterior…"
                      maxLength={40}
                      required
                    />
                  </label>
                  <datalist id={labelOptionsId}>
                    <option value="Frontal" />
                    <option value="Lateral" />
                    <option value="Posterior" />
                  </datalist>
                  <label>
                    Formato del vídeo
                    <select
                      value={orientation}
                      onChange={(event) =>
                        setOrientation(
                          event.target.value as ExerciseVideo["orientation"],
                        )
                      }
                    >
                      <option value="portrait">Vertical · 9:16</option>
                      <option value="landscape">Horizontal · 16:9</option>
                    </select>
                  </label>
                </div>
                <label>
                  Enlace del vídeo
                  <input
                    type="url"
                    value={url}
                    onChange={(event) => {
                      setUrl(event.target.value);
                      setFormError("");
                    }}
                    placeholder="https://…/ejercicio.mp4"
                    required
                    aria-invalid={!!formError}
                    aria-describedby={`${urlHelpId}${formError ? ` ${urlErrorId}` : ""}`}
                  />
                </label>
                <p id={urlHelpId} className="ep-field-help">
                  Enlace público de Google Drive, MP4, WebM o YouTube. Se guardará para este
                  ejercicio en toda la rutina. El vídeo se muestra completo, sin
                  recortar el movimiento.
                </p>
                {formError && (
                  <p id={urlErrorId} className="ep-error" role="alert">
                    <AlertCircle size={16} />
                    {formError}
                  </p>
                )}
                <div className="ep-form-actions">
                  <button
                    type="button"
                    className="ep-secondary"
                    onClick={() => setEditorOpen(false)}
                  >
                    Cancelar
                  </button>
                  <button type="submit" className="ep-primary">
                    <Check size={16} />
                    Guardar vista
                  </button>
                </div>
              </form>
            )}
            {editable && persistenceError && (
              <p className="ep-error" role="alert">
                <AlertCircle size={16} />
                {persistenceError}
              </p>
            )}
            {editable && (
              <p className="ep-notice" role="status">
                {notice}
              </p>
            )}
          </div>
          <aside className="ep-details" aria-label="Detalles del ejercicio">
            <div className="ep-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "registro"}
                className={`ep-tab ${activeTab === "registro" ? "active" : ""}`}
                onClick={() => setActiveTab("registro")}
              >
                {previewMode ? "Plan" : "Registro"}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "tecnica"}
                className={`ep-tab ${activeTab === "tecnica" ? "active" : ""}`}
                onClick={() => setActiveTab("tecnica")}
              >
                Técnica
              </button>
              {!previewMode && <button
                type="button"
                role="tab"
                aria-selected={activeTab === "historial"}
                className={`ep-tab ${activeTab === "historial" ? "active" : ""}`}
                onClick={() => setActiveTab("historial")}
              >
                Historial
              </button>}
            </div>

            {activeTab === "registro" && (
              <>
                <dl className="ep-stats">
                  <div>
                    <dt>
                      <Repeat2 size={17} />
                      Series
                    </dt>
                    <dd>{exercise.sets ?? "Sin especificar"}</dd>
                  </div>
                  <div>
                    <dt>
                      <Dumbbell size={17} />
                      Repeticiones
                    </dt>
                    <dd>{exercise.reps || "Sin especificar"}</dd>
                  </div>
                  <div>
                    <dt>
                      <Clock3 size={17} />
                      Descanso
                    </dt>
                    <dd>{fixedRestSeconds} s</dd>
                  </div>
                </dl>

                {!editable && onSavePerformance && (
                  <div className="ep-performance" inert={Boolean(recovery)}>
                    <span className="ep-eyebrow">RESULTADO REAL POR SERIE</span>
                    {exercise.targetWeight != null && (
                      <p className="ep-field-help">
                        Carga objetivo: {exercise.targetWeight} {exercise.weightUnit || "kg"}
                      </p>
                    )}
                    {personalRecord && (
                      <p className="ep-personal-record" role="status">
                        <strong>Tu récord personal</strong>
                        <span>
                          {personalRecord.actualReps ?? "–"} reps · {personalRecord.weight ?? "–"} {personalRecord.weightUnit} · RIR {personalRecord.rir ?? "–"}
                        </span>
                      </p>
                    )}
                    <div className="ep-performance-head">
                      <span>Set</span>
                      <span>Reps</span>
                      <span>PESO</span>
                      <span>RIR</span>
                      <span />
                    </div>
                    {setPerformance.map((set, index) => {
                      const isUnlocked = index === 0 || Boolean(setPerformance[index - 1]?.completedAt);
                      const isActiveSet = timersActive && activeSetIndex === index && restRemaining === null;
                      const isRestingThisSet = restRemaining !== null && lastCompletedIndex === index;
                      const hasSessionReference = priorPerformance.some(
                        (record) => record.setNumber === set.setNumber,
                      );
                      const isSessionReference = Boolean(
                        !set.completedAt &&
                        (hasSessionReference || setPerformance[index - 1]?.completedAt),
                      );
                      const timeDisplay = isActiveSet
                        ? formatSeconds(elapsedSetSeconds)
                        : set.completedAt
                          ? formatSeconds(set.durationSeconds ?? set.secondsPerRep)
                          : "--";

                      return (
                        <div className={`ep-set-card${isActiveSet ? " is-active" : ""}${isSessionReference ? " is-reference" : ""}`} key={set.setNumber}>
                          {index === 0 && <div className="ep-first-set-unit">
                            <label>Unidad de peso
                              <select aria-label={`Unidad del peso de la serie ${set.setNumber}`} value={exerciseWeightUnit}
                                onChange={event => setExerciseWeightUnit(event.target.value as 'kg' | 'lb')}>
                                <option value="kg">kg</option><option value="lb">lb</option>
                              </select>
                            </label>
                          </div>}
                          <div className="ep-performance-row" onFocusCapture={event => {
                            const target = event.target;
                            if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) window.setTimeout(() => target.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 250);
                          }}>
                            <strong><span className="ep-phone-label">Serie </span>{set.setNumber}<span className="ep-phone-label">{isActiveSet ? ' · Actual' : set.completedAt ? ' · Registrada' : ' · Pendiente'}</span></strong>
                            <label className="ep-number-field"><span className="ep-phone-label">Repeticiones</span>
                            <input
                              aria-label={`Repeticiones reales de la serie ${set.setNumber}`}
                              type="number"
                              min="0"
                              max="10000"
                              inputMode="numeric"
                              placeholder={exercise.prescription?.durationSeconds ? 'Tiempo' : String(defaultReps)}
                              value={set.actualReps ?? ""}
                              disabled={!isUnlocked || Boolean(set.completedAt) || Boolean(exercise.prescription?.durationSeconds)}
                              onChange={(event) =>
                                setSetPerformance((current) =>
                                  current.map((item, itemIndex) =>
                                    itemIndex === index
                                      ? {
                                          ...item,
                                          actualReps:
                                            event.target.value === ""
                                              ? null
                                              : Number(event.target.value),
                                        }
                                      : item,
                                  ),
                                )
                              }
                            />
                            </label>
                            <label className="ep-number-field"><span className="ep-phone-label">Peso</span>
                            <span className="ep-weight-input">
                            <input
                              style={{ minWidth: 0, flex: 1 }}
                              aria-label={`Peso de la serie ${set.setNumber}`}
                              type="number"
                              min="0"
                              max="99999"
                              step="0.01"
                              inputMode="decimal"
                              placeholder="--"
                              value={weightInUnit(set.weight, set.weightUnit, exerciseWeightUnit)}
                              disabled={!isUnlocked || Boolean(set.completedAt)}
                              onChange={(event) =>
                                setSetPerformance((current) =>
                                  current.map((item, itemIndex) =>
                                    itemIndex === index
                                      ? {
                                          ...item,
                                          weightUnit: exerciseWeightUnit,
                                          weight:
                                            event.target.value === ""
                                              ? null
                                              : Number(event.target.value),
                                        }
                                      : item,
                                  ),
                                )
                              }
                            />
                            <span className="ep-weight-unit" aria-hidden="true">{exerciseWeightUnit}</span>
                            </span>
                            </label>
                            <label className="ep-number-field"><span className="ep-phone-label">RIR</span>
                            <input
                              aria-label={`RIR de la serie ${set.setNumber}`}
                              type="number"
                              min="0"
                              max="10"
                              inputMode="numeric"
                              placeholder="--"
                              value={set.rir ?? ""}
                              disabled={!isUnlocked || Boolean(set.completedAt)}
                              onChange={(event) =>
                                setSetPerformance((current) =>
                                  current.map((item, itemIndex) =>
                                    itemIndex === index
                                      ? {
                                          ...item,
                                          rir:
                                            event.target.value === ""
                                              ? null
                                              : Number(event.target.value),
                                        }
                                      : item,
                                  ),
                                )
                              }
                            />
                            </label>
                            <button
                              type="button"
                              className={`ep-set-check${set.completedAt ? " complete" : ""}`}
                              aria-label={`Completar serie ${set.setNumber}`}
                              disabled={!isUnlocked || Boolean(set.completedAt)}
                              onClick={() => completeSet(index)}
                            >
                              <Check size={16} />
                              <span className="ep-phone-label">{set.completedAt ? 'Serie registrada' : 'Completar serie'}</span>
                            </button>
                          </div>
                          {isSessionReference && (
                            <span className="ep-set-reference">
                              {hasSessionReference ? "Última sesión de esta serie" : "Valores de serie anterior"} · Serie pendiente
                            </span>
                          )}
                          {priorPerformance.find(prior => prior.setNumber === set.setNumber) && <p className="ep-previous-set">
                            Última sesión: {(() => { const prior = priorPerformance.find(p => p.setNumber === set.setNumber)!;
                              return `${prior.actualReps ?? '—'} reps · ${prior.weight ?? '—'} ${prior.weightUnit} · RIR ${prior.rir ?? '—'}`; })()}
                          </p>}
                          <div className="ep-set-meta-row">
                            <span className="ep-meta-item" title="Tiempo de entrenamiento">
                              <Dumbbell size={13} />
                              <span className={`ep-meta-time${isActiveSet ? " is-active-timer" : ""}`}>
                                {timeDisplay}
                              </span>
                              {isActiveSet && (
                                <button
                                  type="button"
                                  className={`ep-timer-mini-btn${!setTimerPaused ? " active" : ""}`}
                                  onClick={toggleSetTimer}
                                  title={setTimerPaused ? "Reanudar cronómetro" : "Pausar cronómetro"}
                                >
                                  {setTimerPaused ? <Play size={10} fill="currentColor" /> : <Pause size={10} />}
                                </button>
                              )}
                            </span>
                            <span className="ep-meta-item" title="Tiempo de descanso">
                              <Coffee size={13} />
                              <span className={`ep-meta-time${isRestingThisSet ? " is-resting" : ""}`}>
                                {isRestingThisSet ? formatSeconds(restRemaining) : "01:30"}
                              </span>
                            </span>
                          </div>
                        </div>
                      );
                    })}
                    <button
                      type="button"
                      className="ep-primary ep-save-performance"
                      onClick={savePerformance}
                    >
                      <Check size={16} /> Guardar cambios
                    </button>
                    {restRemaining !== null && (
                      <div
                        className={`ep-rest-timer${allSetsCompleted ? " ep-rest-timer--exercise-done" : ""}`}
                        role="timer"
                      >
                        <div className="ep-rest-timer-info">
                          <Coffee size={18} />
                          <div>
                            <span>
                              {allSetsCompleted
                                ? "Descanso entre ejercicios · Prepárate"
                                : "Descanso entre series"}
                            </span>
                            {allSetsCompleted && nextExercise && (
                              <small>Siguiente: {nextExercise.name}</small>
                            )}
                          </div>
                        </div>
                        <strong className="ep-rest-countdown">
                          {String(Math.floor(restRemaining / 60)).padStart(2, "0")}:
                          {String(restRemaining % 60).padStart(2, "0")}
                        </strong>
                        <div className="ep-rest-actions">
                          <button
                            type="button"
                            className="ep-timer-mini-btn"
                            onClick={toggleRestTimer}
                            title={restPaused ? "Reanudar descanso" : "Pausar descanso"}
                          >
                            {restPaused ? (
                              <Play size={11} fill="currentColor" />
                            ) : (
                              <Pause size={11} />
                            )}
                          </button>
                          <button
                            type="button"
                            className="ep-skip-rest-btn"
                            onClick={skipRest}
                          >
                            {allSetsCompleted && nextExercise ? "Empezar ya" : "Saltar"}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {nextExercise && onSelectExercise && (
                  <div className="ep-navigation-actions">
                    <button
                      type="button"
                      className="ep-skip-btn"
                      onClick={() => onSelectExercise(nextExercise)}
                    >
                      Saltar ejercicio
                    </button>
                    <div
                      className="ep-next-preview"
                      onClick={() => onSelectExercise(nextExercise)}
                      role="button"
                      tabIndex={0}
                    >
                      <div className="ep-next-info">
                        <span className="ep-next-eyebrow">Siguiente ejercicio</span>
                        <h4>{nextExercise.name}</h4>
                        <p>
                          {nextExercise.sets ?? 3} series · {nextExercise.reps || "12 reps"}
                        </p>
                      </div>
                      <ArrowRight size={18} />
                    </div>
                  </div>
                )}

                {allExercises && allExercises.length > 1 && (
                  <button
                    type="button"
                    className="ep-reorder-link-btn"
                    onClick={() => setReorderOpen(true)}
                  >
                    <ArrowLeftRight size={14} /> Reordenar lista de ejercicios / Ver alternativas
                  </button>
                )}

                {!nextExercise && onCompleteDay && (
                  <button
                    type="button"
                    className="ep-primary ep-finish-btn"
                    onClick={() => {
                      onCompleteDay();
                    }}
                  >
                    <Check size={18} /> Finalizar entrenamiento
                  </button>
                )}
              </>
            )}

            {activeTab === "tecnica" && (
              <div className="ep-tecnica-content">
                <div className="ep-muscles">
                  <span className="ep-eyebrow">MÚSCULOS IMPLICADOS</span>
                  <MuscleMap muscles={exercise.muscles} focus={exercise.muscleFocus} compact />
                </div>
                <div className="ep-material">
                  <span className="ep-eyebrow">MATERIAL NECESARIO</span>
                  <p>
                    {exercise.material.length
                      ? exercise.material.join(" · ")
                      : "Sin especificar"}
                  </p>
                  {exercise.materialIsInferred && (
                    <span className="ep-field-help">
                      Orientativo según el ejercicio
                    </span>
                  )}
                </div>
                {exercise.notes && (
                  <div className="ep-notes">
                    <span className="ep-eyebrow">INDICACIONES DEL PLAN</span>
                    <p>{exercise.notes}</p>
                  </div>
                )}
                {exercise.techniqueExplanation && (
                  <div className="ep-notes">
                    <span className="ep-eyebrow">TÉCNICA</span>
                    <p>{exercise.techniqueExplanation}</p>
                  </div>
                )}
                {!!exercise.techniqueSteps?.length && (
                  <div className="ep-technique">
                    <span className="ep-eyebrow">PASO A PASO</span>
                    <ol>
                      {exercise.techniqueSteps.map((step, index) => (
                        <li key={`${index}-${step}`}>{step}</li>
                      ))}
                    </ol>
                  </div>
                )}
                {!!exercise.recommendations?.length && (
                  <div className="ep-technique">
                    <span className="ep-eyebrow">RECOMENDACIONES</span>
                    <ul>
                      {exercise.recommendations.map((item, index) => (
                        <li key={`${index}-${item}`}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {activeTab === "historial" && (
              <div className="ep-historial-content">
                <span className="ep-eyebrow">HISTORIAL DEL EJERCICIO</span>
                <p className="ep-field-help">
                  {setPerformance.some((s) => s.completedAt)
                    ? "Series registradas para esta sesión:"
                    : "Aún no has registrado series para este ejercicio hoy."}
                </p>
                {setPerformance.some((s) => s.completedAt) && (
                  <div className="ep-historial-list">
                    {setPerformance
                      .filter((s) => s.completedAt)
                      .map((s) => (
                        <div className="ep-historial-row" key={s.setNumber}>
                          <span>Serie {s.setNumber}</span>
                          <strong>{s.actualReps ?? "-"} reps</strong>
                          <span>{s.weight != null ? `${s.weight} kg` : "--"}</span>
                          <span>RIR {s.rir ?? "-"}</span>
                          {(s.durationSeconds ?? s.secondsPerRep) != null && (
                            <small>{Math.round(s.durationSeconds ?? s.secondsPerRep!)} s</small>
                          )}
                        </div>
                      ))}
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>
        {footer && <footer className="ep-preview-footer">{footer}</footer>}
      </section>

      {reorderOpen && (
        <ReorderExercisesModal
          isOpen={reorderOpen}
          onClose={() => setReorderOpen(false)}
          exercises={reorderExercises || allExercises || [exercise]}
          sections={reorderSections}
          catalog={catalog}
          allPlanExercises={allPlanExercises || allExercises || []}
          allDayExercises={allExercises || []}
          onSave={handleSaveReordered}
          onSaveSections={handleSaveSections}
          onRequestSwap={onQuickSwap ? exercise => onQuickSwap(exercise) : undefined}
          title="Reordenar ejercicios"
        />
      )}
    </div>
  );
}
