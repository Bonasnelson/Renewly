import createMiddleware from "next-intl/middleware";
import type { NextRequest } from "next/server";
import { routing } from "./i18n/routing";
import { guard } from "./lib/auth/guard";

const intl = createMiddleware(routing);

export default function proxy(request: NextRequest) {
  return guard(request, intl);
}

// Everything except server routes (/api, /auth) and files (anything with a dot).
export const config = { matcher: "/((?!api|auth|_next|_vercel|.*\\..*).*)" };
