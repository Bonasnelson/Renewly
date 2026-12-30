import { createClient } from "@supabase/supabase-js";
import type { Instrumentation } from "next";

/**
 * Records a server fault as its kind, route and version. The message and the requested address
 * are left out: either can hold a name, an e-mail address or a calendar link's secret.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, _request, context) => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return;

  const name = error instanceof Error ? error.name : "";
  // The route file, such as /app/[locale]/(app)/items/page, without the parts that are not paths.
  const page = context.routePath
    .replace(/^\/app(?=\/)/, "")
    .replace(/\/\([^)]*\)/g, "")
    .replace(/\/(page|route)$/, "")
    .toLowerCase();

  const client = createClient(url, key, { auth: { persistSession: false } });
  // The same shapes report_error accepts, so an odd name or route is still counted.
  await client
    .rpc("report_error", {
      p_type: /^[A-Za-z0-9_.-]{1,60}$/.test(name) ? name : "Error",
      p_page: /^\/[a-z0-9/_[\]-]{0,100}$/.test(page) ? page : "/",
      p_version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) || "local",
    })
    .abortSignal(AbortSignal.timeout(5000));
};
