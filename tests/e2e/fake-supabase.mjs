// Stands in for Supabase where Docker is missing: only the calls the app and the tests make.
// It checks no rights; the database's own tests do that.
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { answerAccount } from "./fake-account.mjs";
import { answerAuth } from "./fake-auth.mjs";
import { answerFeed } from "./fake-feed.mjs";
import { answerItems } from "./fake-items.mjs";
import { answerCustom } from "./fake-custom.mjs";
import { answerDocuments } from "./fake-documents.mjs";
import { answerMoney } from "./fake-money.mjs";
import { answerPush } from "./fake-push.mjs";
import { answerRules } from "./fake-rules.mjs";

const users = new Map(); // by email
const sessions = new Map(); // by access token
const objects = new Map(); // attached files, by <user>/<document>

const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

function session(user, claims = {}) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  // HS256: the client then asks /auth/v1/user instead of checking the signature itself.
  const token = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: user.id, exp, jti: randomUUID(), ...claims })}.${"s".repeat(43)}`;
  sessions.set(token, user);
  return {
    access_token: token,
    refresh_token: randomUUID(),
    expires_in: 3600,
    expires_at: exp,
    token_type: "bearer",
    user: publicUser(user),
  };
}

const publicUser = ({ id, email }) => ({ id, email, aud: "authenticated" });

// A deleted account takes its sessions with it.
function forget(user) {
  users.delete(user.email);
  for (const [token, owner] of sessions) if (owner === user) sessions.delete(token);
}

function answer(method, path, body, token, query) {
  const user = sessions.get(token);
  if (path === "/health") return [200, {}];

  if (path === "/auth/v1/admin/users" && method === "POST") {
    if (users.has(body.email)) return [422, { error_code: "email_exists", msg: "already registered" }];
    const created = {
      id: randomUUID(),
      email: body.email,
      password: body.password,
      profile: { language: "en", timezone: "America/Toronto", theme: "system", saved_at: null },
    };
    users.set(created.email, created);
    return [200, publicUser(created)];
  }
  const auth = answerAuth({ users, session, publicUser }, user, method, path, body);
  if (auth) return auth;
  if (path === "/auth/v1/token") {
    if (body.gotrue_meta_security?.captcha_token === "made-up-bad-answer") {
      return [400, { error_code: "captcha_failed", msg: "refused" }];
    }
    const found = users.get(body.email);
    if (found && found.password === body.password) return [200, session(found)];
    // A Google token lands here too and is always refused.
    return [400, { error_code: "invalid_credentials", msg: "refused" }];
  }
  if (path === "/auth/v1/user") {
    return user ? [200, publicUser(user)] : [403, { error_code: "session_not_found", msg: "no session" }];
  }
  if (path === "/auth/v1/logout") {
    // The library's default scope is global: every session of this user ends.
    if (query.get("scope") === "global") for (const [one, owner] of sessions) if (owner === user) sessions.delete(one);
    if (query.get("scope") === "others") {
      for (const [one, owner] of sessions) if (owner === user && one !== token) sessions.delete(one);
    } else sessions.delete(token);
    return [204];
  }
  if (path === "/rest/v1/profiles") {
    // The defaults of the database, until a save replaces them.
    const reminders = {
      currency: "CAD",
      reminder_time: "09:00:00",
      reminder_days_documents: [180, 90, 30],
      reminder_days_long: [30, 14, 7, 1],
      reminder_days_short: [3, 1],
    };
    return [200, user ? [{ ...reminders, ...user.profile }] : []];
  }
  if (path === "/rest/v1/rpc/save_profile" && user) {
    if (!Intl.supportedValuesOf("timeZone").includes(body.timezone)) {
      return [400, { code: "22023", message: "unknown timezone" }];
    }
    Object.assign(user.profile, body, { saved_at: new Date().toISOString() });
    return [204];
  }
  return answerDocuments(user, method, path, body, query, objects) ?? answerAccount(user, method, path, forget) ?? answerFeed(user, method, path, body) ?? answerPush(user, method, path, body) ?? answerMoney(user, path, body, query) ?? answerRules(user, path, body, query) ?? answerCustom(user, path, body, query) ?? answerItems(user, method, path, body, query) ?? [404, { message: `not faked: ${method} ${path}` }];
}

createServer((request, response) => {
  const chunks = [];
  request.on("data", (chunk) => chunks.push(chunk));
  request.on("end", () => {
    let status, value, headers;
    try {
      const url = new URL(request.url, "http://fake");
      const sent = Buffer.concat(chunks);
      // An upload is the file's own bytes; every other body is JSON.
      const upload = request.method === "POST" && url.pathname.startsWith("/storage/v1/object/documents/");
      [status, value, headers] = answer(
        request.method,
        url.pathname,
        upload ? sent : sent.length ? JSON.parse(sent.toString()) : {},
        request.headers.authorization?.replace("Bearer ", ""),
        url.searchParams,
      );
    } catch (error) {
      [status, value] = [500, { message: String(error) }];
    }
    response.writeHead(status, { "content-type": "application/json", ...headers });
    response.end(value === undefined ? "" : Buffer.isBuffer(value) ? value : JSON.stringify(value));
  });
}).listen(54998, "127.0.0.1");
