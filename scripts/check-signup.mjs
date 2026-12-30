// Proves that a hosted project refuses the sign-ups it should. Run it once per project:
//   node --env-file=.env.local scripts/check-signup.mjs           before email sign-in: all refused
//   node --env-file=.env.local scripts/check-signup.mjs --email   after docs/setup.md section 10
// With --email, email sign-in must be on, ask for confirmation and be behind the CAPTCHA.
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

/** Returns what is wrong; an empty list means the project is as expected. */
export async function checkSignUp(url, key, fetcher = fetch, { email = false } = {}) {
  const problems = [];
  const headers = { apikey: key, "content-type": "application/json" };

  // The settings show a provider left on even while "Allow new users to sign up" is off.
  const response = await fetcher(`${url}/auth/v1/settings`, { headers });
  const settings = response.ok ? await response.json() : {};
  for (const [kind, name] of Object.entries(settingNames)) {
    // Anything but a plain "false" fails, so an unreadable answer never passes.
    const wanted = email && kind === "email";
    if (settings.external?.[name] !== wanted) {
      const found = wanted ? "off" : "on";
      problems.push(
        response.ok ? `settings: ${kind} sign-in is ${found}` : `settings: cannot read ${kind} (${response.status})`,
      );
    }
  }
  // "Autoconfirm" is "Confirm email" turned off: anyone could take someone else's address.
  if (email && response.ok && settings.mailer_autoconfirm !== false) {
    problems.push("settings: an address does not have to be confirmed. Turn Confirm email on.");
  }

  for (const [kind, refusal, identity] of attempts) {
    const expected = email && kind === "email";
    // Too short for any project (Supabase's floor is 6), so this attempt cannot make an account.
    const sent = expected ? { ...identity(), password: "short" } : identity();
    const answer = await fetcher(`${url}/auth/v1/signup`, { method: "POST", headers, body: JSON.stringify(sent) });
    if (answer.ok) {
      problems.push(`${kind}: sign-up succeeded and an account was created. Delete it in Authentication > Users.`);
      continue;
    }
    const body = await answer.json().catch(() => ({}));
    const code = body.error_code ?? body.code;
    if (expected) {
      if (code !== "captcha_failed") {
        problems.push(`email: the CAPTCHA is not proven on (${answer.status} ${code}). See docs/setup.md, section 10.`);
      }
      continue;
    }
    // A refusal by the address list means the provider is on, so it proves nothing. The CAPTCHA
    // answers before the provider does; the settings above show whether that one is off.
    if (code !== refusal && code !== "signup_disabled" && code !== "captcha_failed") {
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
  const email = process.argv.includes("--email");
  const problems = await checkSignUp(url, key, fetch, { email });
  for (const problem of problems) console.error(problem);
  if (!email && problems.includes("settings: email sign-in is on")) {
    console.error("If email sign-in was set up on purpose (docs/setup.md, section 10), run with --email.");
  }
  const passed = email
    ? "email sign-up needs a confirmed address and passes the CAPTCHA; phone and anonymous sign-up are refused"
    : "email, phone and anonymous sign-up are refused";
  console.log(`${new URL(url).host}: ${problems.length ? "FAILED" : passed}`);
  process.exitCode = problems.length ? 1 : 0;
}
