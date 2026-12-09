import { useState, type FormEvent } from "react";
import { Activity, LockKeyhole, UserRound } from "lucide-react";
import type { AuthStatus, SessionUser } from "../../services/api.service";
import { login, register, setupAdmin } from "../../services/api.service";

export function AuthScreen({ status, onAuthenticated, loginOnly = false }: { status: AuthStatus; onAuthenticated: (user: SessionUser) => void | Promise<void>; loginOnly?: boolean }) {
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"register" | "login">(loginOnly ? 'login' : 'register');
  const creating = mode === "register";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const values = new FormData(event.currentTarget);
    try {
      if (creating && values.get("password") !== values.get("confirmPassword")) {
        throw new Error("Las contraseñas no coinciden.");
      }
      const result = creating
        ? await (status.setupRequired ? setupAdmin : register)({
            fullName: String(values.get("fullName") || ""),
            username: String(values.get("username") || ""),
            password: String(values.get("password") || ""),
            setupToken: String(values.get("setupToken") || ""),
          })
        : await login({
            username: String(values.get("username") || ""),
            password: String(values.get("password") || ""),
          });
      if ("pendingApproval" in result) {
        setNotice("Cuenta creada. Un administrador debe agregarte a la whitelist antes de que puedas ingresar.");
        setMode("login");
      } else {
        await onAuthenticated(result.user);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo completar el acceso.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <span className="brand-symbol"><Activity size={28} strokeWidth={2.8} /></span>
        <div className="eyebrow">PULSO TRAINING</div>
        <h1>{creating ? "Crea tu cuenta" : "Bienvenido de nuevo"}</h1>
        <p>{creating ? "Crea tu cuenta y espera la aprobación de un administrador para acceder." : "Entra para continuar tu entrenamiento."}</p>
        {notice && <p role="status">{notice}</p>}
        <form key={mode} onSubmit={submit} aria-busy={busy}>
          {creating && (
            <label className="field">Nombre completo
              <span><UserRound size={17} /><input name="fullName" placeholder="Tu nombre completo" required minLength={3} maxLength={150} autoComplete="name" disabled={busy} /></span>
            </label>
          )}
          <label className="field">Usuario
            <span><UserRound size={17} /><input name="username" placeholder="Elige tu usuario" required minLength={3} maxLength={50} autoComplete="username" autoCapitalize="none" spellCheck={false} disabled={busy} /></span>
          </label>
          <label className="field">Contraseña
            <span><LockKeyhole size={17} /><input name="password" aria-label="Contraseña" aria-describedby={creating ? "auth-password-help" : undefined} type="password" required minLength={creating ? 12 : undefined} maxLength={256} autoComplete={creating ? "new-password" : "current-password"} disabled={busy} /></span>
            {creating && <small id="auth-password-help">Mínimo 12 caracteres (incluye mayúscula, minúscula y número).</small>}
          </label>
          {creating && <label className="field">Confirmar contraseña
            <span><LockKeyhole size={17} /><input name="confirmPassword" type="password" required minLength={12} maxLength={256} autoComplete="new-password" disabled={busy} /></span>
          </label>}
          {creating && status.setupRequired && status.requiresSetupToken && (
            <label className="field">Código de configuración
              <span><LockKeyhole size={17} /><input name="setupToken" type="password" required autoComplete="off" /></span>
              <small>Usa el código de configuración proporcionado por quien instaló la aplicación.</small>
            </label>
          )}
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="primary-button full-width" disabled={busy}>
            {busy ? "Comprobando…" : creating ? "Crear cuenta" : "Iniciar sesión"}
          </button>
        </form>
        {!loginOnly && <div className="auth-switch">
          <p>{creating ? "¿Ya tienes una cuenta?" : "¿Es tu primera vez aquí?"}</p>
          <button className="text-button" type="button" disabled={busy} onClick={() => {
            setMode(creating ? "login" : "register");
            setError("");
          }}>{creating ? "Iniciar sesión" : "Crear cuenta"}</button>
        </div>}
      </section>
    </main>
  );
}
