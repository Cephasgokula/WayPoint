import { z } from "zod";
import { auth } from "../../../../lib/auth";
import { demo } from "../../../../lib/postgres";
import { fail, limited, logged } from "../../../../lib/http";

async function handle(request: Request) {
  if (demo()) return fail(404);
  const path = new URL(request.url).pathname.slice("/api/auth/".length);
  const allowed = request.method === "POST" ?
    /^(sign-up\/email|sign-in\/(email|social)|link-social|sign-out|send-verification-email|request-password-reset|reset-password)$/ :
    /^(verify-email|reset-password\/[\w-]+|callback\/(google|test)|error)$/;
  if (!allowed.test(path)) return fail(404);
  return logged(request, "auth." + path.split("/")[0], async () => {
    if (["sign-in/email", "sign-up/email", "send-verification-email", "request-password-reset"].includes(path)) {
      const data = await request.clone().json().catch(() => null);
      const email = z.email().max(254).safeParse(data?.email);
      if (!email.success) return fail(400, "Enter a valid email address.");
      if (path === "sign-up/email" && !z.string().trim().min(1).max(80).safeParse(data.name).success)
        return fail(400, "Enter your full name.");
      const rejection = await limited(path, email.data.toLowerCase(), 8);
      if (rejection) return rejection;
    }
    return auth().handler(request);
  });
}

export { handle as GET, handle as POST };
