"use server";

import { revalidatePath } from "next/cache";
import * as custom from "@/lib/items/custom";
import { isId } from "@/lib/items/store";
import { createClient } from "@/lib/supabase/server";

type Client = NonNullable<Awaited<ReturnType<typeof createClient>>>;

/** Null when done. The database checks whose category or field an id is. */
async function run(id: string, call: (client: Client) => Promise<custom.CustomProblem | null>) {
  const client = await createClient();
  if (!client || !isId(id)) return "failed";
  const problem = await call(client).catch(() => "failed" as const);
  if (!problem || problem === "gone") {
    revalidatePath("/[locale]/(app)/settings/categories", "page");
    revalidatePath("/[locale]/(app)/items", "layout");
  }
  return problem;
}

export async function saveCategory(id: string, data: FormData): Promise<custom.CustomProblem | null> {
  const category = custom.parseCategory(data);
  if (typeof category === "string") return category;
  return run(id, (client) => custom.saveCategory(client, { id, ...category }));
}

export async function saveField(id: string, data: FormData): Promise<custom.CustomProblem | null> {
  const field = custom.parseField(data);
  if (typeof field === "string") return field;
  return run(id, (client) => custom.saveField(client, { id, ...field }));
}

export async function removeCustom(kind: "category" | "field", id: string): Promise<custom.CustomProblem | null> {
  if (kind !== "category" && kind !== "field") return "failed";
  return run(id, (client) => custom.removeCustom(client, kind, id));
}
