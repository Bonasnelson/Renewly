import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

/** For an outside monitor: 200 while the reminder job has run lately, 503 otherwise. */
export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  let status = "down";
  if (url && key) {
    const { data, error } = await createClient(url, key, { auth: { persistSession: false } })
      .rpc("health")
      .abortSignal(AbortSignal.timeout(5000));
    if (!error) status = data === "ok" ? "ok" : "late";
  }
  return Response.json(
    { status },
    { status: status === "ok" ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
