// Deploys with the files of the app inside the Worker. For places that reach
// Cloudflare through a proxy that signs every request, such as a Claude cloud
// session: `wrangler deploy` uploads static assets with a token of its own, which
// that proxy replaces. Anywhere else, use `pnpm release`. Usage:
//   pnpm release:inline --domain app.example.com
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import { unstable_readConfig } from "wrangler";

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".webmanifest": "application/manifest+json", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2",
};
const OUT = ".inline";
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT);

// "/pattern*" lines followed by indented "Name: value" lines.
const rules = [];
for (const line of readFileSync("dist/_headers", "utf8").split("\n").filter((text) => text.trim())) {
  if (!/^\s/.test(line)) rules.push([line.trim().replace(/\*$/, ""), []]);
  else rules.at(-1)[1].push(line.trim().split(/:\s*(.*)/s).slice(0, 2));
}

const files = readdirSync("dist", { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name !== "_headers")
  .map((entry, index) => {
    const source = join(entry.parentPath, entry.name);
    const path = source.slice("dist".length);
    const type = TYPES[extname(path)];
    if (!type) throw new Error(`Unknown type: ${path}`);
    copyFileSync(source, join(OUT, `${index}.bin`));
    const etag = `"${createHash("sha256").update(readFileSync(source)).digest("hex").slice(0, 20)}"`;
    const headers = Object.fromEntries([
      ["Content-Type", type], ["ETag", etag], ["Cache-Control", "public, max-age=0, must-revalidate"],
      ...rules.filter(([prefix]) => path.startsWith(prefix)).flatMap(([, pairs]) => pairs),
    ]);
    return { index, path, headers };
  });

writeFileSync(join(OUT, "entry.ts"), `import worker from "../src/index";
${files.map(({ index }) => `import f${index} from "./${index}.bin";`).join("\n")}
const files = new Map([${files.map(({ index, path, headers }) => `[${JSON.stringify(path)}, { body: f${index}, headers: ${JSON.stringify(headers)} }]`).join(",\n")}]);
export default {
  ...worker,
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (/^\\/(api|v1)\\//.test(pathname)) return worker.fetch(request, env, ctx);
    if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405, headers: { allow: "GET, HEAD" } });
    const { body, headers } = files.get(pathname) ?? files.get("/index.html");
    // Compressing on the way out turns the tag into a weak one.
    if (request.headers.get("if-none-match")?.replace(/^W\\//, "") === headers.ETag) return new Response(null, { status: 304, headers });
    return new Response(request.method === "HEAD" ? null : body, { headers });
  },
};
`);

const { name, compatibility_date, workers_dev, observability, triggers, ratelimits, d1_databases } = unstable_readConfig({ config: "wrangler.jsonc" });
writeFileSync(join(OUT, "wrangler.json"), JSON.stringify({ name, main: "entry.ts", compatibility_date, workers_dev, observability, triggers, ratelimits, d1_databases }));
process.exit(spawnSync("wrangler", ["deploy", "-c", join(OUT, "wrangler.json"), ...process.argv.slice(2)], { stdio: "inherit" }).status ?? 1);
