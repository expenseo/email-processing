import { handleApi } from "./api";
import { handleDeviceNotice } from "./device";
import { handleEmail } from "./email";
import type { Env } from "./env";
import { pushDaily } from "./push";

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/api/")) return handleApi(request, env);
    if (pathname === "/v1/notices") {
      if (request.method === "POST") return handleDeviceNotice(request, env, ctx);
      return new Response(null, { status: 405, headers: { allow: "POST" } });
    }
    return Response.json({ error: "Not found" }, { status: 404 });
  },
  email: handleEmail,
  scheduled: (_controller, env) => pushDaily(env),
} satisfies ExportedHandler<Env>;
