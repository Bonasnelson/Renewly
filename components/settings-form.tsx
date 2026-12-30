"use client";

import { unstable_rethrow } from "next/navigation";
import { useTranslations } from "next-intl";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { saveSettings, signOut } from "@/app/[locale]/(app)/settings/actions";
import {
  currencies,
  reminderSets,
  themes,
  zoneOptions,
  type ReminderSet,
  type SaveResult,
  type Theme,
} from "@/lib/settings/settings";
import { forgetCopy } from "@/lib/offline/copy";
import { leavePush } from "@/lib/push/browser";
import { useOnline } from "./offline";
import { SignOutEverywhere } from "./sign-out-everywhere";

type Props = {
  locale: string;
  email: string;
  profile: {
    language: string;
    timezone: string;
    theme: Theme;
    currency: string;
    reminder_time: string;
  } & Record<`reminder_days_${ReminderSet}`, number[]>;
  justSaved: boolean;
};

const button =
  "min-h-11 self-start rounded-full border-[1.5px] px-5 font-semibold transition-transform duration-160 ease-standard active:scale-[.97] disabled:opacity-60";

const themeText = { system: "themeSystem", light: "themeLight", dark: "themeDark" } as const;

export const zoneName = (zone: string) =>
  zone === "America/St_Johns" ? "St. John’s" : zone.split("/").at(-1)!.replaceAll("_", " ");

const setText = { documents: "daysDocuments", long: "daysLong", short: "daysShort" } as const;

const field =
  "min-h-11 w-full rounded-md border-[1.5px] border-control bg-surface px-3 aria-invalid:border-warning";

export function Select({ label, invalid, ...props }: React.ComponentProps<"select"> & { label: string; invalid?: boolean }) {
  return (
    <label className="flex flex-col gap-1">
      {label}
      <span className="relative flex">
        <select
          {...props}
          aria-invalid={invalid || undefined}
          className="min-h-11 w-full appearance-none rounded-md border-[1.5px] border-control bg-surface pr-10 pl-3 aria-invalid:border-warning"
        />
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 fill-none stroke-current stroke-2"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </span>
    </label>
  );
}

export function SettingsForm({ locale, email, profile, justSaved }: Props) {
  const t = useTranslations("settings");
  const form = useRef<HTMLFormElement>(null);
  const online = useOnline();
  // Hides an old message as soon as a choice changes.
  const [edited, setEdited] = useState(false);

  const [result, save, saving] = useActionState(
    async (_: SaveResult | null, data: FormData): Promise<SaveResult> => {
      try {
        return await saveSettings(locale, data);
      } catch (error) {
        unstable_rethrow(error); // redirects
        return "failed";
      }
    },
    justSaved ? "saved" : null,
  );
  const [signOutResult, leave, leaving] = useActionState(async () => {
    try {
      forgetCopy();
      return await signOut(locale, await leavePush());
    } catch (error) {
      unstable_rethrow(error);
      return "failed" as const;
    }
  }, null);

  useEffect(() => {
    const name = result === "zone" ? "timezone" : result?.startsWith("days-") && result.replace("days-", "reminder_days_");
    if (name) form.current?.querySelector<HTMLElement>(`[name=${name}]`)?.focus();
  }, [result, saving]);

  const message = saving || edited ? null : result;

  return (
    <section className="flex max-w-160 flex-col rounded-lg bg-surface p-4 min-[701px]:p-5">
      <form
        ref={form}
        className="flex flex-col gap-4"
        onChange={() => setEdited(true)}
        // Not `action`: React would reset the form, losing the choices after a failed save.
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          setEdited(false);
          startTransition(() => save(data));
        }}
      >
        <Select label={t("language")} name="language" defaultValue={profile.language}>
          <option value="en" lang="en">
            English
          </option>
          <option value="fr" lang="fr">
            Français
          </option>
        </Select>
        <Select label={t("timezone")} name="timezone" defaultValue={profile.timezone} invalid={message === "zone"}>
          {zoneOptions(profile.timezone).map((zone) => (
            <option key={zone} value={zone}>
              {zoneName(zone)}
            </option>
          ))}
        </Select>
        <Select label={t("theme")} name="theme" defaultValue={profile.theme}>
          {themes.map((theme) => (
            <option key={theme} value={theme}>
              {t(themeText[theme])}
            </option>
          ))}
        </Select>
        <Select label={t("currency")} name="currency" defaultValue={profile.currency}>
          {currencies.map((currency) => (
            <option key={currency} value={currency}>
              {currency}
            </option>
          ))}
        </Select>

        <h2 className="mt-3 text-h2">{t("reminders")}</h2>
        <label className="flex flex-col gap-1">
          {t("reminderTime")}
          <input type="time" name="reminder_time" required defaultValue={profile.reminder_time.slice(0, 5)}
            // The focus sits on the hour or minute inside, which the page-wide outline misses.
            className={`${field} focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent`} />
        </label>
        <p id="days-help" className="text-muted">
          {t("daysHelp")}
        </p>
        {reminderSets.map((set) => (
          <label key={set} className="flex flex-col gap-1">
            {t(setText[set])}
            <input
              type="text"
              name={`reminder_days_${set}`}
              defaultValue={profile[`reminder_days_${set}`].join(", ")}
              aria-describedby="days-help"
              aria-invalid={message === `days-${set}` || undefined}
              className={field}
            />
          </label>
        ))}

        <button type="submit" disabled={saving || !online} className={`${button} border-text bg-text text-background`}>
          {saving ? t("saving") : t("save")}
        </button>
        <p role="status" className="empty:hidden">
          {message === "saved" && t("saved")}
        </p>
        <p role="alert" className="font-semibold text-warning empty:hidden">
          {message === "failed" && t("failed")}
          {message === "zone" && t("failedZone")}
          {message?.startsWith("days-") && t("failedDays")}
        </p>
      </form>

      <h2 className="mt-7 text-h2">{t("account")}</h2>
      <p className="mt-1 wrap-anywhere text-muted">{t("signedInAs", { email })}</p>
      <form action={leave} className="mt-3 flex flex-col gap-2">
        <button type="submit" disabled={leaving} className={`${button} border-control`}>
          {leaving ? t("signingOut") : t("signOut")}
        </button>
        <p role="alert" className="font-semibold text-warning empty:hidden">
          {!leaving && signOutResult === "failed" && t("signOutFailed")}
        </p>
      </form>
      <SignOutEverywhere locale={locale} />
    </section>
  );
}
