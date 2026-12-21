"use client";

import { useEffect, useState } from "react";

async function submit(path: string, body: object) {
  const response = await fetch("/api/auth/" + path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const result = await response.json();
  if (path === "sign-in/email" && result.code === "EMAIL_NOT_VERIFIED") return { unverified: true };
  if (!response.ok) throw new Error(result.message || result.error || "Please retry.");
  return result;
}

function switchAccount() {
  localStorage.removeItem("waypoint.session");
  location.replace("/");
}

export function SessionControls({ provider, user }: { provider?: string; user: string }) {
  const [error, show] = useState("");
  useEffect(() => {
    localStorage.setItem("waypoint.session", user);
    const changed = (e: StorageEvent) => { if (e.key === "waypoint.session" && e.newValue !== user) location.replace("/"); };
    const restored = (e: PageTransitionEvent) => { if (e.persisted) location.reload(); };
    window.addEventListener("storage", changed);
    window.addEventListener("pageshow", restored);
    return () => {
      window.removeEventListener("storage", changed);
      window.removeEventListener("pageshow", restored);
    };
  }, [user]);
  return <>
    {provider && <button className="textButton" onClick={() => submit("link-social", { provider, callbackURL: "/" })
      .then(result => location.assign(result.url)).catch(() => show("Unable to link account."))}>
      Link {provider === "google" ? "Google" : "test"} account</button>}
    <button className="textButton" onClick={() => submit("sign-out", {}).then(switchAccount)
      .catch(() => show("Unable to sign out. Retry."))}>Sign out</button>
    {error && <span role="alert">{error}</span>}
  </>;
}

const titles = { "sign-in/email": "Sign in", "sign-up/email": "Create account",
  "send-verification-email": "Resend verification email",
  "request-password-reset": "Request reset link", "reset-password": "Set new password" };

export function Login({ provider, token, error, verified, modeOfDelivery }: {
  provider?: string; token?: string; error: boolean; verified: boolean;
  modeOfDelivery: "mailpit" | "file" | "smtp" | "relay";
}) {
  const [mode, change] = useState<keyof typeof titles>(token ? "reset-password" : "sign-in/email");
  const [message, show] = useState(error ? "This link is invalid or expired. Try again." : verified ? "Email verified. Sign in to continue." : "");
  const [email, setEmail] = useState("");
  const local = modeOfDelivery === "mailpit" || modeOfDelivery === "file";
  const [busy, setBusy] = useState(false);
  async function run(path: string, form: FormData) {
    setBusy(true);
    show("");
    const fields = Object.fromEntries(form);
    if (fields.email) setEmail(String(fields.email));
    try {
      const result = await submit(path, path === "reset-password" ? { token, newPassword: fields.password } :
        path === "request-password-reset" ? { ...fields, redirectTo: "/login" } :
        path === "sign-in/social" ? { provider, callbackURL: "/" } : { ...fields, callbackURL: "/login?verified=1" });
      if (path === "sign-in/social") return location.assign(result.url);
      if (path === "sign-in/email" && !result.unverified) return switchAccount();
      change("sign-in/email");
      const inbox = local ? "the local inbox" : "your email";
      if (path === "reset-password") show("Password changed. Sign in again.");
      else if (path === "request-password-reset") show(`If this account exists, check ${inbox} for a reset link.`);
      else if (result.unverified) show(`Your email is unverified. Check ${inbox} for a new verification link.`);
      else show(`Check ${inbox} for a verification link. If already verified, sign in.`);
    } catch (e) { show(e instanceof Error ? e.message : "Please retry."); }
    finally { setBusy(false); }
  }
  return <main className="portal login">
    <section className="panel content">
      <h2>Waypoint · Travel simulation</h2>
      <h1>{titles[mode]}</h1>
      <form key={mode} onSubmit={e => { e.preventDefault(); run(mode, new FormData(e.currentTarget)); }}>
        {mode === "sign-up/email" && <label>Full name<input name="name" required maxLength={80}/></label>}
        {mode !== "reset-password" && <label>Email<input name="email" type="email" defaultValue={email} autoComplete="email" required/></label>}
        {mode !== "send-verification-email" && mode !== "request-password-reset" && <label>Password (12+ characters)
          <input name="password" type="password" minLength={12} maxLength={128} required
            autoComplete={mode === "sign-in/email" ? "current-password" : "new-password"}/></label>}
        <button className="cta wide" disabled={busy}>{titles[mode]}</button>
      </form>
      {message && <p role="status">{message}</p>}
      {local && <div>
        <p>Local testing only. No email goes to your personal inbox.</p>
        {modeOfDelivery === "mailpit" ?
          <a className="textButton" href="http://127.0.0.1:8025" target="_blank" rel="noopener noreferrer">Open local inbox ↗</a> :
          <p>Find the latest link in <code>data/mail.jsonl</code> on this computer.</p>}
      </div>}
      {mode === "sign-in/email" && provider && <button className="secondary wide" disabled={busy}
        onClick={() => run("sign-in/social", new FormData())}>Continue with {provider === "google" ? "Google" : "test provider"}</button>}
      {(["sign-in/email","sign-up/email","send-verification-email","request-password-reset"] as const).map(option =>
        mode !== option && <button disabled={busy} className="textButton" key={option} onClick={() => { change(option); show(""); }}>
          {option === "request-password-reset" ? "Forgot password?" : titles[option]}</button>)}
    </section>
  </main>;
}
