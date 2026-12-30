import { returnPath } from "@/lib/auth/return-path";

export type Profile = { language: string; saved_at: string | null };
export type ProfileStore = {
  read(): Promise<Profile | null>;
  save(language: string, timezone: string): Promise<{ code?: string } | null>;
};
export type Visit = { locale: string; browserLanguage: string; timezone: string; next?: string };

const FALLBACK_ZONE = "America/Toronto";

/** Until the first save, the profile's language is only the database's default. */
export const homePath = (profile: Profile | null, locale: string) =>
  `/${profile?.saved_at ? profile.language : locale}/dashboard`;

/** Where to go after sign-in. On the first one, the profile gets the browser's language and timezone. */
export async function landingPath(store: ProfileStore, visit: Visit): Promise<string> {
  let profile = await store.read();
  if (profile && !profile.saved_at) {
    let error = await store.save(visit.browserLanguage, visit.timezone || FALLBACK_ZONE);
    if (error?.code === "22023") error = await store.save(visit.browserLanguage, FALLBACK_ZONE);
    // A failed save is tried again at the next sign-in; it must not undo this one.
    if (!error) profile = { language: visit.browserLanguage, saved_at: new Date().toISOString() };
  }
  return returnPath(visit.next) ?? homePath(profile, visit.locale);
}
