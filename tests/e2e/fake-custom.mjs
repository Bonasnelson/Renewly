// Own categories, extra fields and the card choice of the stand-in. Limits are the database's own tests.

/** Undefined when the call is not about them. */
export function answerCustom(user, path, body, query) {
  if (!user || !path.startsWith("/rest/v1/")) return;
  const name = path.slice("/rest/v1/".length);
  const categories = (user.categories ??= []);
  const definitions = (user.definitions ??= []);
  const items = user.items ?? [];
  const taken = (list) => list.some((one) => one.id !== body.p_id && one.name.toLowerCase() === body.p_name.toLowerCase());
  const save = (list, saved) => {
    if (taken(list)) return [409, { code: "23505", message: "taken" }];
    const there = list.find((one) => one.id === saved.id);
    if (there) Object.assign(there, saved, { type: there.type });
    else list.push(saved);
    return [204];
  };
  const drop = (list) => {
    const at = list.findIndex((one) => one.id === body.p_id);
    if (at < 0) return [400, { code: "P0002", message: "gone" }];
    list.splice(at, 1);
    return [204];
  };

  if (name === "user_categories") return [200, categories];
  if (name === "field_definitions") return [200, definitions];
  if (name === "field_values") {
    const item = items.find((one) => `eq.${one.id}` === query.get("item_id"));
    return [200, Object.entries(item?.fields ?? {}).filter(([, value]) => value).map(([field_id, value]) => ({ field_id, value }))];
  }
  if (name === "rpc/save_category") return save(categories, { id: body.p_id, name: body.p_name, colour: body.p_colour, icon: body.p_icon });
  if (name === "rpc/save_field") return save(definitions, { id: body.p_id, name: body.p_name, type: body.p_type });
  if (name === "rpc/delete_category") {
    for (const item of items) if (item.custom_category_id === body.p_id) item.custom_category_id = null;
    return drop(categories);
  }
  if (name === "rpc/delete_field") {
    for (const item of items) delete item.fields?.[body.p_id];
    return drop(definitions);
  }
  if (name === "rpc/save_dashboard_cards") {
    user.profile.dashboard_cards = body.p_cards;
    return [204];
  }
}
