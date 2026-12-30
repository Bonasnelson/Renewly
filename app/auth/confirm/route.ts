import { confirmTarget } from "@/lib/auth/email";

/** The link in the account emails. */
export function GET(request: Request) {
  return new Response(null, {
    status: 303,
    headers: { Location: confirmTarget(new URL(request.url).searchParams), "Cache-Control": "no-store" },
  });
}
