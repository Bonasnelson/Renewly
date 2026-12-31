// Email sign-in against a real, temporary Supabase: the behaviour the app relies on and a stand-in
// server cannot show. Needs `supabase start` and the variables of the end-to-end tests
// (.github/workflows/checks.yml). Run: node --test tests/auth/email-auth.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";

const {
  NEXT_PUBLIC_SUPABASE_URL: url,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishable,
  E2E_SUPABASE_SECRET_KEY: secret,
} = process.env;
// Failing, not skipping, so that a missing variable cannot pass. It creates users: local only.
assert.ok(url && publishable && secret, "needs the local Supabase's address and keys");
assert.ok(["localhost", "127.0.0.1"].includes(new URL(url).hostname), "only against a local Supabase");

const options = { auth: { flowType: "pkce", persistSession: false, autoRefreshToken: false } };
const browser = () => createClient(url, publishable, options);
const admin = createClient(url, secret, options).auth.admin;

const first = "first-made-up-password";
const second = "second-made-up-password";
const run = Date.now();

/** A query on the temporary database, reached as restore-check.sh does. */
const sql = (statement, address) =>
  execFileSync(
    "docker",
    ["exec", "-i", "supabase_db_renewly", "psql", "postgresql://postgres:postgres@127.0.0.1:5432/postgres", "-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1", "-v", `address=${address}`],
    { input: statement, encoding: "utf8" },
  ).trim();

/** A new address that the sign-up hook lets in. */
function listed(purpose) {
  const address = `auth-${purpose}-${run}@example.com`;
  sql("insert into public.allowed_emails (address) values (:'address')", address);
  return address;
}

async function confirmed(purpose) {
  const email = listed(purpose);
  assert.ifError((await admin.createUser({ email, password: first, email_confirm: true })).error);
  return email;
}

/** The token the emailed link would carry. */
function emailed(column, address) {
  const token = sql(`select ${column} from auth.users where email = :'address'`, address);
  assert.ok(token, `no ${column}`);
  return token;
}

const signInCode = async (email, password) =>
  (await browser().auth.signInWithPassword({ email, password })).error?.code ?? "in";

/** The session's "otp" entry, which lib/auth/email.ts reads as "came from an emailed link". */
async function otp(client, session) {
  const { data, error } = await client.auth.getClaims(session.access_token);
  assert.ifError(error);
  const entry = data.claims.amr?.find((one) => one.method === "otp");
  assert.ok(entry, `no otp in ${JSON.stringify(data.claims.amr)}`);
  assert.ok(Date.now() / 1000 - entry.timestamp < 600, "the otp entry is not fresh");
}

test("sign-up gives no session before the address is confirmed", async () => {
  const email = listed("new");
  const { data, error } = await browser().auth.signUp({ email, password: first });
  assert.ifError(error);
  assert.equal(data.session, null);
  assert.equal(await signInCode(email, first), "email_not_confirmed");
});

test("a confirmed and an unknown address get the same answer", async () => {
  const known = await confirmed("known");
  for (const email of [known, listed("unknown")]) {
    const { data, error } = await browser().auth.signUp({ email, password: second });
    assert.equal(error, null);
    assert.equal(data.session, null);
  }
  for (const email of [known, `auth-nobody-${run}@example.com`]) {
    assert.equal((await browser().auth.resetPasswordForEmail(email)).error, null);
    assert.equal(await signInCode(email, second), "invalid_credentials");
  }
});

test("a second sign-up keeps the first password and moves confirmation_sent_at", async () => {
  const email = listed("twice");
  const times = () =>
    sql("select extract(epoch from created_at), extract(epoch from confirmation_sent_at) from auth.users where email = :'address'", email)
      .split("|")
      .map(Number);

  assert.ifError((await browser().auth.signUp({ email, password: first })).error);
  const [created, sent] = times();
  await sleep(2000); // longer than the least time between two messages to one address (1 s here)
  assert.ifError((await browser().auth.signUp({ email, password: second })).error);
  const [createdAfter, sentAfter] = times();
  assert.equal(createdAfter, created);
  assert.ok(sentAfter - sent >= 1, `confirmation_sent_at moved by ${sentAfter - sent} s`);

  // The first password still works after confirming: why the confirm page asks for one.
  assert.ifError(
    (await browser().auth.verifyOtp({ type: "email", token_hash: emailed("confirmation_token", email) })).error,
  );
  assert.equal(await signInCode(email, second), "invalid_credentials");
  assert.equal(await signInCode(email, first), "in");
});

test("the confirm page's password replaces the one set at sign-up", async () => {
  const email = listed("confirm");
  assert.ifError((await browser().auth.signUp({ email, password: first })).error);

  const client = browser();
  const { data, error } = await client.auth.verifyOtp({ type: "email", token_hash: emailed("confirmation_token", email) });
  assert.ifError(error);
  await otp(client, data.session);
  // As confirmAction does. The same password is refused, which the app counts as success.
  assert.equal((await client.auth.updateUser({ password: first })).error?.code, "same_password");
  assert.ifError((await client.auth.updateUser({ password: second })).error);

  assert.equal(await signInCode(email, first), "invalid_credentials");
  assert.equal(await signInCode(email, second), "in");
});

test("a reset link gives an otp session, and the other sessions end", async () => {
  const email = await confirmed("reset");
  const other = browser();
  assert.ifError((await other.auth.signInWithPassword({ email, password: first })).error);

  const client = browser();
  assert.ifError((await client.auth.resetPasswordForEmail(email)).error);
  const { data, error } = await client.auth.verifyOtp({ type: "recovery", token_hash: emailed("recovery_token", email) });
  assert.ifError(error);
  await otp(client, data.session);
  // As resetPasswordAction does.
  assert.ifError((await client.auth.updateUser({ password: second })).error);
  assert.ifError((await client.auth.signOut({ scope: "others" })).error);

  assert.ok((await other.auth.refreshSession()).error, "the other session still works");
  assert.ifError((await client.auth.refreshSession()).error);
});
