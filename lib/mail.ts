import { appendFile, mkdir } from "node:fs/promises";
import { createTransport } from "nodemailer";

export function local() {
  return process.env.WAYPOINT_ENV === "local" && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(process.env.BETTER_AUTH_URL ?? "");
}

// Only the delivery mode is safe to pass to the login page.
export function mailMode() {
  const env = process.env;
  if (env.SMTP_HOST || env.SMTP_USER || env.SMTP_PASS || env.SMTP_FROM || env.SMTP_PORT) {
    if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS || !env.SMTP_FROM ||
      !["465", "587"].includes(env.SMTP_PORT || "587")) throw new Error("Incomplete SMTP configuration");
    return "smtp";
  }
  if (env.MAIL_ENDPOINT || env.MAIL_TOKEN) {
    if (!env.MAIL_ENDPOINT?.startsWith("https://") || !env.MAIL_TOKEN) throw new Error("Incomplete mail relay configuration");
    return "relay";
  }
  if (!local()) throw new Error("Configure SMTP or an HTTPS mail relay");
  return env.LOCAL_INBOX === "1" ? "mailpit" : "file";
}

export async function deliver(to: string, subject: string, url: string) {
  const mode = mailMode();
  const env = process.env;
  if (mode === "file") {
    await mkdir("data", { recursive: true });
    await appendFile("data/mail.jsonl", JSON.stringify({ to, subject, url }) + "\n", { mode: 0o600 });
    return;
  }
  if (mode === "relay") {
    const response = await fetch(env.MAIL_ENDPOINT!, { method: "POST", redirect: "error",
      body: JSON.stringify({ to, subject, url }), signal: AbortSignal.timeout(8000),
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + env.MAIL_TOKEN } });
    if (!response.ok) throw new Error("Mail relay rejected request");
    return;
  }

  const test = mode === "mailpit";
  const port = test ? 1025 : Number(env.SMTP_PORT || 587);
  const transport = createTransport({
    host: test ? "mailpit" : env.SMTP_HOST, port, secure: port === 465,
    requireTLS: !test && port === 587,
    auth: test ? undefined : { user: env.SMTP_USER, pass: env.SMTP_PASS },
    connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 15000,
  });
  const link = url.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
  await transport.sendMail({
    from: test ? "WayPoint <accounts@waypoint.test>" : env.SMTP_FROM, to, subject,
    text: subject + "\n\n" + url + "\n\nIf you did not request this, ignore this message.",
    html: `<p><a href="${link}">${subject}</a></p><p>If you did not request this, ignore this message.</p>`,
  });
}
