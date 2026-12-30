import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";

export const themes = ["system", "light", "dark"] as const;
export type Theme = (typeof themes)[number];

const zones = [
  "America/St_Johns",
  "America/Halifax",
  "America/Toronto",
  "America/Winnipeg",
  "America/Regina",
  "America/Edmonton",
  "America/Vancouver",
];

/** The browser's zone at first sign-in may not be in the list; it must survive a Save. */
export const zoneOptions = (saved: string) => (zones.includes(saved) ? zones : [...zones, saved]);

/** The parts of the Supabase client this screen uses. */
export type SettingsClient = {
  auth: {
    getUser(): PromiseLike<{ data: { user: object | null }; error: { status?: number } | null }>;
    signOut(options: { scope: "local" }): PromiseLike<{ error: object | null }>;
    getSession(): PromiseLike<{ data: { session: object | null } }>;
  };
  rpc(
    name: "save_profile",
    args: { language: string; timezone: string; theme: string },
  ): PromiseLike<{ error: { code?: string } | null }>;
};

export type SaveResult = "saved" | "failed" | "zone" | "signed-out";

export async function saveProfile(client: SettingsClient, data: FormData): Promise<SaveResult> {
  const language = data.get("language");
  const timezone = data.get("timezone");
  const theme = data.get("theme");

  try {
    const { data: auth, error: authError } = await client.auth.getUser();
    if (!auth.user) {
      // Status 0 or 5xx: the auth server did not answer, which says nothing about the session.
      const unreachable = authError?.status === 0 || (authError?.status ?? 0) >= 500;
      return unreachable ? "failed" : "signed-out";
    }

    if (
      typeof language !== "string" ||
      !hasLocale(routing.locales, language) ||
      typeof timezone !== "string" ||
      !timezone ||
      !themes.some((known) => known === theme)
    ) {
      return "failed";
    }

    const { error } = await client.rpc("save_profile", {
      language,
      timezone,
      theme: theme as Theme,
    });
    if (!error) return "saved";
    return error.code === "22023" ? "zone" : "failed";
  } catch {
    return "failed";
  }
}

/** Ends this device's session only; the library's default signs out every device. */
export async function signOutHere(client: SettingsClient): Promise<boolean> {
  try {
    const { error } = await client.auth.signOut({ scope: "local" });
    // The library usually drops the session even when the server call fails.
    return !error || !(await client.auth.getSession()).data.session;
  } catch {
    return false;
  }
}
