import { useState, type FormEvent } from "react";
import { Activity, LockKeyhole, UserRound } from "lucide-react";
import type { AuthStatus, SessionUser } from "../lib/api";
import { login, setupAdmin } from "../lib/api";

export function AuthScreen({ status, onAuthenticated }: { status: AuthStatus; onAuthenticated: (user: SessionUser) => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const values = new FormData(event.currentTarget);
    try {
      const result = status.setupRequired
        ? await setupAdmin({
            fullName: String(values.get("fullName") || ""),
            username: String(values.get("username") || ""),
            password: String(values.get("password") || ""),
            setupToken: String(values.get("setupToken") || ""),
          })
        : await login({
            username: String(values.get("username") || ""),
            password: String(values.get("password") || ""),
          });
      onAuthenticated(result.user);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo iniciar sesión.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <span className="brand-symbol"><Activity size={28} strokeWidth={2.8} /></span>
        <div className="eyebrow">PULSO TRAINING</div>
        <h1>{status.setupRequired ? "Crea tu acceso inicial" : "Bienvenido de nuevo"}</h1>
        <p>{status.setupRequired ? "Este primer acceso configura la cuenta privada de administración." : "Entra para continuar tu entrenamiento."}</p>
        <form onSubmit={submit}>
          {status.setupRequired && (
            <label className="field">Nombre completo
              <span><UserRound size={17} /><input name="fullName" defaultValue="Pablo Valenciano" required autoComplete="name" /></span>
            </label>
          )}
          <label className="field">Usuario
            <span><UserRound size={17} /><input name="username" defaultValue={status.setupRequired ? "pabloe2v" : ""} placeholder="pabloe2v" required minLength={3} maxLength={50} autoComplete="username" /></span>
          </label>
          <label className="field">Contraseña
            <span><LockKeyhole size={17} /><input name="password" type="password" required minLength={12} autoComplete={status.setupRequired ? "new-password" : "current-password"} /></span>
            {status.setupRequired && <small>Mínimo 12 caracteres (incluye mayúscula, minúscula y número).</small>}
          </label>
          {status.setupRequired && status.requiresSetupToken && (
            <label className="field">Código de configuración
              <span><LockKeyhole size={17} /><input name="setupToken" type="password" required autoComplete="off" /></span>
              <small>Es el valor privado de ADMIN_SETUP_TOKEN configurado en el servidor.</small>
            </label>
          )}
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="primary-button full-width" disabled={busy}>
            {busy ? "Comprobando…" : status.setupRequired ? "Crear cuenta de Pablo" : "Iniciar sesión"}
          </button>
        </form>
      </section>
    </main>
  );
}
