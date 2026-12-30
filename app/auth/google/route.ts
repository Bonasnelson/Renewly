import { cookies } from "next/headers";
import { landingPath } from "@/lib/auth/landing";
import { handleSignIn, SIGN_IN_COOKIE, signInCookie } from "@/lib/supabase/sign-in";
import { createClient } from "@/lib/supabase/server";

/** Receives Google's token: posted by our popup form, or by Google in full-page mode. */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => new FormData());
  const field = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value : undefined;
  };
  const jar = await cookies();
  const supabase = await createClient();

  const location = await handleSignIn(
    {
      fields: { credential: field("credential"), g_csrf_token: field("g_csrf_token") },
      cookie: jar.get(SIGN_IN_COOKIE)?.value,
      csrfCookie: jar.get("g_csrf_token")?.value,
      origin: request.headers.get("origin"),
      host: request.headers.get("host"),
    },
    async (token, nonce) => {
      jar.set(SIGN_IN_COOKIE, "", signInCookie(0)); // one use
      if (!supabase) return { message: "not configured" };
      const { error } = await supabase.auth.signInWithIdToken({ provider: "google", token, nonce });
      return error;
    },
    (visit) =>
      landingPath(
        {
          read: async () =>
            (await supabase!.from("profiles").select("language, saved_at").maybeSingle()).data,
          save: async (language, timezone) =>
            (await supabase!.rpc("save_profile", { language, timezone, theme: "system" })).error,
        },
        visit,
      ),
  );

  return new Response(null, {
    status: 303,
    headers: { Location: location, "Cache-Control": "no-store" },
  });
}
