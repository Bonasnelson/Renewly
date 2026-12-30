import { NextRequest, NextResponse } from "next/server";
import { isPrivate } from "@/lib/auth/return-path";
import { refreshSession } from "@/lib/supabase/proxy";

/**
 * Renews the session and keeps signed-out visitors off private pages. It is the first check,
 * not the only one: the database's row rules protect the data.
 */
export async function guard(
  request: NextRequest,
  route: (request: NextRequest) => NextResponse,
): Promise<NextResponse> {
  const session = await refreshSession(request);
  const { pathname, search } = request.nextUrl;
  const closed = isPrivate(pathname);

  let response: NextResponse;
  if (closed && !session.signedIn) {
    const signIn = new URL(`/${pathname.split("/")[1]}`, request.url);
    signIn.searchParams.set("next", pathname + search);
    response = NextResponse.redirect(signIn);
  } else {
    response = route(request); // after the refresh, so pages read the new cookies
  }

  session.apply(response);
  if (closed) response.headers.set("Cache-Control", "private, no-store");
  return response;
}
