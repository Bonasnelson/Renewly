import { routing } from "@/i18n/routing";

const locale = `(?:${routing.locales.join("|")})`;
const PRIVATE = new RegExp(`^/${locale}/(?:dashboard|analytics|items|calendar|notifications|settings)(?:/|$)`);
// Stricter than PRIVATE: no dot, colon or second slash, so nothing can lead outside Renewly.
const RETURN = new RegExp(`^/${locale}/(?:dashboard|analytics|items|calendar|notifications|settings)(?:/[\\w-]+)*(?:\\?[\\w=&%-]*)?$`);

export function isPrivate(pathname: string): boolean {
  try {
    return PRIVATE.test(decodeURIComponent(pathname));
  } catch {
    return false; // not an address any page answers to
  }
}

export function returnPath(value: unknown): string | undefined {
  return typeof value === "string" && RETURN.test(value) ? value : undefined;
}
