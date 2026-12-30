"use server";

import { revalidatePath } from "next/cache";
import { isId } from "@/lib/items/store";
import * as rules from "@/lib/items/rules";
import { createClient } from "@/lib/supabase/server";

/** Null when done. The database checks whose rule, item or step an id is. */
async function run(ids: string[], call: (client: NonNullable<Awaited<ReturnType<typeof createClient>>>) => Promise<rules.RuleProblem | null>) {
  const client = await createClient();
  if (!client || !ids.every(isId)) return "failed";
  const problem = await call(client).catch(() => "failed" as const);
  if (!problem || problem === "gone") {
    revalidatePath("/[locale]/(app)/settings/rules", "page");
    revalidatePath("/[locale]/(app)/items/[id]", "page");
  }
  return problem;
}

export async function saveRule(id: string, data: FormData): Promise<rules.RuleProblem | null> {
  const rule = rules.parseRule(data);
  if (typeof rule === "string") return rule;
  return run([id], (client) => rules.saveRule(client, { id, ...rule }));
}

export async function deleteRule(id: string): Promise<rules.RuleProblem | null> {
  return run([id], (client) => rules.deleteRule(client, id));
}

export async function saveStep(id: string, itemId: string, data: FormData): Promise<rules.RuleProblem | null> {
  const name = rules.parseStepName(data.get("name"));
  if (!name) return "name";
  return run([id, itemId], (client) => rules.saveStep(client, id, itemId, name));
}

export async function deleteStep(id: string): Promise<rules.RuleProblem | null> {
  return run([id], (client) => rules.deleteStep(client, id));
}

export async function tickStep(stepId: string, occurrenceId: string, done: boolean): Promise<rules.RuleProblem | null> {
  return run([stepId, occurrenceId], (client) => rules.tickStep(client, stepId, occurrenceId, done === true));
}
