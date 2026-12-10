import { useState, type FormEvent } from "react";
import { api } from "../services/api";

export function Login({ onDone }: { onDone: () => void }) {
  const [key, setKey] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try { await api.signIn(key); onDone(); } catch (x) { setError((x as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="login">
      <form onSubmit={submit} className="stack">
        <img src="/brand/logo.svg" alt="SIGHTLINE" />
        <div><label htmlFor="key">Access key</label>
          <input id="key" type="password" autoComplete="current-password" value={key} onChange={(e) => setKey(e.target.value)} required autoFocus aria-invalid={!!error} />
          <p className="help">Set by the person who runs this server.</p></div>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>Sign in</button>
      </form>
    </div>
  );
}
