// Proves that a hosted project refuses email, phone and anonymous sign-up. Run it once per project:
//   node --env-file=.env.local scripts/check-signup.mjs
// It needs only the public address and publishable key. It tries each sign-up with a made-up
// identity, so a project that is wrongly open can gain one test account, which the output reports.
import { fileURLToPath } from "node:url";

const password = "made-up-check-password";
const attempts = [
  ["email", "email_provider_disabled", () => ({ email: `signup-check-${Date.now()}@example.com`, password })],
  // 555-0100 to 555-0199 are reserved for fiction.
  ["phone", "phone_provider_disabled", () => ({ phone: "+15555550100", password })],
  ["anonymous", "anonymous_provider_disabled", () => ({})],
];
const settingNames = { email: "email", phone: "phone", anonymous: "anonymous_users" };

/** Returns what is wrong; an empty list means all three are refused. */
export async function checkSignUp(url, key, fetcher = fetch) {
  const problems = [];
  const headers = { apikey: key, "content-type": "application/json" };

  // The settings show a provider left on even while "Allow new users to sign up" is off.
  const response = await fetcher(`${url}/auth/v1/settings`, { headers });
  const settings = response.ok ? await response.json() : {};
  for (const [kind, name] of Object.entries(settingNames)) {
    // Anything but a plain "false" fails, so an unreadable answer never passes.
    if (settings.external?.[name] !== false) {
      problems.push(
        response.ok ? `settings: ${kind} sign-in is on` : `settings: cannot read ${kind} (${response.status})`,
      );
    }
  }

  for (const [kind, refusal, identity] of attempts) {
    const answer = await fetcher(`${url}/auth/v1/signup`, { method: "POST", headers, body: JSON.stringify(identity()) });
    if (answer.ok) {
      problems.push(`${kind}: sign-up succeeded and an account was created. Delete it in Authentication > Users.`);
      continue;
    }
    const body = await answer.json().catch(() => ({}));
    const code = body.error_code ?? body.code;
    // Only these two answers mean "closed". A refusal by the address list means the provider is on.
    if (code !== refusal && code !== "signup_disabled") {
      problems.push(`${kind}: not proven closed (${answer.status} ${code})`);
    }
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key } = process.env;
  if (!url || !key) {
    console.error("Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.");
    process.exit(2);
  }
  const problems = await checkSignUp(url, key);
  for (const problem of problems) console.error(problem);
  console.log(`${new URL(url).host}: ${problems.length ? "FAILED" : "email, phone and anonymous sign-up are refused"}`);
  process.exitCode = problems.length ? 1 : 0;
}
