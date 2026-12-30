import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

export default createMiddleware(routing);

// Everything except server routes (/api, /auth) and files (anything with a dot).
export const config = { matcher: "/((?!api|auth|_next|_vercel|.*\\..*).*)" };
