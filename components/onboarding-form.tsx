"use client";

import { unstable_rethrow } from "next/navigation";
import { useTranslations } from "next-intl";
import { startTransition, useActionState } from "react";
import { finishOnboarding, skipOnboarding } from "@/app/[locale]/(app)/onboarding/actions";
import { currencies, reminderSets, zoneOptions, type ReminderSet, type SaveResult, type Theme } from "@/lib/settings/settings";
import { button, field, primary, tile } from "./item-styles";
import { Select, zoneName } from "./settings-form";

type Props = {
  locale: string;
  profile: {
    language: string;
    timezone: string;
    theme: Theme;
    currency: string;
    reminder_time: string;
  } & Record<`reminder_days_${ReminderSet}`, number[]>;
};

/** The first visit: four choices, already suggested, then the first item. */
export function OnboardingForm({ locale, profile }: Props) {
  const t = useTranslations("settings");
  const [result, save, saving] = useActionState(async (_: SaveResult | null, data: FormData): Promise<SaveResult> => {
    try {
      return await finishOnboarding(data);
    } catch (error) {
      unstable_rethrow(error); // redirects
      return "failed";
    }
  }, null);

  return (
    <>
      <h1 className="mb-2 text-lead min-[701px]:text-h1">{t("onboarding.title")}</h1>
      <p className="mb-5 max-w-160 text-muted">{t("onboarding.intro")}</p>
      <form
        className={`${tile} flex max-w-160 flex-col gap-4`}
        // Not `action`: React would reset the form, losing the choices after a failed save.
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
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
        <Select label={t("timezone")} name="timezone" defaultValue={profile.timezone} invalid={!saving && result === "zone"}>
          {zoneOptions(profile.timezone).map((zone) => (
            <option key={zone} value={zone}>
              {zoneName(zone)}
            </option>
          ))}
        </Select>
        <label className="flex flex-col gap-1">
          {t("reminderTime")}
          <input type="time" name="reminder_time" required defaultValue={profile.reminder_time.slice(0, 5)}
            className={`${field} focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent`} />
        </label>
        <Select label={t("currency")} name="currency" defaultValue={profile.currency}>
          {currencies.map((currency) => (
            <option key={currency} value={currency}>
              {currency}
            </option>
          ))}
        </Select>
        {/* Not asked here: saved as they are, changeable in Settings. */}
        <input type="hidden" name="theme" value={profile.theme} />
        {reminderSets.map((set) => (
          <input key={set} type="hidden" name={`reminder_days_${set}`} value={profile[`reminder_days_${set}`].join(", ")} />
        ))}
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={saving} className={primary}>
            {saving ? t("saving") : t("onboarding.next")}
          </button>
          <button type="button" disabled={saving} className={button} onClick={() => startTransition(() => skipOnboarding(locale))}>
            {t("onboarding.skip")}
          </button>
        </div>
        <p role="alert" className="font-semibold text-warning empty:hidden">
          {!saving && result === "failed" && t("failed")}
          {!saving && result === "zone" && t("failedZone")}
        </p>
      </form>
    </>
  );
}
