import { createServerClient, type CookieOptions } from "@supabase/ssr";
import type { NextRequest, NextResponse } from "next/server";
import { sessionCookieOptions } from "@/lib/supabase/server";

/** Renews an expired session. `apply` must be called on whatever response is sent. */
export async function refreshSession(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const cookies: { name: string; value: string; options: CookieOptions }[] = [];
  const headers: Record<string, string> = {};
  let signedIn = false;

  if (url && key) {
    const supabase = createServerClient(url, key, {
      cookieOptions: sessionCookieOptions,
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(list, extra) {
          for (const cookie of list) request.cookies.set(cookie.name, cookie.value);
          cookies.push(...list);
          Object.assign(headers, extra);
        },
      },
    });
    signedIn = Boolean((await supabase.auth.getClaims()).data);
  }

  return {
    signedIn,
    apply(response: NextResponse) {
      for (const { name, value, options } of cookies) response.cookies.set(name, value, options);
      // Keeps a response that carries a session out of shared caches.
      for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
    },
  };
}
