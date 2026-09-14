import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowLeft, Pencil, Plus, RefreshCw, Save, Search, Trash2 } from "lucide-react";
import type { CatalogExercise, ExerciseVideo, MuscleFocus, MuscleGroup, SectionId } from "../../types";
import { createCatalogExercise, fetchAdminCatalog, syncDriveVideos, updateCatalogExercise } from "../../services/api.service";
import { createId } from "../../lib/id";
import { muscleLabels } from "../training/MuscleMap";
import { ExerciseThumb } from "./ExerciseThumb";
import { inferMuscleAssignment, CLASSIFIER_VERSION } from "../../lib/anatomy/muscle-inference";
import { anatomicalMuscles, regionsForGroup } from "../../lib/anatomy/muscle-catalog";
import { classifyExerciseSection, sectionLabels } from "../../lib/anatomy/exercise-sections";

const muscleCodes = Object.keys(muscleLabels) as MuscleGroup[];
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
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [onlyPending, setOnlyPending] = useState(false);
  const [category, setCategory] = useState<SectionId | "all">("all");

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
      (!value || exercise.name.toLocaleLowerCase("es").includes(value) || exercise.aliases.some((alias) => alias.toLocaleLowerCase("es").includes(value)) || exercise.muscles.some((code) => muscleLabels[code].toLocaleLowerCase("es").includes(value))));
  }, [catalog, search, onlyPending, category]);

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

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const saved = editing.id ? await updateCatalogExercise(editing.id, editing) : await createCatalogExercise(editing);
      setCatalog((current) => [...current.filter(({ id }) => id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name, "es")));
      setEditing(saved);
      setNotice("Ejercicio guardado en el catálogo.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo guardar el ejercicio.");
    } finally { setBusy(false); }
  }

  if (editing) return (
    <div className="page-enter catalog-admin">
      <div className="page-title"><div><div className="eyebrow">CATÁLOGO PRIVADO</div><h1>{editing.id ? "Editar ejercicio" : "Nuevo ejercicio"}</h1><p>Técnica, anatomía, recomendaciones y vídeos en una sola ficha.</p></div><button className="text-button" onClick={() => setEditing(null)}><ArrowLeft size={16} /> Volver al catálogo</button></div>
      <form className="catalog-form panel" onSubmit={save}>
        <div className="form-grid">
          <label className="field">Nombre canónico<input required maxLength={180} value={editing.name} onChange={(event) => updateName(event.target.value)} /></label>
          <label className="field">Sección del ejercicio<select value={editing.category || "main"} onChange={(event) => setEditing({ ...editing, category: event.target.value as SectionId, categorySource: "manual", preparation: {} })}>
            {Object.entries(sectionLabels).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select></label>
          <label className="field">Estado<select value={editing.status} onChange={(event) => setEditing({ ...editing, status: event.target.value as CatalogExercise["status"] })}><option value="active">Activo</option><option value="draft">Borrador</option><option value="archived">Archivado</option></select></label>
          <label className="field">Duración estimada (min)<input type="number" min="1" max="240" value={editing.estimatedMinutes} onChange={(event) => setEditing({ ...editing, estimatedMinutes: Number(event.target.value) })} /></label>
          <label className="field catalog-weight-toggle"><span><input type="checkbox" checked={editing.supportsWeight} onChange={(event) => setEditing({ ...editing, supportsWeight: event.target.checked })} /> Permite registrar peso</span>{editing.supportsWeight && <select aria-label="Unidad de peso" value={editing.weightUnit} onChange={(event) => setEditing({ ...editing, weightUnit: event.target.value as "kg" | "lb" })}><option value="kg">kg</option><option value="lb">lb</option></select>}</label>
        </div>
        <label className="field">Alias (uno por línea)<textarea rows={3} value={editing.aliases.join("\n")} onChange={(event) => setEditing({ ...editing, aliases: event.target.value.split("\n") })} placeholder={"Press banca\nBench press"} /></label>
        <label className="field">Material, separado por comas<input value={editing.material.join(", ")} onChange={(event) => setEditing({ ...editing, material: event.target.value.split(",").map((item) => item.trim()).filter(Boolean) })} placeholder="Banco, Mancuernas" /></label>
        <label className="field">Explicación de técnica<textarea rows={4} value={editing.techniqueExplanation} onChange={(event) => setEditing({ ...editing, techniqueExplanation: event.target.value })} placeholder="Describe la postura, el recorrido y la respiración…" /></label>
        <div className="form-grid">
          <label className="field">Paso a paso (un paso por línea)<textarea rows={6} value={editing.techniqueSteps.join("\n")} onChange={(event) => setEditing({ ...editing, techniqueSteps: event.target.value.split("\n").map((item) => item.trim()).filter(Boolean) })} /></label>
          <label className="field">Recomendaciones (una por línea)<textarea rows={6} value={editing.recommendations.join("\n")} onChange={(event) => setEditing({ ...editing, recommendations: event.target.value.split("\n").map((item) => item.trim()).filter(Boolean) })} placeholder={'Poner banca en 45° para mejor técnica'} /></label>
        </div>
        <section className="catalog-classification" aria-label="Asignación muscular">
          <p role="status">{editing.muscleAssignment?.source === "manual" ? "Selección manual. Se conserva al reutilizar este ejercicio." : editing.muscleAssignment?.needsReview ? "Revisar músculos: nombre ambiguo o sin coincidencia suficiente. Selecciona y confirma, o guarda como borrador." : "Músculos sugeridos automáticamente según el movimiento."}</p>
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
        <section className="catalog-videos"><header><div><h3>Vídeos</h3><p>Una fila por formato y ángulo. El reproductor elegirá vertical u horizontal automáticamente.</p></div><button type="button" className="secondary-button" onClick={() => setEditing({ ...editing, videos: [...editing.videos, { id: createId(), label: "Frontal", orientation: "landscape", url: "" }] })}><Plus size={16} /> Añadir vídeo</button></header>{editing.videos.map((video) => <div className="catalog-video-row" key={video.id}><select aria-label="Formato" value={video.orientation} onChange={(event) => updateVideo(video.id, { orientation: event.target.value as ExerciseVideo["orientation"] })}><option value="landscape">Horizontal</option><option value="portrait">Vertical</option></select><input aria-label="Ángulo" value={video.label} onChange={(event) => updateVideo(video.id, { label: event.target.value })} placeholder="Frontal" /><input aria-label="Enlace del vídeo" type="url" value={video.url} onChange={(event) => updateVideo(video.id, { url: event.target.value })} placeholder="https://drive.google.com/file/d/…/preview" /><button type="button" className="icon-button danger-text" aria-label="Quitar vídeo" onClick={() => setEditing({ ...editing, videos: editing.videos.filter(({ id }) => id !== video.id) })}><Trash2 size={16} /></button></div>)}</section>
        {error && <p className="auth-error" role="alert">{error}</p>}{notice && <p className="catalog-notice" role="status">{notice}</p>}
        <div className="catalog-form-actions"><button type="button" className="secondary-button" onClick={() => setEditing(null)}>Cancelar</button><button className="primary-button" disabled={busy || !editing.name.trim()}><Save size={17} /> {busy ? "Guardando…" : "Guardar ejercicio"}</button></div>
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
          <button className="primary-button" onClick={() => setEditing(emptyExercise())}>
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
      <label className="catalog-review-filter"><input type="checkbox" checked={onlyPending} onChange={(event) => setOnlyPending(event.target.checked)} /> Solo pendientes de revisión muscular</label>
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
                onClick={() => setEditing(structuredClone(exercise))}
              >
                <ExerciseThumb exercise={exercise} showPlayBadge={exercise.videos.length > 0} fallbackIconSize={36} fallbackLabel="Sin vista previa" />
              </button>
              <h2>{exercise.name}</h2>
              {(exercise.muscleAssignment?.needsReview || !exercise.muscles.length) && <p className="catalog-review-note">Asignación muscular pendiente de revisión</p>}
              <p>{exercise.techniqueExplanation || "Técnica pendiente de documentar."}</p>
              <div>
                <span>{exercise.muscles.length} músculos</span>
                <span>{exercise.videos.length} vídeos</span>
                {exercise.supportsWeight && <span>Peso · {exercise.weightUnit}</span>}
              </div>
              <button className="secondary-button full-width" onClick={() => setEditing(structuredClone(exercise))}>
                <Pencil size={15} /> Editar ficha
              </button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
