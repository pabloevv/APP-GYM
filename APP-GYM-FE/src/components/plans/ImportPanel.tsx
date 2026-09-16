import { useRef, useState } from "react";
import {
  IconArrowLeft as ArrowLeft,
  IconArrowRight as ArrowRight,
  IconCheck as Check,
  IconCircleCheck as CheckCircle2,
  IconDownload as Download,
  IconFileSpreadsheet as FileSpreadsheet,
  IconInfoCircle as Info,
  IconLoader2 as LoaderCircle,
  IconSparkles as Sparkles,
  IconUpload as UploadCloud,
  IconX as X,
} from "@tabler/icons-react";
import type { Plan, PlanCategory } from "../../types";
import { categories } from "../../lib/storage";
import { createId } from "../../lib/id";
import { createEmptyPlan } from "../../lib/planCreator";
import { RoutineCreationWizard } from "./RoutineCreationWizard";

export function ImportPanel({
  onSave,
  onBack,
  onProfile,
}: {
  onSave: (plan: Plan) => boolean | void;
  onBack: () => void;
  onProfile?: () => void;
}) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [filename, setFilename] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState<PlanCategory>("recomposition");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [mode, setMode] = useState<"wizard" | "excel" | "manual">("wizard");
  const [manualWeeks, setManualWeeks] = useState(4);
  const [manualDays, setManualDays] = useState(4);
  const inputRef = useRef<HTMLInputElement>(null);
  const operation = useRef(0);


  async function loadFile(file?: File) {
    if (!file) return;
    const version = ++operation.current;
    setError("");
    setPlan(null);
    setBusy(false);
    if (!/\.xlsx$/i.test(file.name)) {
      setError("Selecciona un archivo Excel con extensión .xlsx.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError(
        "El archivo supera el límite de 5 MB. Usa una copia de la plantilla con los datos de tu rutina.",
      );
      return;
    }
    setBusy(true);
    try {
      const { parseWorkoutWorkbook } = await import("../../lib/excel");
      const parsed = parseWorkoutWorkbook(
        await file.arrayBuffer(),
        file.name.replace(/\.xlsx$/i, "").replaceAll("_", " "),
      );
      if (operation.current !== version) return;
      parsed.sourceFile = file.name;
      setPlan(parsed);
      setFilename(file.name);
      setName(parsed.name);
      setCategory(parsed.category);
    } catch (cause) {
      if (operation.current === version)
        setError(
          cause instanceof Error
            ? cause.message
            : "No se pudo leer el archivo Excel.",
        );
    } finally {
      if (operation.current === version) setBusy(false);
    }
  }

  const training = plan?.days.filter((day) => !day.isRest).length || 0;
  return (
    <div className="import-page page-enter">
      <button className="text-button back-link" onClick={onBack}>
        <ArrowLeft size={17} /> Mis rutinas
      </button>
      <div className="page-title">
        <div>
          <div className="eyebrow">TU PLAN, A TU MANERA</div>
          <h1>Crea tu rutina<span className="heading-dot">.</span></h1>
          <p>Genera un plan con el nuevo algoritmo paso a paso, importa un Excel o crea desde cero.</p>
        </div>
      </div>
      
      <div className="import-mode-toggle" style={{ marginBottom: '1.5rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        <button 
          type="button"
          className={mode === "wizard" ? "primary-button" : "secondary-button"} 
          onClick={() => setMode("wizard")}
        >
          <Sparkles size={16} /> Generador inteligente (Paso a paso)
        </button>
        <button 
          type="button"
          className={mode === "excel" ? "primary-button" : "secondary-button"} 
          onClick={() => setMode("excel")}
        >
          <FileSpreadsheet size={16} /> Importar Excel
        </button>
        <button 
          type="button"
          className={mode === "manual" ? "primary-button" : "secondary-button"}
          onClick={() => setMode("manual")}
        >
          Crear manualmente
        </button>
      </div>

      {mode === "wizard" ? (
        <RoutineCreationWizard
          onSave={onSave}
          onCancel={onBack}
          onGoToProfile={onProfile}
        />
      ) : (
        <div className="import-layout">
        <div className="panel import-panel">
          {mode === "excel" ? (
            <>
              <div className="step-heading">
                <span className="step-badge">1</span>
                <div>
                  <h2>Sube tu archivo</h2>
                  <p>Usa bloques de ejercicio, series y repeticiones.</p>
                </div>
              </div>
              <input
                ref={inputRef}
                type="file"
                accept=".xlsx"
                className="visually-hidden"
                aria-label="Seleccionar archivo Excel"
                onChange={(event) => {
                  void loadFile(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
              <button
                className={`dropzone ${dragging ? "dragging" : ""}`}
                disabled={busy}
                onClick={() => inputRef.current?.click()}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragging(false);
                  void loadFile(event.dataTransfer.files[0]);
                }}
              >
                <span className="upload-icon">
                  {busy ? (
                    <LoaderCircle className="spin" size={29} />
                  ) : (
                    <UploadCloud size={29} />
                  )}
                </span>
                <strong>
                  {busy ? "Leyendo tu rutina…" : "Arrastra tu Excel aquí"}
                </strong>
                <span>
                  o <em>elige un archivo</em> de tu dispositivo
                </span>
                <small>.xlsx · hasta 5 MB</small>
              </button>
              {error && (
                <p role="alert" className="error-message">
                  {error}
                </p>
              )}
              {plan && (
                <div className="import-preview" aria-live="polite">
                  <div className="file-row">
                    <FileSpreadsheet size={25} />
                    <div>
                      <strong>{filename}</strong>
                      <span>Archivo leído correctamente</span>
                    </div>
                    <CheckCircle2 size={21} className="green" />
                    <button
                      className="icon-button"
                      aria-label="Quitar archivo"
                      onClick={() => {
                        setPlan(null);
                        ++operation.current;
                      }}
                    >
                      <X size={18} />
                    </button>
                  </div>
                  <div className="import-stats">
                    <div>
                      <strong>{plan.days.length}</strong>
                      <span>Días en el plan</span>
                    </div>
                    <div>
                      <strong>{training}</strong>
                      <span>Entrenamientos</span>
                    </div>
                    <div>
                      <strong>{plan.days.length - training}</strong>
                      <span>Descansos</span>
                    </div>
                  </div>
                  <div className="step-heading">
                    <span className="step-badge">2</span>
                    <div>
                      <h2>Dale un nombre</h2>
                      <p>Así aparecerá en tu biblioteca.</p>
                    </div>
                  </div>
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (name.trim())
                        onSave({
                          ...plan,
                          id: `plan-${createId()}`,
                          name: name.trim(),
                          category,
                          importedAt: new Date().toISOString(),
                        });
                    }}
                  >
                    <label className="field">
                      Nombre de la rutina
                      <input
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        required
                        maxLength={90}
                        placeholder="Ej. Mi plan de fuerza"
                      />
                    </label>
                    <label className="field">
                      Objetivo
                      <select
                        aria-label="Objetivo"
                        value={category}
                        onChange={(event) =>
                          setCategory(event.target.value as PlanCategory)
                        }
                      >
                        {categories.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <details className="import-details">
                      <summary>Vista previa y datos del archivo</summary>
                      <div className="preview-days">
                        {plan.days.slice(0, 7).map((day) => (
                          <div key={day.id}>
                            <span>Día {day.day}</span>
                            <strong>{day.type}</strong>
                            <small>
                              {day.sections.reduce(
                                (count, section) =>
                                  count + section.exercises.length,
                                0,
                              )}{" "}
                              ejercicios
                            </small>
                          </div>
                        ))}
                      </div>
                      <p>{plan.metadata.estimationNote}</p>
                      {plan.metadata.warnings.map((warning, i) => (
                        <p key={i}>
                          <Info size={14} /> {warning}
                        </p>
                      ))}
                    </details>
                    <button
                      type="submit"
                      className="primary-button full-width"
                      disabled={!name.trim()}
                    >
                      <Check size={18} /> Guardar nueva rutina
                      <ArrowRight size={18} />
                    </button>
                  </form>
                </div>
              )}
            </>
          ) : (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (name.trim()) {
                  const newPlan = createEmptyPlan(name.trim(), category, manualWeeks, manualDays);
                  onSave(newPlan);
                }
              }}
            >
              <div className="step-heading">
                <div>
                  <h2>Crea una rutina nueva</h2>
                  <p>Configura la estructura básica. Luego podrás añadir los ejercicios.</p>
                </div>
              </div>
              <label className="field">
                Nombre de la rutina
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                  maxLength={90}
                  placeholder="Ej. Mi plan de fuerza"
                />
              </label>
              <label className="field">
                Objetivo
                <select
                  aria-label="Objetivo"
                  value={category}
                  onChange={(event) =>
                    setCategory(event.target.value as PlanCategory)
                  }
                >
                  {categories.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <div style={{ display: 'flex', gap: '1rem' }}>
                <label className="field" style={{ flex: 1 }}>
                  Semanas totales
                  <input
                    type="number"
                    min="1"
                    max="52"
                    value={manualWeeks}
                    onChange={(event) => setManualWeeks(Number(event.target.value))}
                    required
                  />
                </label>
                <label className="field" style={{ flex: 1 }}>
                  Días por semana
                  <input
                    type="number"
                    min="1"
                    max="7"
                    value={manualDays}
                    onChange={(event) => setManualDays(Number(event.target.value))}
                    required
                  />
                </label>
              </div>
              
              <button
                type="submit"
                className="primary-button full-width"
                disabled={!name.trim()}
              >
                <Check size={18} /> Generar rutina vacía
                <ArrowRight size={18} />
              </button>
            </form>
          )}
        </div>
        <aside className="import-guide">
          <div className="panel">
            <span className="guide-icon">
              <FileSpreadsheet size={26} />
            </span>
            <h3>Una plantilla. Muchos objetivos.</h3>
            <p>
              Añade o elimina bloques de Ejercicio, Series y Repeticiones según tu
              rutina. Cada día puede tener una cantidad distinta de ejercicios.
              Las series no tienen un límite fijo; déjalas vacías si no se especifican.
            </p>
            <a
              className="secondary-button full-width"
              href="/Plan_Grefg_84_Dias_Ejercicios_Exactos_Series_y_Repeticiones.xlsx"
              download
            >
              <Download size={17} /> Descargar plantilla
            </a>
            <div className="template-columns">
              <span>Día</span>
              <span>Fase</span>
              <span>Tipo de Entrenamiento</span>
              <span>Ejercicio 1, 2, 3…</span>
              <span>Series</span>
              <span>Repeticiones</span>
            </div>
          </div>
          <div className="small-note">
            <Info size={19} />
            <p>
              Los vídeos y las indicaciones que no aparezcan en el Excel se
              pueden añadir después. No se completan automáticamente.
            </p>
          </div>
          <div className="small-note">
            <CheckCircle2 size={19} />
            <p>
              El archivo se procesa en tu dispositivo. La rutina resultante y
              el progreso se guardan mediante la API.
            </p>
          </div>
        </aside>
      </div>
      )}
    </div>
  );
}
