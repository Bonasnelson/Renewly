import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { ProfileStore } from "@/lib/auth/landing";

// No browser client: the session stays out of reach of scripts.
export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
} as const;

/** Null while the project's variables are not set. */
export async function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  const jar = await cookies();

  return createServerClient(url, key, {
    cookieOptions: sessionCookieOptions,
    cookies: {
      getAll: () => jar.getAll(),
      setAll(list) {
        try {
          for (const { name, value, options } of list) jar.set(name, value, options);
        } catch {
          // Pages cannot write cookies. Refreshing the session is the proxy's job.
        }
      },
    },
  });
}

/** What the first sign-in reads and saves, however the person signed in. */
export const profileStore = (supabase: NonNullable<Awaited<ReturnType<typeof createClient>>>): ProfileStore => ({
  read: async () => (await supabase.from("profiles").select("language, saved_at").maybeSingle()).data,
  save: async (language, timezone) =>
    (await supabase.rpc("save_profile", { language, timezone, theme: "system" })).error,
});
