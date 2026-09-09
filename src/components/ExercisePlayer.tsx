import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  Clock3,
  Dumbbell,
  Maximize2,
  Pencil,
  Plus,
  Repeat2,
  Trash2,
  Video,
  X,
} from "lucide-react";
import type { Exercise, ExerciseVideo } from "../types";
import { MuscleMap } from "./MuscleMap";
import { createId } from "../lib/id";
import "./exercise.css";

interface ExercisePlayerProps {
  exercise: Exercise;
  onClose: () => void;
  onSaveVideos: (videos: ExerciseVideo[]) => boolean;
}

type VideoSource = { type: "file" | "youtube"; src: string };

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
  onSaveVideos,
}: ExercisePlayerProps) {
  const headingId = useId();
  const labelOptionsId = useId();
  const urlHelpId = useId();
  const urlErrorId = useId();
  const dialogRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const editorRef = useRef<HTMLFormElement>(null);
  const closeCallback = useRef(onClose);
  const playback = useRef({ time: 0, playing: false });
  const [videos, setVideos] = useState(exercise.videos);
  const [selectedId, setSelectedId] = useState(exercise.videos[0]?.id ?? "");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [label, setLabel] = useState("Frontal");
  const [url, setUrl] = useState("");
  const [orientation, setOrientation] =
    useState<ExerciseVideo["orientation"]>("portrait");
  const [formError, setFormError] = useState("");
  const [playbackError, setPlaybackError] = useState("");
  const [persistenceError, setPersistenceError] = useState("");
  const [notice, setNotice] = useState("");
  const selected = videos.find((video) => video.id === selectedId) ?? videos[0];
  const source = selected ? resolveVideoUrl(selected.url) : null;

  useEffect(() => {
    closeCallback.current = onClose;
  }, [onClose]);

  useEffect(() => {
    setVideos(exercise.videos);
    setSelectedId((id) =>
      exercise.videos.some((video) => video.id === id)
        ? id
        : (exercise.videos[0]?.id ?? ""),
    );
  }, [exercise.id, exercise.videos]);

  useEffect(() => {
    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeCallback.current();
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
        "Usa un enlace HTTP o HTTPS a un archivo .mp4, .webm o a un vídeo de YouTube.",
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

  return (
    <div
      className="ep-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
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
          <div>
            <span className="ep-eyebrow">TU ENTRENAMIENTO</span>
            <h2 id={headingId}>{exercise.name}</h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="ep-icon-button ep-close"
            aria-label="Cerrar ejercicio"
            onClick={onClose}
          >
            <X size={22} />
          </button>
        </header>
        <div className="ep-layout">
          <div className="ep-main">
            <div className={`ep-screen${!selected ? " ep-screen--empty" : ""}`}>
              {selected && source ? (
                source.type === "file" ? (
                  <video
                    key={`${selected.id}-${source.src}`}
                    ref={videoRef}
                    src={source.src}
                    className={`ep-video ep-video--${selected.orientation}`}
                    controls
                    playsInline
                    preload="metadata"
                    aria-label={`${exercise.name}, vista ${selected.label}`}
                    onLoadedMetadata={restorePlayback}
                    onError={() =>
                      setPlaybackError(
                        "No se pudo cargar el vídeo. Comprueba que el enlace es público y apunta al archivo de vídeo. Puedes editarlo abajo.",
                      )
                    }
                  />
                ) : (
                  <iframe
                    key={`${selected.id}-${source.src}`}
                    className={`ep-video ep-video--${selected.orientation}`}
                    src={source.src}
                    title={`${exercise.name}, vista ${selected.label}`}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    referrerPolicy="strict-origin-when-cross-origin"
                    allowFullScreen
                  />
                )
              ) : (
                <div className="ep-empty-state">
                  <span className="ep-empty-icon">
                    <Video size={32} strokeWidth={1.5} />
                  </span>
                  <span className="ep-eyebrow">CADA MOVIMIENTO CUENTA</span>
                  <h3>
                    {selected
                      ? "Revisa el enlace del vídeo"
                      : "Añade el vídeo de este ejercicio"}
                  </h3>
                  <p>
                    {selected
                      ? "Esta dirección no corresponde a un vídeo compatible. Edita la vista para actualizarla."
                      : "Guarda una demostración y elige el ángulo que mejor te ayude a seguir la técnica."}
                  </p>
                  <button
                    className="ep-primary"
                    type="button"
                    onClick={() => openEditor(selected)}
                  >
                    <Plus size={17} />
                    {selected ? "Editar enlace" : "Añadir vídeo"}
                  </button>
                </div>
              )}
              {selected && source?.type === "file" && !playbackError && (
                <span className="ep-screen-hint">
                  <Maximize2 size={12} /> Pantalla completa en el reproductor
                </span>
              )}
            </div>
            {playbackError && (
              <p className="ep-error" role="alert">
                <AlertCircle size={17} />
                {playbackError}
              </p>
            )}
            {selected && (
              <div className="ep-angle-area">
                <span className="ep-eyebrow">ELIGE TU VISTA</span>
                <div
                  className="ep-angle-tabs"
                  role="group"
                  aria-label="Ángulo del vídeo"
                >
                  {videos.map((video) => (
                    <button
                      type="button"
                      key={video.id}
                      aria-pressed={selected.id === video.id}
                      onClick={() => changeAngle(video.id)}
                    >
                      <Video size={15} />
                      {video.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="ep-add-angle"
                    onClick={() => openEditor()}
                    aria-label="Añadir otra vista"
                  >
                    <Plus size={18} />
                  </button>
                </div>
                <div className="ep-manage-row">
                  <span>
                    {selected.orientation === "portrait"
                      ? "Vídeo vertical"
                      : "Vídeo horizontal"}
                  </span>
                  <div>
                    <button type="button" onClick={() => openEditor(selected)}>
                      <Pencil size={13} />
                      Editar vista
                    </button>
                    <button
                      type="button"
                      onClick={removeVideo}
                      aria-label={`Eliminar vista ${selected.label}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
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
            {editorOpen && (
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
                  Enlace público a MP4, WebM o YouTube. Se guardará para este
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
            {persistenceError && (
              <p className="ep-error" role="alert">
                <AlertCircle size={16} />
                {persistenceError}
              </p>
            )}
            <p className="ep-notice" role="status">
              {notice}
            </p>
          </div>
          <aside className="ep-details" aria-label="Detalles del ejercicio">
            <div className="ep-detail-heading">
              <span className="ep-eyebrow">EL MOVIMIENTO</span>
              <h3>Conoce tu ejercicio</h3>
            </div>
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
                <dd>
                  {exercise.restSeconds === null
                    ? "Sin especificar"
                    : `${exercise.restSeconds} s`}
                </dd>
              </div>
            </dl>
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
            <div className="ep-muscles">
              <span className="ep-eyebrow">MÚSCULOS IMPLICADOS</span>
              <MuscleMap muscles={exercise.muscles} compact />
            </div>
          </aside>
        </div>
      </section>
    </div>
  );
}
