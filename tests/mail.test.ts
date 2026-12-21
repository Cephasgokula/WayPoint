import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createTransport } from "nodemailer";
import { deliver, mailMode } from "../lib/mail";

vi.mock("nodemailer", () => ({ createTransport: vi.fn() }));
const sendMail = vi.fn();
const to = "traveller@example.test";
const link = "http://127.0.0.1:3000/api/auth/verify-email?token=example&callbackURL=/login";

beforeEach(() => {
  for (const key of ["SMTP_HOST", "SMTP_USER", "SMTP_PASS", "SMTP_PORT", "SMTP_FROM", "MAIL_ENDPOINT", "MAIL_TOKEN"])
    vi.stubEnv(key, undefined);
  vi.stubEnv("WAYPOINT_ENV", "local");
  vi.stubEnv("BETTER_AUTH_URL", "http://127.0.0.1:3000");
  vi.stubEnv("LOCAL_INBOX", "1");
  vi.mocked(createTransport).mockReturnValue({ sendMail } as unknown as ReturnType<typeof createTransport>);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("delivers local links to Mailpit without exposing the inbox in pilot mode", async () => {
  await deliver(to, "Verify", link);
  expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ host: "mailpit", port: 1025 }));
  expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ to, text: expect.stringContaining(link),
    html: expect.stringContaining("&amp;callbackURL=") }));
  vi.stubEnv("WAYPOINT_ENV", "pilot");
  expect(mailMode).toThrow();
});

it.each([465, 587])("uses configured SMTP on port %i even in Compose", async port => {
  vi.stubEnv("SMTP_HOST", "smtp.example.test");
  expect(mailMode).toThrow();
  vi.stubEnv("SMTP_PORT", String(port));
  vi.stubEnv("SMTP_USER", "sender");
  vi.stubEnv("SMTP_PASS", "fake");
  vi.stubEnv("SMTP_FROM", "sender@example.test");
  await deliver(to, "Verify", link);
  expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({
    port, secure: port === 465, requireTLS: port === 587, auth: { user: "sender", pass: "fake" },
  }));
  expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ from: "sender@example.test", to }));
});

it("does not silently fall back to a local inbox when the relay fails", async () => {
  vi.stubEnv("MAIL_ENDPOINT", "https://relay.example.test");
  vi.stubEnv("MAIL_TOKEN", "fake");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 503 })));
  await expect(deliver(to, "Verify", link)).rejects.toThrow("Mail relay rejected");
  expect(createTransport).not.toHaveBeenCalled();
});
