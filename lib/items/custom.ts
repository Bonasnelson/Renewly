// The user's own categories and extra fields, and every database call for them.
import type { SupabaseClient } from "@supabase/supabase-js";

/** Names of the colours and icons offered; the colours are tokens of DESIGN.md. */
export const colours = ["accent", "accent-soft", "text", "muted"] as const;
export const icons = ["home", "car", "heart", "briefcase", "book", "star"] as const;
export const fieldTypes = ["text", "number", "date", "boolean"] as const;

export type OwnCategory = { id: string; name: string; colour: (typeof colours)[number]; icon: (typeof icons)[number] };
export type OwnField = { id: string; name: string; type: (typeof fieldTypes)[number] };
export type CustomProblem = "name" | "taken" | "limit" | "gone" | "rate" | "failed";

const nameOf = (data: FormData) => {
  const name = String(data.get("name") ?? "").trim();
  return name && [...name].length <= 40 ? name : null;
};

export function parseCategory(data: FormData): Omit<OwnCategory, "id"> | "name" | "failed" {
  const colour = colours.find((each) => each === data.get("colour"));
  const icon = icons.find((each) => each === data.get("icon"));
  if (!colour || !icon) return "failed";
  const name = nameOf(data);
  return name ? { name, colour, icon } : "name";
}

export function parseField(data: FormData): Omit<OwnField, "id"> | "name" | "failed" {
  const type = fieldTypes.find((each) => each === data.get("type"));
  if (!type) return "failed";
  const name = nameOf(data);
  return name ? { name, type } : "name";
}

const problems: Record<string, CustomProblem> = { "23505": "taken", RN011: "limit", RN012: "limit", P0002: "gone", RN004: "rate" };
const problem = (error: { code?: string } | null): CustomProblem | null => (error ? (problems[error.code ?? ""] ?? "failed") : null);

export async function readCustom(client: SupabaseClient): Promise<{ categories: OwnCategory[]; fields: OwnField[] }> {
  const [categories, fields] = await Promise.all([
    client.from("user_categories").select("id, name, colour, icon").order("created_at"),
    client.from("field_definitions").select("id, name, type").order("created_at"),
  ]);
  const failed = categories.error ?? fields.error;
  if (failed) throw failed;
  return { categories: categories.data as OwnCategory[], fields: fields.data as OwnField[] };
}

/** What one item holds in the extra fields, by field. */
export async function readValues(client: SupabaseClient, itemId: string): Promise<Record<string, string>> {
  const { data, error } = await client.from("field_values").select("field_id, value").eq("item_id", itemId);
  if (error) throw error;
  return Object.fromEntries((data as { field_id: string; value: string }[]).map((row) => [row.field_id, row.value]));
}

export async function saveCategory(client: SupabaseClient, category: OwnCategory) {
  const { error } = await client.rpc("save_category", {
    p_id: category.id, p_name: category.name, p_colour: category.colour, p_icon: category.icon,
  });
  return problem(error);
}

export async function saveField(client: SupabaseClient, field: OwnField) {
  const { error } = await client.rpc("save_field", { p_id: field.id, p_name: field.name, p_type: field.type });
  return problem(error);
}

export async function removeCustom(client: SupabaseClient, kind: "category" | "field", id: string) {
  const { error } = await client.rpc(`delete_${kind}`, { p_id: id });
  return problem(error);
}
