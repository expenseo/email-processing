// Creates a link to make a passkey, valid once and for 24 hours. It is also how
// to get back in after losing every device. Prints the link once and writes the
// SQL to .invite.sql, which Git ignores. Usage:
//   pnpm invite https://app.example.com [user id]
import { createHash, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

const [origin, userId] = process.argv.slice(2);
if (!origin || !URL.canParse(origin) || (userId && !/^[0-9a-f-]{36}$/.test(userId))) {
  console.error("Usage: pnpm invite <app address> [user id]");
  process.exit(1);
}
const token = randomBytes(24).toString("base64url");
const hash = createHash("sha256").update(token).digest("hex");
const expires = new Date(Date.now() + 86_400_000).toISOString();
// Without a user id it only works while there is a single user.
const owner = userId ? `id = '${userId}'` : "(SELECT COUNT(*) FROM users) = 1";
writeFileSync(
  ".invite.sql",
  `INSERT INTO invites (token_hash, user_id, expires_at) SELECT '${hash}', id, '${expires}' FROM users WHERE ${owner};\n`,
  { mode: 0o600 },
);
console.log(`Link (shown only now): ${new URL(origin).origin}/invitacion#${token}`);
console.log("Apply: pnpm wrangler d1 execute expenseo --local --file .invite.sql");
