// The email sign-up, emailed link and password calls of the stand-in server.
import { randomUUID } from "node:crypto";

const used = new Set(); // emailed links already followed

const refused = (status, error_code, msg = error_code) => [status, { error_code, msg }];

/** A made-up emailed link's token is "made-up-" followed by the address in base64url. */
export function answerAuth({ users, session, publicUser }, user, method, path, body) {
  if (path === "/auth/v1/signup") {
    if (body.email.includes("unlisted")) return refused(422, "unexpected_failure", "not_listed");
    if (body.gotrue_meta_security?.captcha_token === "made-up-bad-answer") return refused(400, "captcha_failed");
    return [200, { id: randomUUID(), email: body.email, aud: "authenticated" }];
  }
  if (path === "/auth/v1/recover") return [200, {}];
  if (path === "/auth/v1/verify") {
    const email = Buffer.from(String(body.token_hash).replace(/^made-up-/, ""), "base64url").toString();
    const found = users.get(email);
    if (!found || used.has(body.token_hash)) return refused(403, "otp_expired");
    used.add(body.token_hash);
    const started = session(found, { amr: [{ method: "otp", timestamp: Math.floor(Date.now() / 1000) }] });
    return [200, started];
  }
  if (path === "/auth/v1/user" && method === "PUT" && user) {
    if (body.password === user.password) return refused(422, "same_password");
    // "refused" in the password: one the provider does not accept.
    if (body.password.includes("refused")) return refused(422, "weak_password");
    user.password = body.password;
    return [200, publicUser(user)];
  }
  return null;
}
