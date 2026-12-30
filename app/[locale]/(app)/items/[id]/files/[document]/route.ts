// Sends the browser to a one-minute link to the file. The session is checked here as well.
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { downloadLink } from "@/lib/documents/store";
import { isId } from "@/lib/items/store";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ locale: string; id: string; document: string }> };

export async function GET(request: Request, { params }: Context) {
  const { locale, document } = await params;
  if (!hasLocale(routing.locales, locale) || !isId(document)) return new Response(null, { status: 404 });

  const client = await createClient();
  if (!client) return new Response(null, { status: 503 });
  if (!(await client.auth.getClaims()).data) return Response.redirect(`${new URL(request.url).origin}/${locale}`);

  const link = await downloadLink(client, document).catch(() => null);
  if (!link) return new Response(null, { status: 404 });
  return new Response(null, { status: 303, headers: { Location: link, "Cache-Control": "private, no-store" } });
}
