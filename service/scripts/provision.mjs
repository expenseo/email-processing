// Creates a user with a private address and a device key. Prints both once and
// writes the SQL to .provision.sql, which Git ignores. Usage:
//   pnpm provision mail.example.com
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";

const domain = process.argv[2]?.toLowerCase();
if (!domain || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) {
  console.error("Usage: pnpm provision <mail domain>");
  process.exit(1);
}
const userId = randomUUID();
const address = `u-${randomBytes(12).toString("hex")}@${domain}`;
const key = randomBytes(32).toString("base64url");
const keyHash = createHash("sha256").update(key).digest("hex");
writeFileSync(
  ".provision.sql",
  `INSERT INTO users (id) VALUES ('${userId}');
INSERT INTO ingest_addresses (address, user_id) VALUES ('${address}', '${userId}');
INSERT INTO device_keys (key_hash, user_id, label) VALUES ('${keyHash}', '${userId}', 'iPhone');
`,
  { mode: 0o600 },
);
console.log(`Address: ${address}\nDevice key (shown only now): ${key}`);
console.log("Apply: pnpm wrangler d1 execute expenseo --local --file .provision.sql");
