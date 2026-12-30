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
