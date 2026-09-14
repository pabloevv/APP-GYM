import { useEffect, useState } from "react";
import {
  Activity,
  Calendar,
  Check,
  Clock,
  HeartPulse,
  Info,
  Plus,
  Save,
  Scale,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  createUserInjury,
  deleteUserInjury,
  fetchUserProfile,
  saveUserProfile,
  updateUserInjury,
  type FullProfileResponse,
  type MuscleOption,
  type SessionUser,
  type UserInjury,
  type UserProfile,
} from "../services/api.service";
import { Modal } from "../components/ui/Modal";

interface ProfilePageProps {
  currentUser: SessionUser;
  onNotify: (message: string) => void;
}

export function ProfilePage({ currentUser, onNotify }: ProfilePageProps) {
  const [data, setData] = useState<FullProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Formulario de perfil editable
  const [birthDate, setBirthDate] = useState("");
  const [gender, setGender] = useState<UserProfile["gender"]>("prefer_not_to_say");
  const [heightCm, setHeightCm] = useState<string>("");
  const [weight, setWeight] = useState<string>("");
  const [weightUnit, setWeightUnit] = useState<"kg" | "lb">("kg");
  const [trainingDays, setTrainingDays] = useState(3);
  const [experienceLevel, setExperienceLevel] = useState<UserProfile["experienceLevel"]>("intermediate");
  const [fitnessGoal, setFitnessGoal] = useState<UserProfile["fitnessGoal"]>("muscle");
  const [notes, setNotes] = useState("");
  const [athleticGoal, setAthleticGoal] = useState<UserProfile['athleticGoal']>('none');
  const [reduceBodyFat, setReduceBodyFat] = useState(false);
  const [availableEquipment, setAvailableEquipment] = useState<string[]>([]);
  const [sportDays, setSportDays] = useState<number[]>([]);

  // Modal para agregar/editar lesión
  const [injuryModalOpen, setInjuryModalOpen] = useState(false);
  const [editingInjuryId, setEditingInjuryId] = useState<string | null>(null);
  const [injuryMuscleId, setInjuryMuscleId] = useState<number>(0);
  const [injuryName, setInjuryName] = useState("");
  const [injurySeverity, setInjurySeverity] = useState<UserInjury["severity"]>("moderate");
  const [injuryStatus, setInjuryStatus] = useState<UserInjury["status"]>("active");
  const [injuryNotes, setInjuryNotes] = useState("");
  const [savingInjury, setSavingInjury] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetchUserProfile();
      setData(response);
      const p = response.profile;
      setBirthDate(p.birthDate || "");
      setGender(p.gender || "prefer_not_to_say");
      setHeightCm(p.heightCm != null ? String(p.heightCm) : "");
      setWeightUnit(p.weightUnit || "kg");
      if (p.weightKg != null) {
        if (p.weightUnit === "lb") {
          setWeight((p.weightKg * 2.20462).toFixed(1));
        } else {
          setWeight(String(p.weightKg));
        }
      } else {
        setWeight("");
      }
      setTrainingDays(p.trainingDaysPerWeek || 3);
      setExperienceLevel(p.experienceLevel || "intermediate");
      setFitnessGoal(p.fitnessGoal || "muscle");
      setNotes(p.notes || "");
      setAthleticGoal(p.athleticGoal || 'none');
      setReduceBodyFat(p.reduceBodyFat || false);
      setAvailableEquipment(p.availableEquipment || []);
      setSportDays(p.sportDays || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cargar los datos del perfil.");
    } finally {
      setLoading(false);
    }
  }

  // Cálculos dinámicos en tiempo real sin guardar en BD
  const calculatedAge = calculateAge(birthDate);
  const currentWeightKg = weight
    ? weightUnit === "lb"
      ? Number(weight) / 2.20462
      : Number(weight)
    : null;
  const currentHeightCm = heightCm ? Number(heightCm) : null;
  const bmiData = calculateBMI(currentWeightKg, currentHeightCm);

  async function handleSaveProfile(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setSaving(true);
    try {
      const payload: Partial<UserProfile> = {
        birthDate: birthDate.trim() || null,
        gender,
        heightCm: currentHeightCm,
        weightKg: currentWeightKg ? Number(currentWeightKg.toFixed(2)) : null,
        weightUnit,
        trainingDaysPerWeek: trainingDays,
        experienceLevel,
        fitnessGoal,
        notes: notes.trim(),
        athleticGoal, reduceBodyFat, availableEquipment, sportDays,
      };
      const updated = await saveUserProfile(payload);
      setData(updated);
      onNotify("Perfil físico y preferencias guardadas correctamente.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "No se pudo guardar el perfil.");
    } finally {
      setSaving(false);
    }
  }

  function handleOpenAddInjury() {
    setEditingInjuryId(null);
    setInjuryMuscleId(data?.muscles[0]?.id || 1);
    setInjuryName("");
    setInjurySeverity("moderate");
    setInjuryStatus("active");
    setInjuryNotes("");
    setInjuryModalOpen(true);
  }

  function handleOpenEditInjury(inj: UserInjury) {
    setEditingInjuryId(inj.id);
    setInjuryMuscleId(inj.muscleId);
    setInjuryName(inj.injuryName);
    setInjurySeverity(inj.severity);
    setInjuryStatus(inj.status);
    setInjuryNotes(inj.notes || "");
    setInjuryModalOpen(true);
  }

  async function handleSaveInjury(e: React.FormEvent) {
    e.preventDefault();
    if (!injuryName.trim()) {
      onNotify("Ingresa el nombre o descripción de la lesión.");
      return;
    }
    setSavingInjury(true);
    try {
      if (editingInjuryId) {
        const updated = await updateUserInjury(editingInjuryId, {
          muscleId: injuryMuscleId,
          injuryName: injuryName.trim(),
          severity: injurySeverity,
          status: injuryStatus,
          notes: injuryNotes.trim(),
        });
        setData((prev) =>
          prev
            ? {
                ...prev,
                injuries: prev.injuries.map((i) => (i.id === editingInjuryId ? updated : i)),
              }
            : prev,
        );
        onNotify("Lesión actualizada correctamente.");
      } else {
        const created = await createUserInjury({
          muscleId: injuryMuscleId,
          injuryName: injuryName.trim(),
          severity: injurySeverity,
          status: injuryStatus,
          notes: injuryNotes.trim(),
        });
        setData((prev) =>
          prev ? { ...prev, injuries: [created, ...prev.injuries] } : prev,
        );
        onNotify("Nueva molestia o lesión registrada.");
      }
      setInjuryModalOpen(false);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "No se pudo guardar la lesión.");
    } finally {
      setSavingInjury(false);
    }
  }

  async function handleDeleteInjury(id: string) {
    if (!confirm("¿Deseas eliminar este registro de lesión?")) return;
    try {
      await deleteUserInjury(id);
      setData((prev) =>
        prev ? { ...prev, injuries: prev.injuries.filter((i) => i.id !== id) } : prev,
      );
      onNotify("Registro de lesión eliminado.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Error al eliminar lesión.");
    }
  }

  const userInitials = currentUser.fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();

  const daysLabelMap: Record<number, string> = {
    1: "1 día · Mantenimiento mínimo",
    2: "2 días · Mantenimiento / Full Body",
    3: "3 días · Full Body recomendado",
    4: "4 días · Torso / Pierna",
    5: "5 días · Push / Pull / Legs + Torso",
    6: "6 días · Push / Pull / Legs x2",
    7: "7 días · Alto volumen / Atleta",
  };

  const goalLabels: Record<UserProfile["fitnessGoal"], { label: string; desc: string }> = {
    recomposition: { label: "Recomposición corporal", desc: "Ganar masa muscular mientras se reduce grasa." },
    muscle: { label: "Ganar músculo", desc: "Hipertrofia, volumen y ganancia de masa magra." },
    tone: { label: "Tonificar", desc: "Definición, firmeza y fortalecimiento muscular general." },
    "weight-loss": { label: "Adelgazar", desc: "Déficit calórico, gasto energético y reducción de peso." },
    home: { label: "Entrenar en casa", desc: "Rutinas adaptadas para realizar en el hogar sin necesidad de gimnasio." },
    strength: { label: "Fuerza máxima", desc: "Aumentar marcas y fuerza en levantamientos básicos." },
    rehab: { label: "Readaptación / Lesiones", desc: "Recuperación funcional y fortalecimiento post-lesión." },
  };

  if (loading) {
    return (
      <div className="page-enter">
        <div className="panel profile-loading">
          <HeartPulse className="spin-slow" size={32} />
          <p>Cargando información del perfil...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="page-enter profile-page">
      {/* Header del Perfil */}
      <div className="page-title profile-header-title">
        <div>
          <div className="eyebrow">TU PERFIL FÍSICO Y PREFERENCIAS</div>
          <h1>
            Mi Espacio Personal<span className="heading-dot">.</span>
          </h1>
          <p>Tus datos biométricos, disponibilidad semanal y lesiones para adaptar tus rutinas.</p>
        </div>
        <button
          type="button"
          className="primary-button profile-save-top-btn"
          disabled={saving}
          onClick={() => handleSaveProfile()}
        >
          {saving ? <HeartPulse className="spin" size={17} /> : <Save size={17} />}
          <span>{saving ? "Guardando..." : "Guardar cambios"}</span>
        </button>
      </div>

      {error && (
        <div className="storage-error" role="alert">
          <Info size={18} />
          <p>{error}</p>
        </div>
      )}

      {/* Banner de Usuario */}
      <div className="panel profile-user-card">
        <div className="profile-avatar-big">{userInitials}</div>
        <div className="profile-user-info">
          <h2>{currentUser.fullName}</h2>
          <p className="profile-username">@{currentUser.username}</p>
          <div className="profile-badges">
            <span className="pill hero-pill">
              <span /> {currentUser.role === "admin" ? "Administrador" : "Atleta"}
            </span>
            {calculatedAge !== null && (
              <span className="profile-stat-tag">
                <Calendar size={13} /> {calculatedAge} años (calculada)
              </span>
            )}
            {bmiData && (
              <span className="profile-stat-tag" style={{ borderColor: bmiData.color }}>
                <Activity size={13} style={{ color: bmiData.color }} /> IMC: {bmiData.bmi} ({bmiData.category})
              </span>
            )}
          </div>
        </div>
      </div>

      <form onSubmit={handleSaveProfile} className="profile-form-grid">
        {/* BLOQUE 1: DATOS BIOMÉTRICOS & FÍSICOS */}
        <section className="panel profile-section">
          <div className="card-heading">
            <div>
              <h3>Datos Biométricos</h3>
              <p className="section-subtext">Base física para cálculos de volumen, esfuerzo y edad.</p>
            </div>
            <Scale size={22} className="accent-icon" />
          </div>

          <div className="form-fields-grid">
            {/* Fecha de nacimiento y edad calculada */}
            <div className="form-field">
              <label htmlFor="birthDate">Fecha de nacimiento</label>
              <input
                id="birthDate"
                type="date"
                className="text-input"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
              />
              <span className="field-hint">
                {calculatedAge !== null ? (
                  <strong style={{ color: "var(--green)" }}>
                    ✓ Edad calculada automáticamente: {calculatedAge} años
                  </strong>
                ) : (
                  "La edad se calcula automáticamente a partir de tu fecha."
                )}
              </span>
            </div>

            {/* Género */}
            <div className="form-field">
              <label htmlFor="gender">Sexo biológico / Género</label>
              <select
                id="gender"
                className="select-input"
                value={gender || "prefer_not_to_say"}
                onChange={(e) => setGender(e.target.value as UserProfile["gender"])}
              >
                <option value="male">Hombre / Masculino</option>
                <option value="female">Mujer / Femenino</option>
                <option value="other">Otro</option>
                <option value="prefer_not_to_say">Prefiero no especificar</option>
              </select>
              <span className="field-hint">Utilizado para fórmulas de metabolismo basal y fuerza.</span>
            </div>

            {/* Estatura */}
            <div className="form-field">
              <label htmlFor="heightCm">Estatura (cm)</label>
              <div className="input-with-unit">
                <input
                  id="heightCm"
                  type="number"
                  step="0.5"
                  min="50"
                  max="250"
                  placeholder="Ej: 175"
                  className="text-input"
                  value={heightCm}
                  onChange={(e) => setHeightCm(e.target.value)}
                />
                <span className="unit-label">cm</span>
              </div>
              <span className="field-hint">Ingresa tu altura en centímetros.</span>
            </div>

            {/* Peso actual y selector de unidad */}
            <div className="form-field">
              <label htmlFor="weight">Peso actual</label>
              <div className="input-with-unit">
                <input
                  id="weight"
                  type="number"
                  step="0.1"
                  min="20"
                  max="500"
                  placeholder={weightUnit === "kg" ? "Ej: 75.5" : "Ej: 165"}
                  className="text-input"
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                />
                <div className="unit-toggle">
                  <button
                    type="button"
                    className={`unit-btn ${weightUnit === "kg" ? "active" : ""}`}
                    onClick={() => {
                      if (weightUnit !== "kg" && weight) {
                        setWeight((Number(weight) / 2.20462).toFixed(1));
                      }
                      setWeightUnit("kg");
                    }}
                  >
                    kg
                  </button>
                  <button
                    type="button"
                    className={`unit-btn ${weightUnit === "lb" ? "active" : ""}`}
                    onClick={() => {
                      if (weightUnit !== "lb" && weight) {
                        setWeight((Number(weight) * 2.20462).toFixed(1));
                      }
                      setWeightUnit("lb");
                    }}
                  >
                    lb
                  </button>
                </div>
              </div>
              <span className="field-hint">Se registrará en tu historial al guardar si hay cambios.</span>
            </div>
          </div>

          {/* Tarjeta interactiva de IMC en tiempo real */}
          {bmiData && (
            <div className="bmi-card" style={{ borderColor: `${bmiData.color}40` }}>
              <div className="bmi-header">
                <div>
                  <span className="bmi-title">Índice de Masa Corporal (IMC)</span>
                  <span className="bmi-computed-tag">Calculado en vivo</span>
                </div>
                <strong className="bmi-value" style={{ color: bmiData.color }}>
                  {bmiData.bmi}
                </strong>
              </div>
              <p className="bmi-desc">
                Clasificación estimada: <strong style={{ color: bmiData.color }}>{bmiData.category}</strong>
              </p>
              <div className="bmi-scale">
                <div className={`bmi-segment ${bmiData.bmi < 18.5 ? "active" : ""}`}>Bajo</div>
                <div className={`bmi-segment ${bmiData.bmi >= 18.5 && bmiData.bmi < 25 ? "active" : ""}`}>Normal</div>
                <div className={`bmi-segment ${bmiData.bmi >= 25 && bmiData.bmi < 30 ? "active" : ""}`}>Sobrepeso</div>
                <div className={`bmi-segment ${bmiData.bmi >= 30 ? "active" : ""}`}>Obesidad</div>
              </div>
            </div>
          )}
        </section>

        {/* BLOQUE 2: DISPONIBILIDAD & FRECUENCIA SEMANAL */}
        <section className="panel profile-section">
          <div className="card-heading">
            <div>
              <h3>Disponibilidad y Frecuencia Semanal</h3>
              <p className="section-subtext">¿Cuántos días por semana puedes ir al gym o entrenar?</p>
            </div>
            <Clock size={22} className="accent-icon" />
          </div>

          {/* Selector interactivo de días por semana */}
          <div className="days-selector-container">
            <label className="field-label">Días de entrenamiento por semana:</label>
            <div className="days-btn-group">
              {[1, 2, 3, 4, 5, 6, 7].map((num) => (
                <button
                  key={num}
                  type="button"
                  className={`day-pick-btn ${trainingDays === num ? "selected" : ""}`}
                  onClick={() => setTrainingDays(num)}
                >
                  <span className="day-number">{num}</span>
                  <span className="day-text">{num === 1 ? "día" : "días"}</span>
                </button>
              ))}
            </div>
            <div className="days-recommendation-box">
              <Sparkles size={16} />
              <span>{daysLabelMap[trainingDays]}</span>
            </div>
          </div>

          <div className="form-fields-grid mt-4">
            {/* Nivel de experiencia */}
            <div className="form-field">
              <label htmlFor="experience">Nivel de experiencia</label>
              <select
                id="experience"
                className="select-input"
                value={experienceLevel}
                onChange={(e) => setExperienceLevel(e.target.value as UserProfile["experienceLevel"])}
              >
                <option value="beginner">Principiante (Menos de 1 año)</option>
                <option value="intermediate">Intermedio (1 a 3 años de entrenamiento)</option>
                <option value="advanced">Avanzado (Más de 3 años con sobrecarga progresiva)</option>
              </select>
            </div>

            {/* Objetivo principal */}
            <div className="form-field">
              <label htmlFor="fitnessGoal">Objetivo principal</label>
              <select
                id="fitnessGoal"
                className="select-input"
                value={fitnessGoal}
                onChange={(e) => setFitnessGoal(e.target.value as UserProfile["fitnessGoal"])}
              >
                {Object.entries(goalLabels).map(([key, val]) => (
                  <option key={key} value={key}>
                    {val.label} — {val.desc}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        <section className="panel profile-section full-width">
          <h2>Deporte y equipo disponible</h2>
          <div className="form-fields-grid mt-4">
            <div className="form-field">
              <label htmlFor="athletic-goal">Objetivo deportivo adicional</label>
              <select id="athletic-goal" className="select-input" value={athleticGoal} onChange={(event) => setAthleticGoal(event.target.value as UserProfile['athleticGoal'])}>
                <option value="none">Sin deporte específico</option><option value="volleyball">Atletismo para voleibol</option>
              </select>
            </div>
            <label><input type="checkbox" checked={reduceBodyFat} onChange={(event) => setReduceBodyFat(event.target.checked)} /> Incluir reducción de grasa como objetivo</label>
          </div>
          <fieldset className="mt-4"><legend>Equipo que puedes usar</legend>
            <div className="form-fields-grid">
              {Object.entries({ dumbbells: 'Mancuernas', bands: 'Bandas', 'leg-press': 'Prensa de piernas', 'chest-press': 'Press de pecho', 'cable-row': 'Remo en polea', 'lat-pulldown': 'Jalón al pecho', 'leg-curl': 'Curl femoral', bike: 'Bicicleta estática', court: 'Cancha o espacio despejado' }).map(([key, label]) => (
                <label key={key}><input type="checkbox" checked={availableEquipment.includes(key)} onChange={(event) => setAvailableEquipment(event.target.checked ? [...availableEquipment, key] : availableEquipment.filter((item) => item !== key))} /> {label}</label>
              ))}
            </div>
          </fieldset>
          <fieldset className="mt-4"><legend>Días de práctica deportiva o partidos</legend>
            <div className="form-fields-grid">
              {['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'].map((label, index) => (
                <label key={label}><input type="checkbox" checked={sportDays.includes(index + 1)} onChange={(event) => setSportDays(event.target.checked ? [...sportDays, index + 1] : sportDays.filter((day) => day !== index + 1))} /> {label}</label>
              ))}
            </div>
          </fieldset>
        </section>

        {/* BLOQUE 3: LESIONES Y LIMITACIONES FÍSICAS */}
        <section className="panel profile-section full-width">
          <div className="card-heading">
            <div>
              <h3>Lesiones y Limitaciones Físicas</h3>
              <p className="section-subtext">
                El sistema excluirá o adaptará ejercicios según las articulaciones y músculos comprometidos.
              </p>
            </div>
            <button
              type="button"
              className="secondary-button"
              onClick={handleOpenAddInjury}
            >
              <Plus size={16} /> Registrar lesión
            </button>
          </div>

          {data && data.injuries.length > 0 ? (
            <div className="injuries-grid">
              {data.injuries.map((inj) => (
                <div
                  key={inj.id}
                  className={`injury-card ${inj.status === "active" ? "active-injury" : "resolved-injury"}`}
                >
                  <div className="injury-card-top">
                    <div className="injury-muscle-badge">
                      <ShieldAlert size={15} />
                      <strong>{inj.muscleName}</strong>
                    </div>
                    <div className="injury-tags">
                      <span className={`status-pill pill-${inj.status}`}>
                        {inj.status === "active"
                          ? "Activa"
                          : inj.status === "recovering"
                          ? "En recuperación"
                          : "Superada"}
                      </span>
                      <span className={`severity-pill severity-${inj.severity}`}>
                        {inj.severity === "mild"
                          ? "Leve"
                          : inj.severity === "moderate"
                          ? "Moderada"
                          : "Severa"}
                      </span>
                    </div>
                  </div>

                  <h4 className="injury-card-title">{inj.injuryName}</h4>

                  {inj.notes && <p className="injury-card-notes">{inj.notes}</p>}

                  <div className="injury-card-actions">
                    <button
                      type="button"
                      className="text-link-btn"
                      onClick={() => handleOpenEditInjury(inj)}
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      className="icon-delete-btn"
                      title="Eliminar lesión"
                      onClick={() => handleDeleteInjury(inj.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-injuries-box">
              <Check size={28} style={{ color: "var(--green)" }} />
              <div>
                <strong>Sin lesiones registradas</strong>
                <p>No tienes limitaciones registradas actualmente. Todas las rutinas están disponibles al 100%.</p>
              </div>
            </div>
          )}
        </section>

        {/* BLOQUE 4: NOTAS Y OBSERVACIONES GENERALES */}
        <section className="panel profile-section full-width">
          <div className="card-heading">
            <div>
              <h3>Notas Adicionales y Preferencias</h3>
              <p className="section-subtext">Cualquier indicación especial para tus futuras rutinas.</p>
            </div>
          </div>
          <div className="form-field">
            <textarea
              className="text-input profile-textarea"
              rows={3}
              placeholder="Ej: Prefiero ejercicios con mancuernas antes que barras; tengo molestia leve al hacer sentadilla muy profunda..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </section>

        {/* Botón de Guardado al Final */}
        <div className="profile-bottom-actions">
          <button
            type="submit"
            className="primary-button full-width-mobile"
            disabled={saving}
          >
            {saving ? <HeartPulse className="spin" size={18} /> : <Save size={18} />}
            <span>{saving ? "Guardando cambios..." : "Guardar toda la información"}</span>
          </button>
        </div>
      </form>

      {/* Modal para Agregar/Editar Lesión */}
      {injuryModalOpen && (
        <Modal
          title={editingInjuryId ? "Editar lesión o molestia" : "Registrar nueva lesión o molestia"}
          onClose={() => setInjuryModalOpen(false)}
        >
          <form onSubmit={handleSaveInjury} className="injury-modal-form">
            <div className="form-field">
              <label htmlFor="modalMuscle">Zona o grupo muscular afectado</label>
              <select
                id="modalMuscle"
                className="select-input"
                value={injuryMuscleId}
                onChange={(e) => setInjuryMuscleId(Number(e.target.value))}
                required
              >
                {(data?.muscles || []).map((m: MuscleOption) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName}
                  </option>
                ))}
              </select>
              <span className="field-hint">Se asociará a los ejercicios que impliquen este músculo.</span>
            </div>

            <div className="form-field">
              <label htmlFor="modalName">Nombre de la molestia o diagnóstico</label>
              <input
                id="modalName"
                type="text"
                className="text-input"
                placeholder="Ej: Tendinitis del manguito rotador, dolor lumbar..."
                value={injuryName}
                onChange={(e) => setInjuryName(e.target.value)}
                required
              />
            </div>

            <div className="form-row-2">
              <div className="form-field">
                <label htmlFor="modalSeverity">Gravedad / Severidad</label>
                <select
                  id="modalSeverity"
                  className="select-input"
                  value={injurySeverity}
                  onChange={(e) => setInjurySeverity(e.target.value as UserInjury["severity"])}
                >
                  <option value="mild">Leve (Molestia tolerable, reducir carga)</option>
                  <option value="moderate">Moderada (Evitar ejercicios de impacto directo)</option>
                  <option value="severe">Severa (Contraindicación total en la zona)</option>
                </select>
              </div>

              <div className="form-field">
                <label htmlFor="modalStatus">Estado actual</label>
                <select
                  id="modalStatus"
                  className="select-input"
                  value={injuryStatus}
                  onChange={(e) => setInjuryStatus(e.target.value as UserInjury["status"])}
                >
                  <option value="active">Activa (Vigente hoy)</option>
                  <option value="recovering">En recuperación (Fase de rehabilitación)</option>
                  <option value="healed">Superada / Curada (Solo historial)</option>
                </select>
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="modalNotes">Notas o movimientos dolorosos específicos</label>
              <textarea
                id="modalNotes"
                className="text-input"
                rows={2}
                placeholder="Ej: Duele principalmente en elevaciones laterales y press tras nuca."
                value={injuryNotes}
                onChange={(e) => setInjuryNotes(e.target.value)}
              />
            </div>

            <div className="modal-actions-bar">
              <button
                type="button"
                className="secondary-button"
                onClick={() => setInjuryModalOpen(false)}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="primary-button"
                disabled={savingInjury}
              >
                {savingInjury ? "Guardando..." : "Guardar lesión"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

// Funciones utilitarias para cálculos en vivo
function calculateAge(birthDateStr: string | null | undefined): number | null {
  if (!birthDateStr) return null;
  const parts = birthDateStr.split("-").map(Number);
  if (parts.length !== 3 || isNaN(parts[0]) || isNaN(parts[1]) || isNaN(parts[2])) return null;
  const [year, month, day] = parts;
  const today = new Date();
  let age = today.getFullYear() - year;
  const currentMonth = today.getMonth() + 1;
  const currentDay = today.getDate();
  if (currentMonth < month || (currentMonth === month && currentDay < day)) {
    age--;
  }
  return age >= 0 && age <= 130 ? age : null;
}

function calculateBMI(
  weightKg: number | null,
  heightCm: number | null,
): { bmi: number; category: string; color: string } | null {
  if (!weightKg || !heightCm || heightCm <= 40 || weightKg <= 10) return null;
  const heightM = heightCm / 100;
  const rawBmi = weightKg / (heightM * heightM);
  if (!Number.isFinite(rawBmi) || rawBmi < 8 || rawBmi > 90) return null;
  const bmi = Number(rawBmi.toFixed(1));

  let category = "Normal / Saludable";
  let color = "#bbf57a";

  if (bmi < 18.5) {
    category = "Bajo peso";
    color = "#82caff";
  } else if (bmi >= 25 && bmi < 30) {
    category = "Sobrepeso";
    color = "#ffd166";
  } else if (bmi >= 30) {
    category = "Obesidad";
    color = "#ff6b6b";
  }

  return { bmi, category, color };
}
