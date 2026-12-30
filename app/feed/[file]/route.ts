// The private calendar feed. The file name is the secret, so the address is never logged.
import { calendarResponse, toCalendar } from "@/lib/calendar/feed";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const secret = file.endsWith(".ics") ? file.slice(0, -4) : "";
  if (!secret) return new Response(null, { status: 404 });

  // A calendar app sends no session, so this reads as a visitor.
  const client = await createClient();
  if (!client) return new Response(null, { status: 503 });
  const { data, error } = await client.rpc("read_feed", { p_secret: secret });
  if (error) {
    console.error("read_feed failed", error.code);
    // Not 404: a calendar app must not take an outage for a removed link.
    return new Response(null, { status: 503 });
  }
  if (!data) return new Response(null, { status: 404 });

  const calendar = toCalendar(data.entries, data.language, new URL(request.url).origin, new Date());
  return calendarResponse(calendar, { "Cache-Control": "private, max-age=900" });
}
