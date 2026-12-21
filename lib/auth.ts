import { backendClient } from "./backend";
import { AsyncLocalStorage } from "node:async_hooks";
import { deliver, local, mailMode } from "./mail";
import { betterAuth, type BetterAuthPlugin } from "better-auth";
import { pool } from "./postgres";
import { audit } from "./records";

export const correlation = new AsyncLocalStorage<{ id: string; mailFailed?: boolean }>();
export function provider() {
  if (local() && process.env.TEST_PROVIDER === "1") return "test";
  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) return "google";
}

// Exercise the normal state cookie, callback and explicit linking paths offline.
const testProvider: BetterAuthPlugin = {
  id: "local-provider",
  init(ctx) {
    ctx.socialProviders.push({
      id: "test", name: "Test", accountSubject: () => "local-test",
      async createAuthorizationURL({ state, redirectURI }) {
        const url = new URL(redirectURI);
        url.searchParams.set("state", state);
        url.searchParams.set("code", "local");
        return url;
      },
      async validateAuthorizationCode({ code }) {
        if (code !== "local") throw new Error("Invalid test code");
        return { accessToken: "local" };
      },
      async getUserInfo() {
        const user = { name: "Test Traveller", email: "test@example.test", emailVerified: true };
        return { user, data: user };
      },
    });
  },
};

function sendMail(subject: string) {
  return async ({ user, url }: { user: { email: string }; url: string }) => {
    try {
      await deliver(user.email, subject, url);
    } catch {
      // Better Auth catches mail errors. Signal the request without logging tokens or addresses.
      const request = correlation.getStore();
      if (request) request.mailFailed = true;
      console.error(JSON.stringify({ action: "mail.failed", mode: mailMode(), correlation: request?.id }));
    }
  };
}

function configure() {
  const baseURL = process.env.BETTER_AUTH_URL;
  if (!baseURL || (process.env.BETTER_AUTH_SECRET?.length ?? 0) < 32 || (!local() && !baseURL.startsWith("https://")))
    throw new Error("Configure authentication");
  mailMode();
  const record = async (actor: string, action: string, target: string) =>
    audit(pool(), actor, action, target, correlation.getStore()?.id ?? crypto.randomUUID());
  return betterAuth({
    baseURL, database: pool(),
    advanced: { useSecureCookies: !local() },
    session: { expiresIn: 86400, disableSessionRefresh: true },
    emailAndPassword: { enabled: true, requireEmailVerification: true, minPasswordLength: 12,
      resetPasswordTokenExpiresIn: 1800, revokeSessionsOnPasswordReset: true,
      sendResetPassword: sendMail("Reset your WayPoint password"),
      onPasswordReset: async ({ user }) => record(user.id, "password.reset", user.id) },
    emailVerification: { sendOnSignUp: true, sendOnSignIn: true,
      sendVerificationEmail: sendMail("Verify your WayPoint email"),
      afterEmailVerification: async user => record(user.id, "email.verified", user.id) },
    account: { accountLinking: { enabled: true, disableImplicitLinking: true }, encryptOAuthTokens: true },
    socialProviders: provider() === "google" ? { google: {
      clientId: process.env.GOOGLE_CLIENT_ID!, clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    } } : {},
    plugins: provider() === "test" ? [testProvider] : [],
    databaseHooks: {
      session: {
        create: { after: async s => record(s.userId, "session.start", s.userId) },
        delete: { after: async s => record(s.userId, "session.end", s.userId) },
      },
      account: { create: { after: async a => record(a.userId, "account.link", a.providerId) } },
    },
  });
}

let instance: ReturnType<typeof configure>;
export const auth = () => instance ??= configure();

export async function identity(headers: Headers) {
  const current = await auth().api.getSession({ headers, query: { disableCookieCache: true } });
  if (!current?.user.emailVerified) return;
  const id = current.user.id;
  const staff = (await pool().query("SELECT role,team FROM staff WHERE actor=$1", [id])).rows[0];
  return { id, role: staff?.role ?? "customer", team: staff?.team, session: current.session.id, backend: backendClient(current.session.token) };
}
export type Actor = NonNullable<Awaited<ReturnType<typeof identity>>>;
