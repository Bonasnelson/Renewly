import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

/**
 * For an outside monitor: 200 while the reminder job has run lately, 503 otherwise.
 * `storage` says whether the space for attached files is used up; it does not change the code.
 */
export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  let status = "down";
  let storage: "ok" | "full" | undefined;
  if (url && key) {
    const client = createClient(url, key, { auth: { persistSession: false } });
    const [{ data, error }, full] = await Promise.all([
      client.rpc("health").abortSignal(AbortSignal.timeout(5000)),
      client.rpc("storage_full").abortSignal(AbortSignal.timeout(5000)),
    ]);
    if (!error) status = data === "ok" ? "ok" : "late";
    // Left out until the attachments migration has run.
    if (!full.error) storage = full.data ? "full" : "ok";
  }
  return Response.json(
    { status, storage },
    { status: status === "ok" ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
