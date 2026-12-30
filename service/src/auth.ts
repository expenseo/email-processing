import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import type { Env } from "./env";
import { sha256Hex } from "./hash";
import { type Body, check, HttpError, text } from "./http";

const COOKIE = "__Host-session";
const SESSION_DAYS = 90;
const CHALLENGE_MINUTES = 5;

const later = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
const now = () => new Date().toISOString();

function randomToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const cookieOf = (request: Request) =>
  new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]{64})(?:;|$)`).exec(request.headers.get("cookie") ?? "")?.[1] ?? null;
const setCookie = (value: string, maxAge: number) =>
  `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;

export async function sessionUser(request: Request, env: Env): Promise<string | null> {
  const token = cookieOf(request);
  if (!token) return null;
  const row = await env.DB.prepare("SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?")
    .bind(await sha256Hex(token), now()).first<{ user_id: string }>();
  return row?.user_id ?? null;
}

async function startSession(env: Env, userId: string): Promise<Response> {
  const token = randomToken();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now()),
    env.DB.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
      .bind(await sha256Hex(token), userId, later(SESSION_DAYS * 1440)),
  ]);
  return Response.json({ ok: true }, { headers: { "set-cookie": setCookie(token, SESSION_DAYS * 86_400) } });
}

export async function signOut(request: Request, env: Env): Promise<Response> {
  const token = cookieOf(request);
  if (token) await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256Hex(token)).run();
  return Response.json({ ok: true }, { headers: { "set-cookie": setCookie("", 0) } });
}

async function saveChallenge(env: Env, challenge: string, inviteHash: string | null) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM challenges WHERE expires_at < ?").bind(now()),
    env.DB.prepare("INSERT INTO challenges (challenge, invite_hash, expires_at) VALUES (?, ?, ?)")
      .bind(challenge, inviteHash, later(CHALLENGE_MINUTES)),
  ]);
}

/** Each challenge works once, and only for the invitation it was made for. */
async function takeChallenge(env: Env, challenge: string, inviteHash: string | null): Promise<boolean> {
  const row = await env.DB.prepare("DELETE FROM challenges WHERE challenge = ? AND invite_hash IS ? AND expires_at > ? RETURNING challenge")
    .bind(challenge, inviteHash, now()).first();
  return row !== null;
}

async function invitation(env: Env, body: Body) {
  const token = typeof body.token === "string" ? body.token : "";
  const hash = await sha256Hex(token);
  const row = await env.DB.prepare(
    "SELECT i.user_id, u.name FROM invites i JOIN users u ON u.id = i.user_id WHERE i.token_hash = ? AND i.expires_at > ?",
  ).bind(hash, now()).first<{ user_id: string; name: string }>();
  if (!row) throw new HttpError(404, "The invitation does not exist or has expired");
  return { hash, userId: row.user_id, name: row.name };
}

/** Sign-in with passkeys. Only someone with an invitation can create one. */
export async function handleAuth(action: string, request: Request, env: Env, body: Body): Promise<Response> {
  const { origin, hostname } = new URL(request.url);
  const { success } = await env.SIGN_IN_LIMIT.limit({ key: request.headers.get("cf-connecting-ip") ?? "local" });
  if (!success) throw new HttpError(429, "Too many attempts");

  if (action === "invite") {
    const { name } = await invitation(env, body);
    return Response.json({ name });
  }

  if (action === "register/options") {
    const invite = await invitation(env, body);
    const name = text(body.name, "name", 40);
    const options = await generateRegistrationOptions({
      rpName: "Expenseo",
      rpID: hostname,
      userName: name,
      userID: new TextEncoder().encode(invite.userId),
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    });
    await saveChallenge(env, options.challenge, invite.hash);
    return Response.json(options);
  }

  if (action === "register") {
    const invite = await invitation(env, body);
    const name = text(body.name, "name", 40);
    const result = await verifyRegistrationResponse({
      response: body.response as RegistrationResponseJSON,
      expectedChallenge: (challenge) => takeChallenge(env, challenge, invite.hash),
      expectedOrigin: origin,
      expectedRPID: hostname,
    }).catch(() => null);
    check(result?.verified, "The passkey could not be verified");
    const { credential } = result.registrationInfo!;
    // The invitation is spent first: two requests at once cannot both use it.
    const spent = await env.DB.prepare("DELETE FROM invites WHERE token_hash = ? RETURNING user_id").bind(invite.hash).first();
    if (!spent) throw new HttpError(404, "The invitation does not exist or has expired");
    await env.DB.batch([
      env.DB.prepare("INSERT INTO passkeys (id, user_id, public_key, counter) VALUES (?, ?, ?, ?)")
        .bind(credential.id, invite.userId, credential.publicKey, credential.counter),
      env.DB.prepare("UPDATE users SET name = ? WHERE id = ?").bind(name, invite.userId),
    ]);
    return startSession(env, invite.userId);
  }

  if (action === "login/options") {
    const options = await generateAuthenticationOptions({ rpID: hostname, userVerification: "required" });
    await saveChallenge(env, options.challenge, null);
    return Response.json(options);
  }

  if (action === "login") {
    const response = body.response as AuthenticationResponseJSON | undefined;
    check(typeof response?.id === "string", "response is required");
    const passkey = await env.DB.prepare("SELECT user_id, public_key, counter FROM passkeys WHERE id = ?")
      .bind(response.id).first<{ user_id: string; public_key: ArrayBuffer | number[]; counter: number }>();
    if (!passkey) throw new HttpError(401, "Unknown passkey");
    const result = await verifyAuthenticationResponse({
      response,
      expectedChallenge: (challenge) => takeChallenge(env, challenge, null),
      expectedOrigin: origin,
      expectedRPID: hostname,
      credential: { id: response.id, publicKey: new Uint8Array(passkey.public_key), counter: passkey.counter },
    }).catch(() => null);
    if (!result?.verified) throw new HttpError(401, "The passkey could not be verified");
    await env.DB.prepare("UPDATE passkeys SET counter = ? WHERE id = ?").bind(result.authenticationInfo.newCounter, response.id).run();
    return startSession(env, passkey.user_id);
  }

  throw new HttpError(404, "Not found");
}
