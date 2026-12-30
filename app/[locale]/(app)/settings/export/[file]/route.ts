// The data export. The proxy skips addresses with a dot, so this checks the session itself.
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { itemsCsv, occurrencesCsv, type ExportData } from "@/lib/export/data";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const csvType = "text/csv; charset=utf-8";
const files = new Map<string, { name: string; type: string; write: (data: ExportData) => string }>([
  ["renewly.json", { name: "renewly-data.json", type: "application/json; charset=utf-8", write: (data) => JSON.stringify(data, null, 2) }],
  ["items.csv", { name: "renewly-items.csv", type: csvType, write: itemsCsv }],
  ["dates.csv", { name: "renewly-dates.csv", type: csvType, write: occurrencesCsv }],
]);

export async function GET(request: Request, { params }: { params: Promise<{ locale: string; file: string }> }) {
  const { locale, file } = await params;
  const wanted = files.get(file);
  if (!wanted || !hasLocale(routing.locales, locale)) return new Response(null, { status: 404 });

  const client = await createClient();
  if (!client) return new Response(null, { status: 503 });
  if (!(await client.auth.getClaims()).data) return Response.redirect(`${new URL(request.url).origin}/${locale}`);

  // Row rules limit the function to the caller's own rows.
  const { data, error } = await client.rpc("export_data");
  if (error) return new Response(null, { status: 503 });
  // For the account log. A file is handed out even if this fails.
  await client.rpc("note_export");
  return new Response(wanted.write(data as ExportData), {
    headers: {
      "Content-Type": wanted.type,
      "Content-Disposition": `attachment; filename="${wanted.name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
