import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Layers,
  Sparkles,
  X,
} from "lucide-react";
import type { CatalogExercise, Exercise, WorkoutSection } from "../../types";
import {
  detectEquipment,
  findAlternativeExercises,
} from "../../lib/exercise-alternatives";
import { ExerciseThumb } from "./ExerciseThumb";
import { muscleLabels } from "../training/MuscleMap";
import { driveVideoUrl } from "../../services/api.service";
import { isCardioExercise } from "../../lib/anatomy/exercise-sections";
import "./reorder-modal.css";

type PreviewVideoSource = { type: "file" | "youtube"; src: string };

export function previewVideoSource(input?: string): PreviewVideoSource | null {
  if (!input) return null;
  try {
    const url = new URL(input);
    if (!/^https?:$/.test(url.protocol)) return null;
    const youtubeHosts = ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "www.youtu.be", "youtube-nocookie.com", "www.youtube-nocookie.com"];
    if (youtubeHosts.includes(url.hostname)) {
      const parts = url.pathname.split("/").filter(Boolean);
      const id = url.hostname.endsWith("youtu.be")
        ? parts[0]
        : ["embed", "shorts", "live"].includes(parts[0])
          ? parts[1]
          : url.searchParams.get("v");
      return id && /^[\w-]{11}$/.test(id)
        ? { type: "youtube", src: `https://www.youtube-nocookie.com/embed/${id}` }
        : null;
    }
    const driveId = url.pathname.match(/\/file\/d\/([\w-]+)/)?.[1] || url.searchParams.get("id");
    if (driveId && url.hostname.endsWith("drive.google.com")) {
      return { type: "file", src: driveVideoUrl(driveId) };
    }
    return /\.(mp4|webm)$/i.test(url.pathname) ? { type: "file", src: url.href } : null;
  } catch {
    return null;
  }
}

interface ReorderExercisesModalProps {
  isOpen: boolean;
  onClose: () => void;
  exercises: Exercise[];
  catalog: CatalogExercise[];
  allPlanExercises?: Exercise[];
  allDayExercises?: Exercise[];
  sections?: WorkoutSection[];
  onSave?: (reordered: Exercise[]) => void;
  onSaveSections?: (sections: WorkoutSection[]) => void;
  title?: string;
  onRequestSwap?: (exercise: Exercise) => void;
}

export function ReorderExercisesModal({
  isOpen,
  onClose,
  exercises,
  catalog,
  allPlanExercises = [],
  allDayExercises = [],
  sections,
  onSave,
  onSaveSections,
  onRequestSwap,
  title = "Reordenar ejercicios",
}: ReorderExercisesModalProps) {
  const [items, setItems] = useState<Exercise[]>(() =>
    sections ? sections.flatMap((section) => section.exercises) : [...exercises],
  );
  const [replacingIndex, setReplacingIndex] = useState<number | null>(null);
  const [previewCandidate, setPreviewCandidate] = useState<CatalogExercise | null>(null);
  const [originalExercises, setOriginalExercises] = useState<Record<string, Exercise>>({});
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const pointerDragRef = useRef<{
    pointerId: number;
    sourceIndex: number;
    clientX: number;
    clientY: number;
  } | null>(null);
  const pointerTargetRef = useRef<number | null>(null);
  const autoScrollFrameRef = useRef<number | null>(null);

  const clearDrag = () => {
    pointerDragRef.current = null;
    pointerTargetRef.current = null;
    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  const stopAutoScroll = () => {
    if (autoScrollFrameRef.current !== null) {
      cancelAnimationFrame(autoScrollFrameRef.current);
      autoScrollFrameRef.current = null;
    }
  };

  useEffect(() => stopAutoScroll, []);

  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    modalRef.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    const handleKey = (event: KeyboardEvent) => {
      const dialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (dialogs[dialogs.length - 1] !== modalRef.current) return;
      if (event.key === 'Escape') { event.preventDefault(); closeRef.current(); }
      if (event.key !== 'Tab') return;
      const elements = [...(modalRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), [tabindex="0"]') || [])]
        .filter(element => element.getClientRects().length > 0);
      const first = elements[0], last = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const sectionGroups = sections?.length
    ? sections
    : [{
        id: "main" as const,
        title: title.replace(/^Reordenar\s*/i, "") || "Principal",
        exercises,
        estimatedMinutes: 0,
        durationIsEstimated: true,
      }];
  let nextSectionStart = 0;
  const sectionRanges = sectionGroups.map((group) => {
    const start = nextSectionStart;
    nextSectionStart += group.exercises.length;
    return { id: group.id, start, end: nextSectionStart };
  });
  const sectionRangeForIndex = (index: number) =>
    sectionRanges.find((range) => index >= range.start && index < range.end);
  const sectionIdForIndex = (index: number) => sectionRangeForIndex(index)?.id;
  const indexesInSection = (index: number) => {
    const range = sectionRangeForIndex(index);
    return range
      ? Array.from({ length: range.end - range.start }, (_, offset) => range.start + offset)
      : [];
  };

  // Move item up
  const moveUp = (index: number) => {
    const sectionIndexes = indexesInSection(index);
    const localIndex = sectionIndexes.indexOf(index);
    if (localIndex <= 0) return;
    const targetIndex = sectionIndexes[localIndex - 1];
    setItems((current) => {
      const next = [...current];
      const temp = next[targetIndex];
      next[targetIndex] = next[index];
      next[index] = temp;
      return next;
    });
  };

  // Move item down
  const moveDown = (index: number) => {
    const sectionIndexes = indexesInSection(index);
    const localIndex = sectionIndexes.indexOf(index);
    if (localIndex < 0 || localIndex >= sectionIndexes.length - 1) return;
    const targetIndex = sectionIndexes[localIndex + 1];
    setItems((current) => {
      const next = [...current];
      const temp = next[targetIndex];
      next[targetIndex] = next[index];
      next[index] = temp;
      return next;
    });
  };

  const moveItem = (sourceIndex: number, targetIndex: number) => {
    if (
      sourceIndex === targetIndex ||
      sectionIdForIndex(sourceIndex) !== sectionIdForIndex(targetIndex)
    ) return;
    setItems((current) => {
      const next = [...current];
      const [draggedItem] = next.splice(sourceIndex, 1);
      next.splice(targetIndex, 0, draggedItem);
      return next;
    });
  };

  // Desktop drag and drop handlers
  const handleDragStart = (event: React.DragEvent, index: number) => {
    event.dataTransfer.effectAllowed = "move";
    setDraggedIndex(index);
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedIndex !== null && sectionIdForIndex(draggedIndex) !== sectionIdForIndex(index)) {
      e.dataTransfer.dropEffect = "none";
      return;
    }
    if (dragOverIndex !== index) {
      setDragOverIndex(index);
    }
  };

  const handleDrop = (index: number) => {
    if (draggedIndex === null || draggedIndex === index) {
      setDraggedIndex(null);
      setDragOverIndex(null);
      return;
    }

    moveItem(draggedIndex, index);
    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  const updatePointerTarget = (clientX: number, clientY: number) => {
    const target = document
      .elementFromPoint(clientX, clientY)
      ?.closest<HTMLElement>("[data-reorder-index]");
    const index = target ? Number(target.dataset.reorderIndex) : NaN;
    const sourceIndex = pointerDragRef.current?.sourceIndex;
    if (
      Number.isNaN(index) ||
      sourceIndex === undefined ||
      sectionIdForIndex(sourceIndex) !== sectionIdForIndex(index)
    ) return;
    pointerTargetRef.current = index;
    setDragOverIndex((current) => (current === index ? current : index));
  };

  const startAutoScroll = () => {
    if (autoScrollFrameRef.current !== null) return;

    const scroll = () => {
      const pointer = pointerDragRef.current;
      const list = listRef.current;
      if (!pointer || !list) {
        autoScrollFrameRef.current = null;
        return;
      }

      const rect = list.getBoundingClientRect();
      const edgeSize = Math.min(88, rect.height / 2);
      let offset = 0;

      if (pointer.clientY < rect.top + edgeSize) {
        offset = -Math.ceil(((rect.top + edgeSize - pointer.clientY) / edgeSize) * 18);
      } else if (pointer.clientY > rect.bottom - edgeSize) {
        offset = Math.ceil(((pointer.clientY - (rect.bottom - edgeSize)) / edgeSize) * 18);
      }

      if (offset === 0) {
        autoScrollFrameRef.current = null;
        return;
      }

      const previousScrollTop = list.scrollTop;
      list.scrollTop += offset;
      if (list.scrollTop === previousScrollTop) {
        autoScrollFrameRef.current = null;
        return;
      }
      updatePointerTarget(pointer.clientX, pointer.clientY);
      autoScrollFrameRef.current = requestAnimationFrame(scroll);
    };

    autoScrollFrameRef.current = requestAnimationFrame(scroll);
  };

  const handlePointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
    index: number,
  ) => {
    if (event.pointerType !== "touch") return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointerDragRef.current = {
      pointerId: event.pointerId,
      sourceIndex: index,
      clientX: event.clientX,
      clientY: event.clientY,
    };
    pointerTargetRef.current = index;
    setDraggedIndex(index);
    setDragOverIndex(index);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const pointer = pointerDragRef.current;
    if (!pointer || pointer.pointerId !== event.pointerId) return;
    event.preventDefault();
    pointer.clientX = event.clientX;
    pointer.clientY = event.clientY;
    updatePointerTarget(event.clientX, event.clientY);
    startAutoScroll();
  };

  const handlePointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const pointer = pointerDragRef.current;
    if (!pointer || pointer.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    stopAutoScroll();
    const targetIndex = pointerTargetRef.current;
    if (targetIndex !== null) moveItem(pointer.sourceIndex, targetIndex);
    clearDrag();
  };

  const cancelPointerDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerDragRef.current?.pointerId !== event.pointerId) return;
    stopAutoScroll();
    clearDrag();
  };

  // Apply alternative selection
  const applyAlternative = (candidate: CatalogExercise) => {
    if (replacingIndex === null) return;
    const original = items[replacingIndex];
    setOriginalExercises((current) =>
      current[original.id] ? current : { ...current, [original.id]: original },
    );
    setItems((current) => {
      const next = [...current];
      const original = next[replacingIndex];
      next[replacingIndex] = {
        ...original,
        catalogId: candidate.id,
        name: candidate.name,
        category: sectionIdForIndex(replacingIndex) || original.category || candidate.category,
        categorySource: "manual",
        material: candidate.material || [],
        muscles: candidate.muscles || [],
        muscleAssignment: candidate.muscleAssignment,
        muscleFocus: candidate.muscleFocus || [],
        videos: candidate.videos || [],
        techniqueExplanation: candidate.techniqueExplanation,
        techniqueSteps: candidate.techniqueSteps,
        recommendations: candidate.recommendations,
        supportsWeight: candidate.supportsWeight,
        weightUnit: candidate.weightUnit || original.weightUnit || "kg",
      };
      return next;
    });
    setPreviewCandidate(null);
    setReplacingIndex(null);
  };

  const handleSave = () => {
    if (sections?.length && onSaveSections) {
      onSaveSections(sections.map((group, groupIndex) => {
        const range = sectionRanges[groupIndex];
        const nextExercises = items.slice(range.start, range.end);
        const changed =
          nextExercises.length !== group.exercises.length ||
          nextExercises.some((exercise, index) => {
            const original = group.exercises[index];
            return !original ||
              exercise.id !== original.id ||
              exercise.catalogId !== original.catalogId ||
              exercise.name !== original.name;
          });
        return {
          ...group,
          generation: changed
            ? { ...group.generation, mode: "manual" }
            : group.generation,
          exercises: nextExercises,
        };
      }));
    } else {
      onSave?.(items);
    }
    onClose();
  };

  const exerciseToReplace =
    replacingIndex !== null ? items[replacingIndex] : null;

  const excludeList =
    allDayExercises.length > 0 ? allDayExercises : items;

  const replacementSectionId = replacingIndex !== null
    ? sectionIdForIndex(replacingIndex)
    : undefined;
  const sectionCatalog = replacementSectionId
    ? catalog.filter((exercise) => replacementSectionId === "cardio" ? isCardioExercise(exercise) : (exercise.category || "main") === replacementSectionId)
    : catalog;
  const sectionPlanExercises = replacementSectionId
    ? allPlanExercises.filter((exercise) =>
        (exercise.category || "main") === replacementSectionId,
      )
    : allPlanExercises;
  const alternatives = exerciseToReplace
    ? findAlternativeExercises(
        exerciseToReplace,
        sectionCatalog,
        sectionPlanExercises,
        excludeList,
      )
    : [];
  const selectedPreviewVideo = previewCandidate?.videos.find((video) => video.orientation === "landscape") || previewCandidate?.videos[0];
  const selectedPreviewSource = previewVideoSource(selectedPreviewVideo?.url);

  const restoreOriginal = () => {
    if (!exerciseToReplace) return;
    const original = originalExercises[exerciseToReplace.id];
    if (!original) return;
    setItems((current) =>
      current.map((exercise) => (exercise.id === exerciseToReplace.id ? original : exercise)),
    );
    setOriginalExercises((current) => {
      const next = { ...current };
      delete next[exerciseToReplace.id];
      return next;
    });
    setPreviewCandidate(null);
    setReplacingIndex(null);
  };

  return (
    <div className="ep-reorder-overlay" onClick={onClose}>
      <div
        className="ep-reorder-modal"
        ref={modalRef}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header className="ep-reorder-header">
          <h2>{title}</h2>
          <button
            type="button"
            className="ep-icon-button ep-reorder-close"
            onClick={onClose}
            aria-label="Cerrar ventana de reordenar"
          >
            <X size={20} />
          </button>
        </header>

        <div className="ep-reorder-list" ref={listRef}>
          {sectionGroups.map((group, groupIndex) => {
            const range = sectionRanges[groupIndex];
            const groupItems = items
              .slice(range.start, range.end)
              .map((exercise, offset) => ({ exercise, index: range.start + offset }));

            return (
              <section className={`ep-reorder-section ep-reorder-section--${group.id}`} key={group.id}>
                <div className="ep-reorder-section-header">
                  <div>
                    <span className="ep-reorder-section-dot" aria-hidden="true" />
                    <h3>{group.title}</h3>
                  </div>
                  <span className="ep-reorder-section-count">
                    {groupItems.length} {groupItems.length === 1 ? "ejercicio" : "ejercicios"}
                  </span>
                </div>
                {groupItems.length === 0 && (
                  <p className="ep-reorder-section-empty">Sin ejercicios en esta sección.</p>
                )}
                <div className="ep-reorder-section-items">
          {groupItems.map(({ exercise: ex, index }, localIndex) => {
            const isDragging = draggedIndex === index;
            const isDragOver = dragOverIndex === index;

            return (
              <div
                key={`${ex.id}-${index}`}
                className={`ep-reorder-item${isDragging ? " is-dragging" : ""}${isDragOver ? " is-drag-over" : ""}`}
                onDragOver={(e) => handleDragOver(e, index)}
                onDrop={() => handleDrop(index)}
                data-reorder-index={index}
              >
                <div
                  className="ep-reorder-handle"
                  title="Arrastra para reordenar"
                  draggable
                  onDragStart={(event) => handleDragStart(event, index)}
                  onDragEnd={clearDrag}
                  onPointerDown={(event) => handlePointerDown(event, index)}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerEnd}
                  onPointerCancel={cancelPointerDrag}
                >
                  <GripVertical size={18} />
                </div>

                <div className="ep-reorder-num">{localIndex + 1}</div>

                <div className="ep-reorder-thumb">
                  <ExerciseThumb exercise={ex} fallbackIconSize={20} />
                </div>

                <div className="ep-reorder-name-col">
                  <strong>{ex.name}</strong>
                  <span className="ep-reorder-badge">
                    {detectEquipment(ex.name, ex.material)}
                  </span>
                </div>

                <button
                  type="button"
                  className="ep-reorder-swap-btn"
                  title="Ver ejercicios alternativos"
                  aria-label={`Ver ejercicios alternativos para ${ex.name}`}
                  onClick={() => {
                    if (onRequestSwap) { onClose(); onRequestSwap(ex); }
                    else setReplacingIndex(index);
                  }}
                >
                  <ArrowLeftRight size={16} />
                </button>

                <div className="ep-reorder-chevrons">
                  <button
                    type="button"
                    disabled={localIndex === 0}
                    onClick={() => moveUp(index)}
                    aria-label={`Mover ${ex.name} hacia arriba`}
                  >
                    <ChevronUp size={15} />
                  </button>
                  <button
                    type="button"
                    disabled={localIndex === groupItems.length - 1}
                    onClick={() => moveDown(index)}
                    aria-label={`Mover ${ex.name} hacia abajo`}
                  >
                    <ChevronDown size={15} />
                  </button>
                </div>
              </div>
            );
          })}
                </div>
              </section>
            );
          })}
        </div>

        <footer className="ep-reorder-footer">
          <button
            type="button"
            className="ep-reorder-btn-cancel"
            onClick={onClose}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="ep-reorder-btn-save"
            onClick={handleSave}
          >
            Guardar
          </button>
        </footer>

        {/* Modal de Ejercicios Alternativos */}
        {exerciseToReplace && (
          <div
            className="ep-alternatives-overlay"
            onClick={() => {
              setPreviewCandidate(null);
              setReplacingIndex(null);
            }}
          >
            <div
              className="ep-alternatives-modal"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label="Ejercicios Alternativos"
            >
              <header className="ep-alternatives-header">
                <div>
                  <h2>Ejercicios Alternativos</h2>
                  <p className="ep-alternatives-sub">
                    Alternativas para{" "}
                    <strong>{exerciseToReplace.name}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  className="ep-icon-button ep-alternatives-close"
                  onClick={() => {
                    setPreviewCandidate(null);
                    setReplacingIndex(null);
                  }}
                  aria-label="Cerrar alternativas"
                >
                  <X size={20} />
                </button>
              </header>

              {previewCandidate ? (
                <div className="ep-alternative-preview">
                  <button
                    type="button"
                    className="ep-alternative-back"
                    onClick={() => setPreviewCandidate(null)}
                  >
                    <ArrowLeft size={15} /> Ver alternativas
                  </button>
                  <div className="ep-alternative-preview-card">
                    {selectedPreviewSource ? (
                      <div className="ep-alternative-preview-player">
                        {selectedPreviewSource.type === "file" ? (
                          <video src={selectedPreviewSource.src} controls playsInline preload="metadata" />
                        ) : (
                          <iframe
                            src={selectedPreviewSource.src}
                            title={`Vídeo de ${previewCandidate.name}`}
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture"
                            allowFullScreen
                          />
                        )}
                      </div>
                    ) : (
                      <div className="ep-alternative-preview-thumb">
                        <ExerciseThumb exercise={previewCandidate} fallbackIconSize={32} />
                      </div>
                    )}
                    <div>
                      <span className="ep-alternative-preview-label">PREVISUALIZACIÓN</span>
                      <h3>{previewCandidate.name}</h3>
                      <p>
                        {detectEquipment(previewCandidate.name, previewCandidate.material)}
                        {previewCandidate.muscles?.length
                          ? ` · ${previewCandidate.muscles.slice(0, 2).map((muscle) => muscleLabels[muscle] || muscle).join(", ")}`
                          : ""}
                      </p>
                    </div>
                  </div>
                  <p className="ep-alternative-preview-copy">
                    El ejercicio original sigue intacto. Solo se reemplazará al confirmar.
                  </p>
                  <div className="ep-alternative-preview-actions">
                    <button type="button" onClick={() => setPreviewCandidate(null)}>
                      Mantener original
                    </button>
                    <button type="button" onClick={() => applyAlternative(previewCandidate)}>
                      <Check size={16} /> Usar este ejercicio
                    </button>
                  </div>
                </div>
              ) : (
                <div className="ep-alternatives-list">
                  {originalExercises[exerciseToReplace.id] && (
                    <button type="button" className="ep-restore-original" onClick={restoreOriginal}>
                      <ArrowLeft size={15} /> Restaurar {originalExercises[exerciseToReplace.id].name}
                    </button>
                  )}
                  {alternatives.length > 0 ? (
                  alternatives.map((alt) => {
                    const equipment = detectEquipment(alt.name, alt.material);

                    return (
                      <button
                        key={alt.id}
                        type="button"
                        className="ep-alternative-card"
                        onClick={() => setPreviewCandidate(alt)}
                      >
                        <div className="ep-alternative-thumb">
                          <ExerciseThumb exercise={alt} fallbackIconSize={22} />
                        </div>
                        <div className="ep-alternative-info">
                          <strong>{alt.name}</strong>
                          <div className="ep-alternative-meta">
                            <span className="ep-alt-pill">{equipment}</span>
                            {alt.muscles && alt.muscles.length > 0 && (
                              <span className="ep-alt-pill ep-alt-pill--subtle">
                                {alt.muscles
                                  .slice(0, 2)
                                  .map((m) => muscleLabels[m] || m)
                                  .join(", ")}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="ep-alternative-action">
                          <Sparkles size={16} />
                        </div>
                      </button>
                    );
                  })
                  ) : (
                  <div className="ep-alternatives-empty">
                    <Layers size={32} />
                    <p>
                      No se encontraron alternativas directas en el catálogo
                      para este ejercicio.
                    </p>
                  </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
