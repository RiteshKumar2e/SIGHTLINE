import { useState, type FormEvent } from "react";
import { SightlineLogo } from "../components/SightlineLogo";
import { api } from "../services/api";
import "../styles/login.css";
import "../styles/fields.css";

export function Login({ onDone }: { onDone: () => void }) {
  const [key, setKey] = useState(""), [trap, setTrap] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (trap) return; // honeypot spam protection
    if (!key.trim()) { setError("Enter your access key to continue."); return; }
    setError("");
    setBusy(true);
    try { await api.signIn(key); onDone(); } catch (x) { setError((x as Error).message); } finally { setBusy(false); }
  };
  return (
    <main className="login">
      <form onSubmit={submit} className="login__panel" noValidate>
        <div className="login__brand"><SightlineLogo variant="dark" /></div>
        <h1 className="login__title">Sign in</h1>
        <div className="u-hidden" aria-hidden="true">
          <label htmlFor="website">Leave blank</label>
          <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} />
        </div>
        <div><label htmlFor="key" className="field__label">Access key</label>
          <input id="key" type="password" autoComplete="current-password" value={key} onChange={(e) => setKey(e.target.value)} required autoFocus aria-invalid={!!error} />
          <p className="field__help">Set by the person who runs this server.</p></div>
        {error && <p className="u-error" role="alert">{error}</p>}
        <button className="button--primary" disabled={busy} aria-busy={busy}>{busy ? "Signing in" : "Sign in"}</button>
      </form>
    </main>
  );
}

export function ServerDown({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <main className="login"><div className="login__panel">
    <div className="login__brand"><SightlineLogo variant="dark" /></div>
    <h1 className="login__title">No connection to the server</h1>
    <p className="u-error" role="alert">{message}</p>
    <p>Start the server from the SIGHTLINE folder:<br /><code>npm start</code></p>
    <button className="button--primary" onClick={onRetry}>Try again</button></div></main>;
}
