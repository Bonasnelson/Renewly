// Price history and payments of the stand-in. The stand-in's occurrence of an item carries the item's id.

/** Undefined when the call is not about money. */
export function answerMoney(user, path, body, query) {
  if (!user || !path.startsWith("/rest/v1/")) return;
  const name = path.slice("/rest/v1/".length);
  const paid = (user.payments ??= []);
  const wanted = query.get("item_id")?.replace(/^eq\./, "");

  // Noted when read, which follows each save: the database's trigger writes it at once.
  if (name === "price_changes") {
    const item = (user.items ?? []).find((one) => one.id === wanted);
    if (!item) return [200, []];
    const prices = (item.prices ??= []);
    if (prices.at(-1)?.cost !== item.cost && (prices.length || item.cost !== null)) {
      prices.push({ id: prices.length + 1, cost: item.cost, currency: item.currency ?? "CAD", changed_on: new Date().toISOString().slice(0, 10) });
    }
    return [200, prices];
  }
  if (name === "payments") return [200, wanted ? paid.filter((one) => one.item_id === wanted) : paid];
  if (name === "rpc/record_payment" || name === "rpc/remove_payment") {
    const at = paid.findIndex((one) => one.occurrence_id === body.p_occurrence_id);
    if (name === "rpc/remove_payment") {
      if (at >= 0) paid.splice(at, 1);
      return [204];
    }
    const payment = { occurrence_id: body.p_occurrence_id, item_id: body.p_occurrence_id, amount: body.p_amount, currency: "CAD", paid_on: body.p_paid_on };
    paid.splice(at < 0 ? paid.length : at, at < 0 ? 0 : 1, payment);
    return [204];
  }
}
