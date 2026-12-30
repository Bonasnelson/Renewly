// Where the tests run. CI sets these for its temporary Supabase; without them a fake one is used.
export const fake = !process.env.NEXT_PUBLIC_SUPABASE_URL;
export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "http://127.0.0.1:54998";
export const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_fake";
export const secretKey = process.env.E2E_SUPABASE_SECRET_KEY || "sb_secret_fake";
export const baseURL = "http://localhost:3126";

// The tests create users and write data: never against a hosted project.
if (!["localhost", "127.0.0.1"].includes(new URL(supabaseUrl).hostname)) {
  throw new Error("End-to-end tests run only against a local Supabase.");
}
