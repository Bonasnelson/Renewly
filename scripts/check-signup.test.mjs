import assert from "node:assert/strict";
import { test } from "node:test";
import { checkSignUp } from "./check-signup.mjs";

const closed = { external: { email: false, phone: false, anonymous_users: false, google: true } };
const open = { external: { ...closed.external, email: true } };
const refusals = {
  email: [400, { error_code: "email_provider_disabled" }],
  phone: [400, { error_code: "phone_provider_disabled" }],
  anonymous: [422, { error_code: "anonymous_provider_disabled" }],
};

/** A stand-in for a project: the public settings, and one answer per kind of sign-up. */
function project(settings, answers = {}) {
  return async (url, options) => {
    if (url.endsWith("/auth/v1/settings")) return Response.json(settings);
    assert.ok(url.endsWith("/auth/v1/signup"), url);
    const sent = JSON.parse(options.body);
    const kind = sent.email ? "email" : sent.phone ? "phone" : "anonymous";
    const [status, body] = answers[kind] ?? refusals[kind];
    return Response.json(body, { status });
  };
}

const check = (fetcher) => checkSignUp("https://project.example", "sb_publishable_fake", fetcher);

test("passes when the three kinds of sign-up are off", async () => {
  assert.deepEqual(await check(project(closed)), []);
});

test("passes when all sign-ups are also switched off", async () => {
  const off = [422, { error_code: "signup_disabled" }];
  assert.deepEqual(await check(project(closed, { email: off, phone: off, anonymous: off })), []);
});

test("a refusal by the address list does not count as email sign-up being off", async () => {
  const hook = [403, { error_code: "hook_payload_invalid", msg: "not_listed" }];
  const problems = await check(project(open, { email: hook }));
  assert.equal(problems.length, 2);
  assert.match(problems.join("\n"), /email/);
});

test("finds email left on while all sign-ups are switched off", async () => {
  const off = [422, { error_code: "signup_disabled" }];
  const problems = await check(project(open, { email: off, phone: off, anonymous: off }));
  assert.deepEqual(problems, ["settings: email sign-in is on"]);
});

test("reports an account that was created", async () => {
  const problems = await check(project(closed, { anonymous: [200, { access_token: "made-up" }] }));
  assert.equal(problems.length, 1);
  assert.match(problems[0], /anonymous.*account was created/);
});

test("a rate limit proves nothing", async () => {
  const problems = await check(project(closed, { phone: [429, { error_code: "over_request_rate_limit" }] }));
  assert.equal(problems.length, 1);
  assert.match(problems[0], /phone/);
});

test("unreadable settings fail the check", async () => {
  const problems = await check(async () => Response.json({ message: "Invalid API key" }, { status: 401 }));
  assert.ok(problems.length > 0);
});

// With email sign-in set up (docs/setup.md, section 10): run as `check-signup.mjs --email`.
const ready = { external: { ...closed.external, email: true }, mailer_autoconfirm: false };
const bot = [400, { error_code: "captcha_failed" }];
const guarded = { email: bot, phone: bot, anonymous: bot };
const checkEmail = (fetcher) =>
  checkSignUp("https://project.example", "sb_publishable_fake", fetcher, { email: true });

test("with email: passes when addresses are confirmed and the bot check refuses every sign-up", async () => {
  assert.deepEqual(await checkEmail(project(ready, guarded)), []);
});

test("with email: finds email sign-in still off", async () => {
  const problems = await checkEmail(project({ ...ready, external: closed.external }, guarded));
  assert.deepEqual(problems, ["settings: email sign-in is off"]);
});

test("with email: an address must have to be confirmed", async () => {
  for (const value of [true, undefined]) {
    const problems = await checkEmail(project({ ...ready, mailer_autoconfirm: value }, guarded));
    assert.equal(problems.length, 1);
    assert.match(problems[0], /confirm/i);
  }
});

test("with email: finds the bot check off, without a password that could make an account", async () => {
  const stub = project(ready, { ...guarded, email: [422, { error_code: "weak_password" }] });
  let password;
  const problems = await checkEmail((url, options) => {
    const sent = JSON.parse(options.body ?? "{}");
    if (sent.email) password = sent.password;
    return stub(url, options);
  });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /CAPTCHA/);
  // Supabase never accepts fewer than 6 characters, whatever the project's setting.
  assert.ok(password.length < 6);
});

test("with email: phone sign-in left on is still found", async () => {
  const problems = await checkEmail(
    project({ ...ready, external: { ...ready.external, phone: true } }, guarded),
  );
  assert.deepEqual(problems, ["settings: phone sign-in is on"]);
});

test("without email: a bot check in front does not hide a closed project", async () => {
  assert.deepEqual(await check(project(closed, guarded)), []);
});
