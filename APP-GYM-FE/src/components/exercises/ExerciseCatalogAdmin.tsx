import { useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, Pencil, Plus, RefreshCw, Save, Search, SkipForward, Trash2, Video } from "lucide-react";
import type { CatalogExercise, ExerciseVideo, MuscleFocus, MuscleGroup, SectionId } from "../../types";
import { createCatalogExercise, fetchAdminCatalog, syncDriveVideos, updateCatalogExercise } from "../../services/api.service";
import { createId } from "../../lib/id";
import { muscleLabels } from "../training/MuscleMap";
import { ExerciseThumb } from "./ExerciseThumb";
import { inferMuscleAssignment, CLASSIFIER_VERSION } from "../../lib/anatomy/muscle-inference";
import { anatomicalMuscles, regionsForGroup } from "../../lib/anatomy/muscle-catalog";
import { classifyExerciseSection, sectionLabels } from "../../lib/anatomy/exercise-sections";
import {
  hasVideoOrientation,
  matchesVideoCompleteness,
  videoCompletenessLabel,
  type VideoCompletenessFilter,
} from "../../lib/catalog-completeness";
import { findCatalogNameMatches } from "../../lib/catalog-name-search";

const muscleCodes = Object.keys(muscleLabels) as MuscleGroup[];
const editorSteps = ["Datos", "Técnica", "Anatomía", "Videos"] as const;
const emptyExercise = (): CatalogExercise => ({
  id: "", name: "", normalizedName: "", techniqueExplanation: "", techniqueSteps: [],
  recommendations: [], material: [], estimatedMinutes: 5, status: "active", aliases: [],
  muscleFocus: [], muscles: [], videos: [], supportsWeight: false, weightUnit: "kg",
});

export function ExerciseCatalogAdmin({
  onBack,
  onSyncComplete,
}: {
  onBack: () => void;
  onSyncComplete?: () => Promise<void> | void;
}) {
  const [catalog, setCatalog] = useState<CatalogExercise[]>([]);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<CatalogExercise | null>(null);
  const [editorStep, setEditorStep] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [onlyPending, setOnlyPending] = useState(false);
  const [category, setCategory] = useState<SectionId | "all">("all");
  const [videoFilter, setVideoFilter] = useState<VideoCompletenessFilter>("all");

  function openEditor(exercise: CatalogExercise) {
    setEditing(structuredClone(exercise));
    setEditorStep(0);
    setError("");
    setNotice("");
  }

  function updateName(name: string) {
    if (!editing) return;
    const next = { ...editing, name,
      ...(editing.muscleAssignment?.source === "manual" ? {} : inferMuscleAssignment({ name })),
    };
    setEditing({ ...next, ...classifyExerciseSection(next) });
  }

  function setManualFocus(muscleFocus: MuscleFocus[]) {
    if (!editing) return;
    setEditing({ ...editing, muscleFocus, muscles: muscleFocus.map((item) => item.code),
      muscleAssignment: { source: "manual", confidence: 1, rule: "manual", needsReview: !muscleFocus.length, version: CLASSIFIER_VERSION } });
  }

  function updateAnatomy(code: MuscleGroup, svgIds: string[], enabled: boolean) {
    if (!editing) return;
    const updated = editing.muscleFocus.flatMap((item) => {
      if (item.code !== code) return [item];
      const previous = item.regions?.length ? item.regions : regionsForGroup(code);
      const regions = enabled ? [...new Set([...previous, ...svgIds])] : previous.filter((id) => !svgIds.includes(id));
      return regions.length ? [{ ...item, regions }] : [];
    });
    setManualFocus(updated);
  }

  useEffect(() => {
    void fetchAdminCatalog().then(setCatalog).catch((cause) => setError(cause instanceof Error ? cause.message : "No se pudo cargar el catálogo.")).finally(() => setBusy(false));
  }, []);

  async function handleSyncVideos() {
    setSyncing(true);
    setError("");
    setNotice("");
    try {
      const result = await syncDriveVideos();
      setNotice(
        `Vídeos sincronizados con éxito: ${result.database?.videos || 0} vídeos en BD, ${result.exerciseInstancesUpdated || 0} instancias actualizadas (${result.matchedExercises || 0}/${result.uniqueExercises || 0} ejercicios con vídeo).`,
      );
      const updated = await fetchAdminCatalog();
      setCatalog(updated);
      if (onSyncComplete) {
        await onSyncComplete();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudieron sincronizar los vídeos de Drive.");
    } finally {
      setSyncing(false);
    }
  }

  const filtered = useMemo(() => {
    const value = search.trim().toLocaleLowerCase("es");
    return catalog.filter((exercise) =>
      (category === "all" || (exercise.category || "main") === category) &&
      (!onlyPending || exercise.muscleAssignment?.needsReview || !exercise.muscles.length) &&
      matchesVideoCompleteness(exercise, videoFilter) &&
      (!value || exercise.name.toLocaleLowerCase("es").includes(value) || exercise.aliases.some((alias) => alias.toLocaleLowerCase("es").includes(value)) || exercise.muscles.some((code) => muscleLabels[code].toLocaleLowerCase("es").includes(value))));
  }, [catalog, search, onlyPending, category, videoFilter]);

  const nameMatches = useMemo(
    () => editing ? findCatalogNameMatches(catalog, editing.name, editing.id) : [],
    [catalog, editing?.id, editing?.name],
  );
  const exactNameMatch = nameMatches.find(({ exact }) => exact);

  function updateMuscle(code: MuscleGroup, enabled: boolean) {
    if (!editing) return;
    const muscleFocus: MuscleFocus[] = enabled
      ? [...editing.muscleFocus, { code, focus: editing.muscleFocus.length ? "secondary" : "primary", emphasis: editing.muscleFocus.length ? 70 : 100 }]
      : editing.muscleFocus.filter((item) => item.code !== code);
    setManualFocus(muscleFocus);
  }

  function updateVideo(id: string, patch: Partial<ExerciseVideo>) {
    if (editing) setEditing({ ...editing, videos: editing.videos.map((video) => video.id === id ? { ...video, ...patch } : video) });
  }

  function addVideo(orientation: ExerciseVideo["orientation"]) {
    if (!editing) return;
    setEditing({
      ...editing,
      videos: [...editing.videos, { id: createId(), label: "Frontal", orientation, url: "" }],
    });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    if (exactNameMatch) {
      setEditorStep(0);
      setError(`Ya existe «${exactNameMatch.exercise.name}». Abre esa ficha para editarla sin crear un duplicado.`);
      return;
    }
    if (editorStep < editorSteps.length - 1) {
      setEditorStep((step) => step + 1);
      return;
    }
    setBusy(true); setError(""); setNotice("");
    try {
      const savesAsDraft = editing.status === "active" && Boolean(
        editing.muscleAssignment?.needsReview || !editing.muscles.length,
      );
      const payload = savesAsDraft ? { ...editing, status: "draft" as const } : editing;
      const saved = editing.id ? await updateCatalogExercise(editing.id, payload) : await createCatalogExercise(payload);
      setCatalog((current) => [...current.filter(({ id }) => id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name, "es")));
      setEditing(saved);
      setNotice(savesAsDraft ? "Ejercicio guardado como borrador. Puedes completar la anatomía más adelante." : "Ejercicio guardado en el catálogo.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo guardar el ejercicio.");
    } finally { setBusy(false); }
  }

  if (editing) return (
    <div className="page-enter catalog-admin">
      <div className="page-title">
        <div>
          <div className="eyebrow">CATÁLOGO PRIVADO</div>
          <h1>{editing.id ? "Editar ejercicio" : "Nuevo ejercicio"}</h1>
          <p>Completa sólo lo que tengas ahora. Puedes volver y enriquecer la ficha después.</p>
        </div>
        <button type="button" className="text-button" onClick={() => setEditing(null)}><ArrowLeft size={16} /> Volver al catálogo</button>
      </div>

      <form className="catalog-form catalog-wizard panel" onSubmit={save}>
        <nav className="catalog-wizard-steps" aria-label="Pasos del ejercicio">
          {editorSteps.map((label, index) => (
            <button
              type="button"
              key={label}
              className={index === editorStep ? "is-current" : index < editorStep ? "is-complete" : ""}
              aria-current={index === editorStep ? "step" : undefined}
              disabled={index > 0 && (!editing.name.trim() || Boolean(exactNameMatch))}
              onClick={() => setEditorStep(index)}
            >
              <span>{index < editorStep ? <Check size={14} /> : index + 1}</span>
              {label}
            </button>
          ))}
        </nav>

        <div className="catalog-wizard-heading">
          <span>Paso {editorStep + 1} de {editorSteps.length}</span>
          <h2>{editorSteps[editorStep]}</h2>
          <p>{editorStep === 0 ? "Lo mínimo necesario para identificar y usar el ejercicio." : editorStep === 1 ? "Opcional: añade indicaciones ahora o déjalas para más tarde." : editorStep === 2 ? "Revisa la detección automática sólo si hace falta." : "Añade una o varias vistas. Todos los videos son opcionales."}</p>
        </div>

        {editorStep === 0 && (
          <div className="catalog-wizard-panel">
            <div className="form-grid">
              <label className="field catalog-name-field">Nombre canónico
                <span className="catalog-name-input"><Search size={17} /><input autoFocus required maxLength={180} value={editing.name} onChange={(event) => { updateName(event.target.value); setError(""); }} placeholder="Ej. Press militar mancuernas" aria-describedby="catalog-name-results" /></span>
                {editing.name.trim().length >= 2 && (
                  <div id="catalog-name-results" className={`catalog-name-results${exactNameMatch ? " has-exact" : ""}`} aria-live="polite">
                    {nameMatches.length ? <>
                      <div className="catalog-name-results-heading">
                        {exactNameMatch ? <><AlertTriangle size={15} /> Este ejercicio ya existe</> : <><Search size={15} /> Posibles coincidencias en la base de datos</>}
                      </div>
                      {nameMatches.map((match) => (
                        <button type="button" key={match.exercise.id} onClick={() => openEditor(match.exercise)}>
                          <span><strong>{match.exercise.name}</strong>{match.matchedBy === "alias" && <small>Coincide con alias: {match.matchedText}</small>}</span>
                          <span className={`catalog-match-label${match.exact ? " exact" : ""}`}>{match.exact ? "Ya existe" : "Revisar"}</span>
                        </button>
                      ))}
                    </> : <div className="catalog-name-available"><Check size={15} /> No encontramos coincidencias. Puedes continuar.</div>}
                  </div>
                )}
              </label>
              <label className="field">Sección<select value={editing.category || "main"} onChange={(event) => setEditing({ ...editing, category: event.target.value as SectionId, categorySource: "manual", preparation: {} })}>
                {Object.entries(sectionLabels).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
              </select></label>
              <label className="field">Estado<select value={editing.status} onChange={(event) => setEditing({ ...editing, status: event.target.value as CatalogExercise["status"] })}><option value="active">Activo</option><option value="draft">Borrador</option><option value="archived">Archivado</option></select></label>
              <label className="field">Duración estimada (min)<input type="number" min="1" max="240" value={editing.estimatedMinutes} onChange={(event) => setEditing({ ...editing, estimatedMinutes: Number(event.target.value) })} /></label>
              <label className="field catalog-weight-toggle"><span><input type="checkbox" checked={editing.supportsWeight} onChange={(event) => setEditing({ ...editing, supportsWeight: event.target.checked })} /> Permite registrar peso</span>{editing.supportsWeight && <select aria-label="Unidad de peso" value={editing.weightUnit} onChange={(event) => setEditing({ ...editing, weightUnit: event.target.value as "kg" | "lb" })}><option value="kg">kg</option><option value="lb">lb</option></select>}</label>
            </div>
            <label className="field">Material, separado por comas<input value={editing.material.join(", ")} onChange={(event) => setEditing({ ...editing, material: event.target.value.split(",").map((item) => item.trim()).filter(Boolean) })} placeholder="Banco, Mancuernas" /></label>
            <label className="field">Alias (uno por línea)<textarea rows={3} value={editing.aliases.join("\n")} onChange={(event) => setEditing({ ...editing, aliases: event.target.value.split("\n") })} placeholder={"Press hombro\nDumbbell shoulder press"} /></label>
          </div>
        )}

        {editorStep === 1 && (
          <div className="catalog-wizard-panel">
            <label className="field">Explicación de técnica<textarea rows={4} value={editing.techniqueExplanation} onChange={(event) => setEditing({ ...editing, techniqueExplanation: event.target.value })} placeholder="Describe la postura, el recorrido y la respiración…" /></label>
            <div className="form-grid">
              <label className="field">Paso a paso (uno por línea)<textarea rows={7} value={editing.techniqueSteps.join("\n")} onChange={(event) => setEditing({ ...editing, techniqueSteps: event.target.value.split("\n").map((item) => item.trim()).filter(Boolean) })} /></label>
              <label className="field">Recomendaciones (una por línea)<textarea rows={7} value={editing.recommendations.join("\n")} onChange={(event) => setEditing({ ...editing, recommendations: event.target.value.split("\n").map((item) => item.trim()).filter(Boolean) })} placeholder={'Poner banca en 45° para mejor técnica'} /></label>
            </div>
          </div>
        )}

        {editorStep === 2 && (
          <div className="catalog-wizard-panel">
            <section className="catalog-classification" aria-label="Asignación muscular">
              <p role="status">{editing.muscleAssignment?.source === "manual" ? "Selección manual confirmada." : editing.muscleAssignment?.needsReview ? "La detección necesita revisión. Puedes confirmarla ahora o guardar como borrador y volver después." : "Músculos sugeridos automáticamente según el nombre del movimiento."}</p>
              <button type="button" className="secondary-button" onClick={() => setEditing({ ...editing, ...inferMuscleAssignment({ name: editing.name }) })}>Volver a detectar</button>
              <button type="button" className="secondary-button" disabled={!editing.muscleFocus.length} onClick={() => setManualFocus(editing.muscleFocus)}>Confirmar selección</button>
            </section>
            <fieldset className="catalog-muscles"><legend>Grupos y músculos específicos</legend>
              {muscleCodes.map((code) => {
                const selected = editing.muscleFocus.find((item) => item.code === code);
                return <div key={code}>
                  <label><input type="checkbox" checked={!!selected} onChange={(event) => updateMuscle(code, event.target.checked)} />{muscleLabels[code]}</label>
                  {selected && <>
                    <select aria-label={`Función de ${muscleLabels[code]}`} value={selected.focus} onChange={(event) => setManualFocus(editing.muscleFocus.map((item) => item.code === code ? { ...item, focus: event.target.value as MuscleFocus["focus"] } : item))}><option value="primary">Principal</option><option value="secondary">Secundario</option><option value="stabilizer">Estabilizador</option></select>
                    <input aria-label={`Énfasis de ${muscleLabels[code]}`} type="number" min="1" max="100" value={selected.emphasis} onChange={(event) => setManualFocus(editing.muscleFocus.map((item) => item.code === code ? { ...item, emphasis: Number(event.target.value) } : item))} />
                    {regionsForGroup(code).length ? <details className="catalog-anatomy"><summary>Músculos específicos</summary>
                      {anatomicalMuscles.filter((muscle) => muscle.groups.includes(code)).map((muscle) => <label key={muscle.code}>
                        <input type="checkbox" checked={muscle.svgIds.some((id) => (selected.regions?.length ? selected.regions : regionsForGroup(code)).includes(id))} onChange={(event) => updateAnatomy(code, muscle.svgIds, event.target.checked)} />{muscle.name}
                      </label>)}
                    </details> : <p className="catalog-anatomy">Grupo registrado; sin región propia en este diagrama.</p>}
                  </>}
                </div>;
              })}
            </fieldset>
          </div>
        )}

        {editorStep === 3 && (
          <div className="catalog-wizard-panel catalog-video-step">
            <div className="catalog-video-guide">
              <Video size={24} />
              <div><strong>No necesitas producir dos archivos.</strong><p>Si sólo agregas el horizontal, en celulares verticales se reutilizará con el recorte 9:16 del reproductor personalizado.</p></div>
            </div>
            <div className="catalog-video-orientations">
              {(["landscape", "portrait"] as const).map((orientation) => {
                const orientationVideos = editing.videos.filter((video) => video.orientation === orientation);
                const isPortrait = orientation === "portrait";
                const usesFallback = isPortrait && !orientationVideos.length && hasVideoOrientation(editing, "landscape");
                return (
                  <section className={`catalog-video-format${usesFallback ? " has-fallback" : ""}`} key={orientation}>
                    <header>
                      <div><span className={`catalog-format-icon ${orientation}`} aria-hidden="true" /><h3>{isPortrait ? "Vertical · 9:16" : "Horizontal · 16:9"}</h3></div>
                      <button type="button" className="secondary-button" onClick={() => addVideo(orientation)}><Plus size={15} /> Añadir</button>
                    </header>
                    <p>{isPortrait ? "Opcional. Úsalo si tienes una grabación vertical dedicada." : "Formato principal recomendado para escritorio y celular horizontal."}</p>
                    {usesFallback && <div className="catalog-video-fallback"><Check size={16} /><span>Listo para celular: se usará el horizontal con recorte vertical automático.</span></div>}
                    {!orientationVideos.length && !usesFallback && <div className="catalog-video-empty">Aún no hay video {isPortrait ? "vertical" : "horizontal"}.</div>}
                    {orientationVideos.map((video) => (
                      <div className="catalog-video-row catalog-video-row--simple" key={video.id}>
                        <input aria-label={`Ángulo ${isPortrait ? "vertical" : "horizontal"}`} value={video.label} onChange={(event) => updateVideo(video.id, { label: event.target.value })} placeholder="Frontal" />
                        <input aria-label={`Enlace del vídeo ${isPortrait ? "vertical" : "horizontal"}`} type="url" value={video.url} onChange={(event) => updateVideo(video.id, { url: event.target.value })} placeholder="Google Drive, YouTube o archivo .mp4" />
                        <button type="button" className="icon-button danger-text" aria-label="Quitar vídeo" onClick={() => setEditing({ ...editing, videos: editing.videos.filter(({ id }) => id !== video.id) })}><Trash2 size={16} /></button>
                      </div>
                    ))}
                  </section>
                );
              })}
            </div>
          </div>
        )}

        {error && <p className="auth-error" role="alert">{error}</p>}
        {notice && <p className="catalog-notice" role="status">{notice}</p>}
        <div className="catalog-form-actions catalog-wizard-actions">
          <button type="button" className="secondary-button" onClick={() => editorStep ? setEditorStep((step) => step - 1) : setEditing(null)}>{editorStep ? <><ArrowLeft size={16} /> Anterior</> : "Cancelar"}</button>
          <div>
            {editorStep > 0 && editorStep < editorSteps.length - 1 && <button type="button" className="text-button" onClick={() => setEditorStep((step) => step + 1)}><SkipForward size={15} /> Omitir por ahora</button>}
            {editorStep === editorSteps.length - 1 && !editing.videos.length && <span className="catalog-skip-note">Puedes guardar sin videos</span>}
            <button className="primary-button" disabled={busy || !editing.name.trim() || Boolean(exactNameMatch)}>
              {editorStep === editorSteps.length - 1 ? <><Save size={17} /> {busy ? "Guardando…" : "Guardar ejercicio"}</> : <>Continuar <ArrowRight size={16} /></>}
            </button>
          </div>
        </div>
      </form>
    </div>
  );

  return (
    <div className="page-enter catalog-admin">
      <div className="page-title">
        <div>
          <div className="eyebrow">ADMINISTRACIÓN DE EJERCICIOS</div>
          <h1>Catálogo de ejercicios<span className="heading-dot">.</span></h1>
          <p>{catalog.length} ejercicios normalizados con técnica, anatomía y vídeos.</p>
        </div>
        <div className="page-title-actions">
          <button className="text-button" onClick={onBack}><ArrowLeft size={16} /> Volver</button>
          <button
            type="button"
            className="secondary-button"
            onClick={handleSyncVideos}
            disabled={syncing || busy}
            title="Sincronizar carpetas y vídeos desde Google Drive"
          >
            <RefreshCw size={16} className={syncing ? "spin" : ""} />
            {syncing ? "Sincronizando vídeos…" : "Sincronizar vídeos Drive"}
          </button>
          <button className="primary-button" onClick={() => openEditor(emptyExercise())}>
            <Plus size={17} /> Nuevo ejercicio
          </button>
        </div>
      </div>
      <label className="search-field catalog-search">
        <Search size={17} />
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar ejercicio o alias" />
      </label>
      <div className="catalog-category-tabs" role="group" aria-label="Tipo de ejercicio">
        {(["all", "warmup", "main", "cooldown"] as const).map((code) => <button type="button" key={code} className="secondary-button" aria-pressed={category === code} onClick={() => setCategory(code)}>
          {code === "all" ? "Todos" : sectionLabels[code]} ({catalog.filter((exercise) => code === "all" || (exercise.category || "main") === code).length})
        </button>)}
      </div>
      <div className="catalog-completeness-filters">
        <label className="field">Información de videos
          <select value={videoFilter} onChange={(event) => setVideoFilter(event.target.value as VideoCompletenessFilter)}>
            <option value="all">Todos ({catalog.length})</option>
            <option value="none">Sin videos ({catalog.filter((exercise) => matchesVideoCompleteness(exercise, "none")).length})</option>
            <option value="missing-landscape">Falta horizontal ({catalog.filter((exercise) => matchesVideoCompleteness(exercise, "missing-landscape")).length})</option>
            <option value="missing-portrait">Falta vertical ({catalog.filter((exercise) => matchesVideoCompleteness(exercise, "missing-portrait")).length})</option>
            <option value="landscape-only">Sólo horizontal · fallback móvil ({catalog.filter((exercise) => matchesVideoCompleteness(exercise, "landscape-only")).length})</option>
            <option value="complete">Ambos formatos ({catalog.filter((exercise) => matchesVideoCompleteness(exercise, "complete")).length})</option>
          </select>
        </label>
        <label className="catalog-review-filter"><input type="checkbox" checked={onlyPending} onChange={(event) => setOnlyPending(event.target.checked)} /> Sólo revisión muscular pendiente</label>
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {notice && <p className="catalog-notice" role="status" style={{ marginBottom: "1.5rem" }}>{notice}</p>}
      {busy ? (
        <p>Cargando catálogo…</p>
      ) : (
        <div className="catalog-grid">
          {filtered.map((exercise) => (
            <article className="panel catalog-card" key={exercise.id}>
              <span className={`tiny-pill ${exercise.status}`}>{exercise.status}</span>
              <span className="tiny-pill">{sectionLabels[exercise.category || "main"]}</span>
              <button
                type="button"
                className="catalog-card-thumbnail"
                aria-label={`Editar ${exercise.name}`}
                onClick={() => openEditor(exercise)}
              >
                <ExerciseThumb exercise={exercise} showPlayBadge={exercise.videos.length > 0} fallbackIconSize={36} fallbackLabel="Sin vista previa" />
              </button>
              <h2>{exercise.name}</h2>
              {(exercise.muscleAssignment?.needsReview || !exercise.muscles.length) && <p className="catalog-review-note">Asignación muscular pendiente de revisión</p>}
              <p>{exercise.techniqueExplanation || "Técnica pendiente de documentar."}</p>
              <div>
                <span>{exercise.muscles.length} músculos</span>
                <span>{exercise.videos.length} vídeos</span>
                <span className={`catalog-video-status${hasVideoOrientation(exercise, "landscape") && !hasVideoOrientation(exercise, "portrait") ? " fallback" : ""}`}>{videoCompletenessLabel(exercise)}</span>
                {exercise.supportsWeight && <span>Peso · {exercise.weightUnit}</span>}
              </div>
              <button className="secondary-button full-width" onClick={() => openEditor(exercise)}>
                <Pencil size={15} /> Editar ficha
              </button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
