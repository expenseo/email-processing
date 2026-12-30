import { handleEmail } from "./email";
import type { Env } from "./env";
import { handleDeviceNotice } from "./device";

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === "/v1/notices") {
      if (request.method === "POST") return handleDeviceNotice(request, env);
      return new Response(null, { status: 405, headers: { allow: "POST" } });
    }
    return Response.json({ error: "Not found" }, { status: 404 });
  },
  email: (message, env) => handleEmail(message, env),
} satisfies ExportedHandler<Env>;
