"use client";

import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { startTransition, useActionState, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { saveItem, type FormState } from "@/app/[locale]/(app)/items/actions";
import {
  categories,
  dueTypes,
  intervalRange,
  suggestedDays,
  suggestedType,
  units,
  type Category,
  type NamedSet,
  type Unit,
} from "@/lib/items/items";
import type { ItemDetails, Profile } from "@/lib/items/store";
import { currencies } from "@/lib/settings/settings";
import { Select } from "./item-select";
import { button, dateField, field, primary, tile } from "./item-styles";
import { useOnline } from "./offline";
import type { OwnCategory, OwnField } from "@/lib/items/custom";

type Props = {
  locale: string;
  profile: Profile;
  /** "YYYY-MM-DD HH:MM" in the user's timezone. */
  now: string;
  /** Absent when adding. */
  saved?: ItemDetails;
  sets: NamedSet[];
  /** The user's categories and fields with this item's values; null when they could not be read. */
  custom: [{ categories: OwnCategory[]; fields: OwnField[] }, Record<string, string>] | null;
};

const before = (date: string, days: number) => new Date(Date.parse(date) - days * 86_400_000).toISOString().slice(0, 10);

export function ItemForm({ locale, profile, now, saved, sets, custom }: Props) {
  const t = useTranslations("items");
  const format = useFormatter();
  const item = saved?.item;
  const form = useRef<HTMLFormElement>(null);
  const online = useOnline();
  // Made once, so a second press of Save is the same item to the database.
  const newId = useRef<string>(undefined);

  const savedRepeat = !item?.recurrence_unit
    ? ""
    : item.recurrence_interval === 1 && (item.recurrence_unit === "month" || item.recurrence_unit === "year")
      ? item.recurrence_unit
      : "custom";
  const [category, setCategory] = useState<Category>(item?.category ?? "subscriptions");
  const [dueType, setDueType] = useState(item?.due_type);
  const [dueDate, setDueDate] = useState(item?.due_date ?? "");
  const [repeat, setRepeat] = useState<string>(savedRepeat);
  const [every, setEvery] = useState(String(item?.recurrence_interval ?? 3));
  const [unit, setUnit] = useState<Unit>(item?.recurrence_unit ?? "month");
  const [autoRenew, setAutoRenew] = useState(item?.auto_renew ?? false);
  const [anchor, setAnchor] = useState("");
  const [notice, setNotice] = useState(String(item?.notice_days ?? ""));
  const [setId, setSetId] = useState("");
  const [cost, setCost] = useState(String(item?.cost ?? ""));
  const [intro, setIntro] = useState<{ ends: string; after: string }>();
  // Before the page is interactive, Save would reload it and lose what was typed.
  const ready = useSyncExternalStore(() => () => {}, () => true, () => false);

  const [result, save, saving] = useActionState(
    async (_: (FormState & { date: string }) | null, data: FormData) => {
      const date = String(data.get("due_date"));
      try {
        const id = item?.id ?? (newId.current ??= crypto.randomUUID());
        const state = await saveItem(locale, id, item?.version ?? null, data);
        if (state.nextDate) {
          setDueDate(state.nextDate.date);
          setAnchor(`${state.nextDate.date}/${state.nextDate.anchorDay}`);
        }
        return { ...state, date };
      } catch (error) {
        unstable_rethrow(error); // redirects
        return { errors: [], notice: "failed" as const, date };
      }
    },
    null,
  );

  useEffect(() => {
    const wrong = form.current?.querySelector<HTMLElement>("[aria-invalid=true]");
    wrong?.focus();
  }, [result]);

  const invalid = (name: string) => result?.errors.includes(name as never) || undefined;
  const dateNotice = result?.notice === "past" || result?.notice === "nextDate";
  const error = (name: (typeof result & object)["errors"][number]) =>
    invalid(name) && (
      <p id={`${name}-error`} className="text-small font-semibold text-warning">
        {t(`errors.${name}`, { min: intervalRange[unit][0], max: intervalRange[unit][1] })}
      </p>
    );

  const interval = repeat === "custom" ? Number(every) : repeat ? 1 : null;
  const repeatUnit = repeat === "custom" ? unit : repeat === "month" || repeat === "year" ? repeat : null;
  const auto = repeatUnit !== null && autoRenew;

  // Saved reminders stay ticked until what the suggestions depend on changes.
  const signature = [category, repeatUnit, interval, auto].join();
  const unchanged =
    item && signature === [item.category, item.recurrence_unit, item.recurrence_interval, item.auto_renew].join();
  const rules = (saved?.rules ?? []).map((rule) => ({ days: rule.days_before, time: rule.remind_at.slice(0, 5) }));
  const suggestions = suggestedDays(category, repeatUnit, interval, auto, profile.sets)
    .filter((days) => !rules.some((rule) => rule.days === days))
    .map((days) => ({ days, time: "" }));
  const set = sets.find((one) => one.id === setId);
  // A chosen set replaces what is offered; its days and time are copied, the set itself is not kept.
  const offered = set
    ? set.days.map((days) => ({ days, time: set.time ?? "" }))
    : [...rules, ...suggestions].sort((a, b) => b.days - a.days);
  const chosen = (saved?.reminders ?? []).filter((reminder) => reminder.source === "chosen");
  // Days before count from here: the last day to cancel when there is a notice period.
  const noticeDays = /^\d{1,3}$/.test(notice.trim()) && Number(notice) <= 365 ? Number(notice) : 0;
  const cancelBy = dueDate && noticeDays ? before(dueDate, noticeDays) : dueDate;

  const check = "flex min-h-11 items-center gap-3";
  const [own, values] = custom ?? [null, {} as Record<string, string>];
  const hasMore = Boolean(item?.provider || item?.cancel_steps || item?.cancel_url || item?.risk_override || item?.custom_category_id || Object.keys(values).length);
  const moreError = (["provider", "cancel_steps", "cancel_url", "risk", "custom_category_id", "fields"] as const).some(invalid);
  // A cost typed after the introductory price ended replaces it: sending it back would apply it again.
  const replaced = Boolean(item?.intro_ends && item.intro_ends < now.slice(0, 10)) && cost !== String(item?.cost ?? "");
  const { ends, after } = intro ?? (replaced ? { ends: "", after: "" } : { ends: item?.intro_ends ?? "", after: String(item?.price_after ?? "") });

  return (
    <form
      ref={form}
      method="post"
      noValidate
      className={`${tile} flex max-w-160 flex-col gap-4`}
      // Not `action`: React would reset the form, losing what was typed after a refusal.
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => save(data));
      }}
    >
      <input type="hidden" name="saved_date" value={item?.due_date ?? ""} />
      <input type="hidden" name="accepted_date" value={result?.notice === "past" ? result.date : ""} />
      <input type="hidden" name="anchor" value={anchor} />

      <label className="flex flex-col gap-1">
        {t("name")}
        <input name="name" maxLength={120} autoComplete="off" defaultValue={item?.name} aria-invalid={invalid("name")} aria-describedby="name-error" className={field} />
      </label>
      {error("name")}

      <Select label={t("category")} name="category" value={category} onChange={(event) => setCategory(event.target.value as Category)}>
        {categories.map((value) => (
          <option key={value} value={value}>{t(`categories.${value}`)}</option>
        ))}
      </Select>

      <div className="grid gap-4 min-[500px]:grid-cols-2">
        <label className="flex flex-col gap-1">
          {t("dueDate")}
          <input type="date" name="due_date" min="1900-01-01" max="2199-12-31" value={dueDate} onChange={(event) => setDueDate(event.target.value)} aria-invalid={invalid("due_date") || dateNotice || undefined} aria-describedby="due_date-error date-notice" className={dateField} />
        </label>
        <Select label={t("dueType")} name="due_type" value={dueType ?? suggestedType(category)} onChange={(event) => setDueType(event.target.value as typeof dueType)}>
          {dueTypes.map((value) => (
            <option key={value} value={value}>{t(`types.${value}`)}</option>
          ))}
        </Select>
      </div>
      {error("due_date")}
      <p id="date-notice" role="alert" className="font-semibold text-warning empty:hidden">
        {!saving && dateNotice && t(`errors.${result.notice!}`, { min: 0, max: 0 })}
      </p>

      <Select label={t("repeats")} name="repeat" value={repeat} onChange={(event) => setRepeat(event.target.value)}>
        <option value="">{t("never")}</option>
        <option value="month">{t("monthly")}</option>
        <option value="year">{t("yearly")}</option>
        <option value="custom">{t("custom")}</option>
      </Select>
      {repeat === "custom" && (
        <div className="grid grid-cols-2 gap-4">
          <label className="flex flex-col gap-1">
            {t("every")}
            <input type="number" name="every" inputMode="numeric" value={every} onChange={(event) => setEvery(event.target.value)} aria-invalid={invalid("every")} aria-describedby="every-error" className={field} />
          </label>
          <Select label={t("unit")} name="unit" value={unit} onChange={(event) => setUnit(event.target.value as Unit)}>
            {units.map((value) => (
              <option key={value} value={value}>{t(`units.${value}`)}</option>
            ))}
          </Select>
        </div>
      )}
      {error("every")}
      {repeat && (
        <label className={check}>
          <input type="checkbox" name="auto_renew" checked={autoRenew} onChange={(event) => setAutoRenew(event.target.checked)} className="size-5 accent-accent" />
          {t("autoRenew")}
        </label>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)_7rem] items-end gap-4">
        <label className="flex flex-col gap-1">
          {t("cost")}
          <input name="cost" inputMode="decimal" autoComplete="off" value={cost} onChange={(event) => setCost(event.target.value)} aria-invalid={invalid("cost")} aria-describedby="cost-error" className={field} />
        </label>
        <Select label={t("currency")} name="currency" defaultValue={item?.currency ?? profile.currency}>
          {currencies.map((value) => (
            <option key={value} value={value}>{value}</option>
          ))}
        </Select>
      </div>
      {error("cost")}

      <div className="grid gap-4 min-[500px]:grid-cols-2">
        <label className="flex flex-col gap-1">
          {t("optional", { label: t("introEnds") })}
          <input type="date" name="intro_ends" min="1900-01-01" max="2199-12-31" value={ends} onChange={(event) => setIntro({ ends: event.target.value, after })} aria-invalid={invalid("intro_ends")} aria-describedby="intro_ends-error intro-hint" className={dateField} />
        </label>
        <label className="flex flex-col gap-1">
          {t("optional", { label: t("priceAfter") })}
          <input name="price_after" inputMode="decimal" autoComplete="off" value={after} onChange={(event) => setIntro({ ends, after: event.target.value })} aria-invalid={invalid("price_after")} aria-describedby="price_after-error intro-hint" className={field} />
        </label>
      </div>
      <p id="intro-hint" className="text-small text-muted">{t("introHint")}</p>
      {error("intro_ends")}
      {error("price_after")}

      <label className="flex flex-col gap-1">
        {t("optional", { label: t("noticeDays") })}
        <input name="notice_days" type="number" inputMode="numeric" min={0} max={365} value={notice} onChange={(event) => setNotice(event.target.value)} aria-invalid={invalid("notice_days")} aria-describedby="notice_days-error notice-hint" className={field} />
      </label>
      <p id="notice-hint" className="text-small text-muted">
        {noticeDays > 0 && cancelBy
          ? t("noticeFrom", { date: format.dateTime(new Date(cancelBy), { dateStyle: "long", timeZone: "UTC" }) })
          : t("noticeHint")}
      </p>
      {error("notice_days")}

      <label className="flex flex-col gap-1">
        {t("optional", { label: t("contractEnd") })}
        <input name="contract_end" type="date" min="1900-01-01" max="2199-12-31" defaultValue={item?.contract_end ?? ""} aria-invalid={invalid("contract_end")} aria-describedby="contract_end-error" className={dateField} />
      </label>
      {error("contract_end")}

      <label className={check}>
        <input type="checkbox" name="free_trial" defaultChecked={item?.free_trial} aria-describedby="trial-hint" className="size-5 accent-accent" />
        {t("freeTrial")}
      </label>
      <p id="trial-hint" className="text-small text-muted">{t("freeTrialHint")}</p>

      <fieldset aria-describedby="reminders-error">
        <legend className="text-h2">{t("reminders")}</legend>
        {!dueDate && <p className="text-muted">{t("suggestPick")}</p>}
        {sets.length > 0 && (
          <Select label={t("useSet")} name="set" value={setId} onChange={(event) => setSetId(event.target.value)}>
            <option value="">{t("noSet")}</option>
            {sets.map((one) => (
              <option key={one.id} value={one.id}>{one.name}</option>
            ))}
          </Select>
        )}
        <div key={`${signature},${setId}`}>
          {dueDate &&
            offered.map(({ days, time }) => (
              <label key={`${days}@${time}`} className={check}>
                <input type="checkbox" name="reminder" value={time ? `b:${days}@${time}` : `b:${days}`} defaultChecked={Boolean(set) || !unchanged || time !== ""} className="size-5 accent-accent" />
                <span>
                  {t("daysBefore", { days })}
                  {`${before(cancelBy, days)} ${time || profile.reminderTime}` <= now && <span className="text-muted">, {t("passed")}</span>}
                </span>
              </label>
            ))}
        </div>
        {chosen.map(({ remind_on, remind_at }) => (
          <label key={remind_on + remind_at} className={check}>
            <input type="checkbox" name="reminder" value={`d:${remind_on}@${remind_at.slice(0, 5)}`} defaultChecked className="size-5 accent-accent" />
            {t("onDate", { date: format.dateTime(new Date(remind_on), { dateStyle: "medium", timeZone: "UTC" }) })}, {remind_at.slice(0, 5)}
          </label>
        ))}
        <label className="mt-2 flex flex-col gap-1">
          {t("extraDate")}
          <input type="date" name="extra_date" min={now.slice(0, 10)} className={dateField} />
        </label>
      </fieldset>
      {error("reminders")}

      <label className="flex flex-col gap-1">
        {t("optional", { label: t("description") })}
        <input name="description" maxLength={300} defaultValue={item?.description} aria-invalid={invalid("description")} className={field} />
      </label>
      {error("description")}
      <label className="flex flex-col gap-1">
        {t("optional", { label: t("notes") })}
        <textarea name="notes" rows={3} maxLength={2000} defaultValue={item?.notes} aria-invalid={invalid("notes")} aria-describedby="notes-hint" className={`${field} py-2`} />
      </label>
      <p id="notes-hint" className="text-small text-muted">{t("notesHint")}</p>
      {error("notes")}

      <details open={hasMore || moreError || undefined}>
        <summary className="min-h-11 cursor-pointer py-2.5 text-h2">{t("more.title")}</summary>
        <div className="flex flex-col gap-4 pt-2">
          <label className="flex flex-col gap-1">
            {t("optional", { label: t("more.provider") })}
            <input name="provider" maxLength={80} autoComplete="off" defaultValue={item?.provider ?? ""} aria-invalid={invalid("provider")} aria-describedby="provider-error" className={field} />
          </label>
          {error("provider")}
          <label className="flex flex-col gap-1">
            {t("optional", { label: t("more.cancelSteps") })}
            <textarea name="cancel_steps" rows={3} maxLength={1000} defaultValue={item?.cancel_steps ?? ""} aria-invalid={invalid("cancel_steps")} aria-describedby="cancel_steps-error" className={`${field} py-2`} />
          </label>
          {error("cancel_steps")}
          <label className="flex flex-col gap-1">
            {t("optional", { label: t("more.cancelUrl") })}
            <input name="cancel_url" type="url" maxLength={300} autoComplete="off" defaultValue={item?.cancel_url ?? ""} aria-invalid={invalid("cancel_url")} aria-describedby="cancel_url-error url-hint" className={field} />
          </label>
          <p id="url-hint" className="text-small text-muted">{t("more.cancelUrlHint")}</p>
          {error("cancel_url")}
          <Select label={t("more.risk")} name="risk" defaultValue={item?.risk_override ?? ""}>
            <option value="">{t("more.riskAuto")}</option>
            {(["low", "medium", "high"] as const).map((level) => (
              <option key={level} value={level}>{t(`risk.${level}`)}</option>
            ))}
          </Select>
          {error("risk")}
          {own && own.categories.length > 0 && (
            <Select label={t("more.ownCategory")} name="custom_category_id" defaultValue={item?.custom_category_id ?? ""}>
              <option value="">{t("more.noCategory")}</option>
              {own.categories.map((one) => (
                <option key={one.id} value={one.id}>{one.name}</option>
              ))}
            </Select>
          )}
          {error("custom_category_id")}
          {own && own.fields.length > 0 && (
            <>
              <p id="fields-hint" className="text-small text-muted">{t("more.fieldsHint")}</p>
              {own.fields.map((one) =>
                one.type === "boolean" ? (
                  <Select key={one.id} label={one.name} name={`field_${one.id}`} defaultValue={values[one.id] ?? ""}>
                    <option value="">{t("more.notSet")}</option>
                    <option value="true">{t("more.yes")}</option>
                    <option value="false">{t("more.no")}</option>
                  </Select>
                ) : (
                  <label key={one.id} className="flex flex-col gap-1">
                    {t("optional", { label: one.name })}
                    {/* A number input sends nothing for text it cannot read, which would clear the saved value. */}
                    {one.type === "number" && <input type="hidden" name="number_field" value={one.id} />}
                    <input
                      name={`field_${one.id}`}
                      type={one.type === "number" ? "text" : one.type}
                      inputMode={one.type === "number" ? "decimal" : undefined}
                      maxLength={200}
                      autoComplete="off"
                      defaultValue={values[one.id] ?? ""}
                      aria-describedby="fields-hint"
                      className={one.type === "date" ? dateField : field}
                    />
                  </label>
                ),
              )}
              {error("fields")}
            </>
          )}
        </div>
      </details>

      <p role="alert" className="font-semibold text-warning empty:hidden">
        {!saving && !dateNotice && result?.notice && t(`errors.${result.notice}`, { min: 0, max: 0 })}
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Link href={item ? `/${locale}/items/${item.id}` : `/${locale}/items`} className={button}>{t("cancel")}</Link>
        <button type="submit" disabled={!ready || saving || !online} className={primary}>{saving ? t("saving") : t("save")}</button>
      </div>
    </form>
  );
}
