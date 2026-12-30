// One item as a calendar file. The proxy skips addresses with a dot, so this checks the session itself.
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { calendarResponse, itemEntries, toCalendar } from "@/lib/calendar/feed";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) return new Response(null, { status: 404 });

  const client = await createClient();
  if (!client) return new Response(null, { status: 503 });
  const origin = new URL(request.url).origin;
  if (!(await client.auth.getClaims()).data) return Response.redirect(`${origin}/${locale}`);

  try {
    const entries = await itemEntries(client, id);
    if (!entries) return new Response(null, { status: 404 });
    return calendarResponse(toCalendar(entries, locale, origin, new Date()), {
      "Cache-Control": "private, no-store",
      "Content-Disposition": 'attachment; filename="renewly.ics"',
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}
