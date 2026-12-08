import { useEffect, useState } from "react";
import { fetchUsers, updateUserAccess, type ManagedUser } from "../services/api.service";
import { AdminUserTraining } from '../components/training/AdminUserTraining';
import { trainingDate, trainingStatusLabels } from '../lib/admin-training';
import "./admin-management.css";

export function AdminManagementPage({ currentUserId }: { currentUserId: string }) {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [trainingFilter, setTrainingFilter] = useState('all');
  const [expandedUserId, setExpandedUserId] = useState('');
  const [refreshVersion, setRefreshVersion] = useState(0);

  async function refresh() {
    setLoading(true);
    setError("");
    try { setUsers(await fetchUsers()); setRefreshVersion((version) => version + 1); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron cargar los usuarios."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void refresh(); }, []);

  async function change(user: ManagedUser, changes: { role?: ManagedUser["role"]; isActive?: boolean }) {
    setBusy(user.id);
    setError("");
    setNotice("");
    try {
      const saved = await updateUserAccess(user.id, { role: user.role, isActive: user.isActive, ...changes });
      setUsers((previous) => previous.map((item) => item.id === saved.id ? { ...item, ...saved, training: item.training } : item));
      setNotice(`Acceso actualizado para ${saved.username}.`);
      if (saved.id === currentUserId && (saved.role !== user.role || !saved.isActive)) window.location.reload();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo actualizar el usuario."); }
    finally { setBusy(""); }
  }

  const visible = users.filter((user) =>
    `${user.fullName} ${user.username}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()) &&
    (filter === "all" || (filter === "active" ? user.isActive : !user.isActive)) &&
    (trainingFilter === 'all' || user.training.status === trainingFilter),
  );
  return (
    <section className="user-management" aria-labelledby="management-title">
      <div className="management-heading">
        <div><div className="eyebrow">ADMINISTRACIÓN</div><h1 id="management-title">Gestión de usuarios</h1></div>
        <button className="secondary-button" disabled={loading || Boolean(busy)} onClick={() => void refresh()}>Actualizar</button>
      </div>
      <p>Solo las personas en la whitelist pueden ingresar. Quitar el acceso conserva sus rutinas y cierra sus sesiones.</p>
      <div className="management-summary">
        <span><strong>{users.length}</strong> usuarios</span>
        <span><strong>{users.filter((user) => user.isActive).length}</strong> en whitelist</span>
        <span><strong>{users.filter((user) => !user.isActive).length}</strong> sin acceso</span>
        <span><strong>{users.filter((user) => user.role === 'user' && user.training.routineCount > 0).length}</strong> usuarios con rutinas</span>
        <span><strong>{users.filter((user) => user.role === 'user' && user.training.status === 'no-routines').length}</strong> usuarios sin rutinas</span>
      </div>
      <div className="management-filters">
        <label className="field">Buscar usuario<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nombre o usuario" /></label>
        <label className="field">Acceso<select value={filter} onChange={(event) => setFilter(event.target.value)}>
          <option value="all">Todos</option><option value="pending">Pendientes / sin acceso</option><option value="active">En whitelist</option>
        </select></label>
        <label className="field">Seguimiento<select aria-label="Seguimiento" value={trainingFilter} onChange={(event) => setTrainingFilter(event.target.value)}>
          <option value="all">Todos los avances</option>
          {Object.entries(trainingStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {loading ? <p role="status">Cargando usuarios…</p> : <div className="management-list">
        {!visible.length && <p>No hay usuarios para este filtro.</p>}
        {visible.map((user) => <article className="management-user" key={user.id}>
          <div className="management-identity"><h2>{user.fullName}</h2><p>@{user.username}{user.id === currentUserId ? " · Tú" : ""}</p><small>Registro: {new Date(user.createdAt).toLocaleDateString("es-CR")}</small></div>
          <span className={`management-status ${user.isActive ? "approved" : "pending"}`}>{user.isActive ? "En whitelist" : "Pendiente / sin acceso"}</span>
          <label className="field">Rol de {user.username}<select aria-label={`Rol de ${user.username}`} value={user.role} disabled={Boolean(busy)} onChange={(event) => void change(user, { role: event.target.value as ManagedUser["role"] })}>
            <option value="user">USER</option><option value="admin">ADMIN</option>
          </select></label>
          <button className={user.isActive ? "secondary-button" : "primary-button"} disabled={Boolean(busy)} onClick={() => void change(user, { isActive: !user.isActive })}>
            {busy === user.id ? "Guardando…" : user.isActive ? "Quitar de whitelist" : "Aprobar y agregar"}
          </button>
          <div className="management-training-summary">
            <div>{user.training.status !== 'unavailable' && <strong>{user.training.routineCount} rutinas guardadas</strong>}<span className={`management-status training-${user.training.status}`}>{trainingStatusLabels[user.training.status]}</span></div>
            {user.training.status !== 'unavailable' && <>
              <p>Rutina activa: {user.training.activeRoutineName || 'Ninguna'}</p>
              <p>{user.training.completedDays} de {user.training.trainingDays} entrenamientos completados · {user.training.inProgressDays} en progreso</p>
              {user.training.trainingDays > 0 && <progress max={user.training.trainingDays} value={user.training.completedDays} aria-label={`Avance de ${user.username}`} />}
              <small>Última actividad: {trainingDate(user.training.lastActivityAt)}</small>
            </>}
            <button className="secondary-button" aria-expanded={expandedUserId === user.id} aria-controls={`training-${user.id}`}
              onClick={() => setExpandedUserId((previous) => previous === user.id ? '' : user.id)}>
              {expandedUserId === user.id ? 'Ocultar seguimiento' : 'Ver rutinas y avance'}
            </button>
          </div>
          {expandedUserId === user.id && <AdminUserTraining key={`${user.id}:${refreshVersion}`} userId={user.id} username={user.username}
            onAssigned={() => { setNotice(`Rutina asignada a @${user.username}.`); void refresh(); }} />}
        </article>)}
      </div>}
    </section>
  );
}
