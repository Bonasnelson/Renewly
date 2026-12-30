"use server";

import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { deleteWithFiles } from "@/lib/documents/store";
import { isDate, parseCost, parseItem, todayIn, type Field } from "@/lib/items/items";
import { parsePayment, recordPayment, removePayment } from "@/lib/items/money";
import * as store from "@/lib/items/store";
import { templateItems, type TemplateKey } from "@/lib/items/templates";
import { createClient } from "@/lib/supabase/server";

export type FormState = {
  errors: Field[];
  notice?: "past" | "nextDate" | store.Problem;
  /** The date to put in the field, and the day of the month the series keeps. */
  nextDate?: { date: string; anchorDay: number };
};

// Arguments come from the browser.
const known = (locale: string) => (hasLocale(routing.locales, locale) ? locale : routing.defaultLocale);

async function signedIn(locale: string) {
  const client = await createClient();
  const user = client && (await client.auth.getUser()).data.user;
  if (!client || !user) redirect(`/${known(locale)}`);
  return client;
}

/** Returns only when nothing was saved. */
export async function saveItem(locale: string, id: string, version: number | null, data: FormData): Promise<FormState> {
  const { item, errors } = parseItem(data);
  if (!item) return { errors };
  if (!store.isId(id) || !(version === null || Number.isInteger(version))) return { errors: [], notice: "failed" };
  const client = await signedIn(locale);

  try {
    // A past date is asked about once, when it is new or changed.
    if (item.p_due_date !== data.get("saved_date") && item.p_due_date !== data.get("accepted_date")) {
      const { timezone } = await store.readProfile(client);
      if (item.p_due_date < todayIn(timezone)) {
        if (!item.p_auto_renew) return { errors: [], notice: "past" };
        const date = await store.suggestNextDate(client, item);
        return { errors: [], notice: "nextDate", nextDate: { date, anchorDay: Number(item.p_due_date.slice(8)) } };
      }
    }
    // The anchor only counts while the suggested date is still the one saved.
    const [anchorDate, anchorDay] = String(data.get("anchor") ?? "").split("/");
    const anchored = isDate(anchorDate) && anchorDate === item.p_due_date;
    const problem = await store.saveItem(client, id, version, item, anchored ? Number(anchorDay) : null);
    if (problem) return { errors: [], notice: problem };
  } catch {
    return { errors: [], notice: "failed" };
  }
  revalidatePath("/[locale]/items", "layout");
  redirect(`/${known(locale)}/items/${id}`);
}

/** Returns only when nothing changed. */
export async function changeItem(
  locale: string,
  action: "archive_item" | "restore_item" | "delete_item",
  id: string,
  version: number,
): Promise<store.Problem> {
  if (!["archive_item", "restore_item", "delete_item"].includes(action) || !store.isId(id) || !Number.isInteger(version)) {
    return "failed";
  }
  const client = await signedIn(locale);
  const change = () => store.changeItem(client, action, id, version);
  const problem = await (action === "delete_item" ? deleteWithFiles(client, [id], change, (refusal) => refusal) : change())
    .catch(() => "failed" as const);
  // Also after a refusal: the page then shows what changed elsewhere.
  revalidatePath("/[locale]/items", "layout");
  if (problem) return problem;
  redirect(action === "delete_item" ? `/${known(locale)}/items` : `/${known(locale)}/items/${id}`);
}

export type OutcomeState = {
  outcome: store.Outcome;
  version?: number;
  problem?: store.Problem | "nextDate" | "cost";
};

export async function recordOutcome(
  locale: string,
  id: string,
  version: number,
  outcome: store.Outcome,
  data?: FormData,
): Promise<OutcomeState> {
  if (!Object.hasOwn(store.outcomeCalls, outcome) || !store.isId(id) || !Number.isInteger(version)) {
    return { outcome, problem: "failed" };
  }
  let next: Parameters<typeof store.recordOutcome>[4];
  if (outcome === "renewed") {
    const date = String(data?.get("next_date") ?? "");
    const cost = parseCost(String(data?.get("cost") ?? ""));
    if (!isDate(date)) return { outcome, problem: "nextDate" };
    if (cost === undefined) return { outcome, problem: "cost" };
    next = { p_next_due_date: date, p_new_cost: cost };
  }
  if (outcome === "resume" || outcome === "reactivate") {
    const date = String(data?.get("next_date") ?? "");
    if (!isDate(date)) return { outcome, problem: "nextDate" };
    next = { p_due_date: date };
  }
  if (outcome === "pending" || outcome === "withdraw") next = { p_pending: outcome === "pending" };
  const client = await signedIn(locale);
  const result = await store.recordOutcome(client, outcome, id, version, next).catch(() => ({ problem: "failed" as const }));
  revalidatePath("/[locale]/items", "layout");
  revalidatePath("/[locale]/dashboard", "page");
  return { outcome, ...result };
}

export type ReminderState = { problem?: store.Problem };

export async function changeReminder(locale: string, itemId: string, data: FormData): Promise<ReminderState> {
  const text = (name: string) => String(data.get(name) ?? "");
  const reminderId = text("reminder") || null;
  const time = text("time") || null;
  if (!store.isId(itemId) || (reminderId && !store.isId(reminderId)) || (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))) {
    return { problem: "failed" };
  }
  if (!isDate(text("date"))) return { problem: "reminderPast" };
  const client = await signedIn(locale);
  const problem = await store
    .changeReminder(client, itemId, reminderId, text("date"), time, text("scope") === "all")
    .catch(() => "failed" as const);
  revalidatePath("/[locale]/items", "layout");
  return problem ? { problem } : {};
}

export type PaymentState = { problem?: store.Problem | "amount" | "date" };

/** What the user says was paid for a due date. It moves no date. */
export async function savePayment(locale: string, itemId: string, data: FormData): Promise<PaymentState> {
  if (!store.isId(itemId)) return { problem: "failed" };
  const client = await signedIn(locale);
  const { timezone } = await store.readProfile(client);
  const payment = parsePayment(data, todayIn(timezone));
  if (typeof payment === "string") return { problem: payment };
  const problem = await recordPayment(client, payment.occurrence, payment.amount, payment.paidOn).catch(() => "failed" as const);
  revalidatePath("/[locale]/items", "layout");
  revalidatePath("/[locale]/analytics", "page");
  return problem ? { problem } : {};
}

export async function deletePayment(locale: string, occurrence: string): Promise<PaymentState> {
  if (!store.isId(occurrence)) return { problem: "failed" };
  const client = await signedIn(locale);
  const problem = await removePayment(client, occurrence).catch(() => "failed" as const);
  revalidatePath("/[locale]/items", "layout");
  revalidatePath("/[locale]/analytics", "page");
  return problem ? { problem } : {};
}

/** For the copy on this device. Null when it cannot be read. */
export async function offlineItems() {
  const client = await createClient();
  return client ? store.readOfflineItems(client).catch(() => null) : null;
}

export type TemplateAnswer =
  | { saved: number }
  | { error: "none" | "activeLimit" | "totalLimit" | "rate" | "failed" }
  | { error: "date"; keys: TemplateKey[] };

/** Adds the ticked rows of a ready list, all or none. */
export async function addTemplate(locale: string, event: string, data: FormData): Promise<TemplateAnswer> {
  const client = await signedIn(locale);
  try {
    const [{ timezone, sets }, names] = await Promise.all([
      store.readProfile(client),
      getTranslations({ locale: known(locale), namespace: "items.templates.names" }),
    ]);
    const result = templateItems(event, data, { name: (key) => names(key), sets, today: todayIn(timezone) });
    if ("error" in result) return result;
    const { data: saved, error } = await client.rpc("import_items", { p_items: result.items });
    if (error) {
      const problem = store.problemOf(error);
      return { error: problem === "activeLimit" || problem === "totalLimit" || problem === "rate" ? problem : "failed" };
    }
    revalidatePath("/[locale]/items", "layout");
    return { saved: saved as number };
  } catch (error) {
    unstable_rethrow(error);
    return { error: "failed" };
  }
}
