// Reminder rules and checklists. The database runs the rules; neither changes or deletes an item.
import type { SupabaseClient } from "@supabase/supabase-js";
import { currencies } from "@/lib/settings/settings";
import { categories, dueTypes, parseCost, type Category, type DueType } from "./items";

export type Rule = {
  id: string;
  category: Category | null;
  due_type: DueType | null;
  cost_over: number | null;
  currency: string | null;
  days_before: number;
  repeat_daily: boolean;
};
export type Run = { id: number; rule_id: string; item_id: string; due_date: string; run_on: string; name: string };
export type Step = { id: string; name: string; done: boolean };
export type Checklist = { occurrence: { id: string; due_date: string } | null; steps: Step[] };
export type RuleProblem = "days" | "cost" | "name" | "limit" | "gone" | "rate" | "failed";

/** Offered on the rules page, one press each. */
export const suggestedRules: { category: Category; days_before: number }[] = [
  { category: "personal_documents", days_before: 90 },
  { category: "insurance", days_before: 30 },
  { category: "vehicle_documents", days_before: 30 },
  { category: "warranties", days_before: 30 },
  { category: "memberships", days_before: 14 },
  { category: "subscriptions", days_before: 7 },
];

/** The rule form, or what is wrong with it. An empty condition matches every item. */
export function parseRule(data: FormData): Omit<Rule, "id"> | "days" | "cost" | "failed" {
  const word = (name: string) => String(data.get(name) ?? "").trim();
  const category = categories.find((each) => each === word("category")) ?? null;
  const due_type = dueTypes.find((each) => each === word("due_type")) ?? null;
  if ((word("category") && !category) || (word("due_type") && !due_type)) return "failed";
  const days = word("days_before");
  if (!/^\d{1,3}$/.test(days) || Number(days) > 365) return "days";
  const cost_over = parseCost(word("cost_over"));
  if (cost_over === undefined) return "cost";
  const currency = cost_over === null ? null : (currencies.find((each) => each === word("currency")) ?? undefined);
  if (currency === undefined) return "failed";
  return { category, due_type, cost_over, currency, days_before: Number(days), repeat_daily: data.has("repeat_daily") };
}

export function parseStepName(value: unknown): string | null {
  const name = typeof value === "string" ? value.trim() : "";
  return name && name.length <= 120 ? name : null;
}

const problems: Record<string, RuleProblem> = { RN013: "limit", RN014: "limit", P0002: "gone", RN004: "rate" };
const problem = (error: { code?: string } | null): RuleProblem | null => (error ? (problems[error.code ?? ""] ?? "failed") : null);

/** The user's rules and the last 50 things they did. */
export async function readRules(client: SupabaseClient): Promise<{ rules: Rule[]; runs: Run[] }> {
  const [rules, runs] = await Promise.all([
    client.from("automation_rules").select("id, category, due_type, cost_over, currency, days_before, repeat_daily").order("created_at"),
    client.from("rule_runs").select("id, rule_id, item_id, due_date, run_on").order("id", { ascending: false }).limit(50),
  ]);
  const failed = rules.error ?? runs.error;
  if (failed) throw failed;
  const ids = [...new Set((runs.data as Run[]).map((run) => run.item_id))];
  const items = ids.length ? await client.from("item_list").select("id, name").in("id", ids) : { data: [], error: null };
  if (items.error) throw items.error;
  const names = new Map((items.data as { id: string; name: string }[]).map((item) => [item.id, item.name]));
  return { rules: rules.data as Rule[], runs: (runs.data as Run[]).map((run) => ({ ...run, name: names.get(run.item_id) ?? "" })) };
}

export async function saveRule(client: SupabaseClient, rule: Rule): Promise<RuleProblem | null> {
  const { error } = await client.rpc("save_rule", {
    p_id: rule.id,
    p_days_before: rule.days_before,
    p_repeat_daily: rule.repeat_daily,
    p_category: rule.category,
    p_due_type: rule.due_type,
    p_cost_over: rule.cost_over,
    p_currency: rule.currency,
  });
  return problem(error);
}

export async function deleteRule(client: SupabaseClient, id: string): Promise<RuleProblem | null> {
  return problem((await client.rpc("delete_rule", { p_id: id })).error);
}

/** The steps of an item, ticked as they are for its open due date. */
export async function readChecklist(client: SupabaseClient, itemId: string): Promise<Checklist> {
  const [steps, open] = await Promise.all([
    client.from("checklist_steps").select("id, name").eq("item_id", itemId).order("position"),
    client.from("occurrences").select("id, due_date").eq("item_id", itemId).is("outcome", null).order("due_date").limit(1),
  ]);
  const failed = steps.error ?? open.error;
  if (failed) throw failed;
  const occurrence = (open.data as { id: string; due_date: string }[])[0] ?? null;
  const rows = steps.data as { id: string; name: string }[];
  const ticks = occurrence && rows.length ? await client.from("checklist_ticks").select("step_id").eq("occurrence_id", occurrence.id) : { data: [], error: null };
  if (ticks.error) throw ticks.error;
  const done = new Set((ticks.data as { step_id: string }[]).map((tick) => tick.step_id));
  return { occurrence, steps: rows.map((step) => ({ ...step, done: done.has(step.id) })) };
}

export async function saveStep(client: SupabaseClient, id: string, itemId: string, name: string): Promise<RuleProblem | null> {
  return problem((await client.rpc("save_step", { p_id: id, p_item_id: itemId, p_name: name })).error);
}

export async function deleteStep(client: SupabaseClient, id: string): Promise<RuleProblem | null> {
  return problem((await client.rpc("delete_step", { p_id: id })).error);
}

export async function tickStep(client: SupabaseClient, stepId: string, occurrenceId: string, done: boolean): Promise<RuleProblem | null> {
  return problem((await client.rpc("tick_step", { p_step_id: stepId, p_occurrence_id: occurrenceId, p_done: done })).error);
}
