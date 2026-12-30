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

export const currencies = ["CAD", "USD", "EUR"] as const;

/** Passports and other documents, yearly or one-time items, and short rhythms. */
export const reminderSets = ["documents", "long", "short"] as const;
export type ReminderSet = (typeof reminderSets)[number];

/** "30, 7, 1" as numbers, or null when the database would refuse it. Empty means no reminder. */
export function reminderDays(text: string): number[] | null {
  const parts = text.split(/[\s,;]+/).filter(Boolean);
  if (parts.length > 10 || !parts.every((part) => /^\d{1,4}$/.test(part))) return null;
  const days = parts.map(Number);
  if (days.some((day) => day < 1 || day > 3650) || new Set(days).size !== days.length) return null;
  return days.sort((a, b) => b - a);
}

/** The parts of the Supabase client this screen uses. */
export type SettingsClient = {
  auth: {
    getUser(): PromiseLike<{ data: { user: object | null }; error: { status?: number } | null }>;
    signOut(options: { scope: "local" | "global" }): PromiseLike<{ error: object | null }>;
    getSession(): PromiseLike<{ data: { session: object | null } }>;
  };
  rpc(
    name: "save_profile",
    args: {
      language: string;
      timezone: string;
      theme: string;
      currency: string;
      reminder_time: string;
    } & Record<`reminder_days_${ReminderSet}`, number[]>,
  ): PromiseLike<{ error: { code?: string } | null }>;
  rpc(name: "sign_out_everywhere" | "delete_account"): PromiseLike<{ error: object | null }>;
};

export type SaveResult = "saved" | "failed" | "zone" | "signed-out" | `days-${ReminderSet}`;

export async function saveProfile(client: SettingsClient, data: FormData): Promise<SaveResult> {
  const language = data.get("language");
  const timezone = data.get("timezone");
  const theme = data.get("theme");
  const currency = data.get("currency");
  const time = data.get("reminder_time");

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
      !themes.some((known) => known === theme) ||
      !currencies.some((known) => known === currency) ||
      typeof time !== "string" ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
    ) {
      return "failed";
    }

    const days = {} as Record<`reminder_days_${ReminderSet}`, number[]>;
    for (const set of reminderSets) {
      const list = reminderDays(String(data.get(`reminder_days_${set}`) ?? "-"));
      if (!list) return `days-${set}`;
      days[`reminder_days_${set}`] = list;
    }

    const { error } = await client.rpc("save_profile", {
      language,
      timezone,
      theme: theme as Theme,
      currency: currency as string,
      reminder_time: time,
      ...days,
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

/** Removes every push address first, then ends every session; other devices follow within one hour. */
export async function signOutAll(client: SettingsClient): Promise<boolean> {
  try {
    if ((await client.rpc("sign_out_everywhere")).error) return false;
    // Unlike a local sign-out, an error here can leave other devices signed in.
    return !(await client.auth.signOut({ scope: "global" })).error;
  } catch {
    return false;
  }
}

/** The word typed before deleting an account, in any case. */
export const confirms = (typed: unknown, word: string): boolean =>
  typeof typed === "string" && typed.trim().toLocaleUpperCase() === word.toLocaleUpperCase();

/** Removes the account and everything in it, then the now dead session on this device. */
export async function deleteEverything(client: SettingsClient): Promise<boolean> {
  try {
    if ((await client.rpc("delete_account")).error) return false;
  } catch {
    return false;
  }
  await signOutHere(client);
  return true;
}
