// Reminder rules and checklists of the stand-in. No job runs here, so there is no history.

/** Undefined when the call is not about rules or checklists. */
export function answerRules(user, path, body, query) {
  if (!user || !path.startsWith("/rest/v1/")) return;
  const name = path.slice("/rest/v1/".length);
  const equals = (column) => query.get(column)?.replace(/^eq\./, "");
  const rules = (user.rules ??= []);
  const steps = (user.steps ??= []);
  const ticks = (user.ticks ??= []);
  const drop = (list, test) => {
    const at = list.findIndex(test);
    if (at >= 0) list.splice(at, 1);
    return [204];
  };

  if (name === "automation_rules") return [200, rules];
  if (name === "rule_runs") return [200, []];
  if (name === "rpc/save_rule") {
    const { p_id: id, p_days_before: days_before, p_repeat_daily: repeat_daily, p_category: category, p_due_type: due_type, p_cost_over: cost_over, p_currency: currency } = body;
    if (!rules.some((rule) => rule.id === id)) rules.push({ id, days_before, repeat_daily, category, due_type, cost_over, currency });
    return [204];
  }
  if (name === "rpc/delete_rule") return drop(rules, (rule) => rule.id === body.p_id);
  if (name === "checklist_steps") return [200, steps.filter((step) => step.item_id === equals("item_id"))];
  if (name === "checklist_ticks") return [200, ticks.filter((tick) => tick.occurrence_id === equals("occurrence_id"))];
  if (name === "rpc/save_step") {
    if (!steps.some((step) => step.id === body.p_id)) steps.push({ id: body.p_id, item_id: body.p_item_id, name: body.p_name });
    return [204];
  }
  if (name === "rpc/delete_step") return drop(steps, (step) => step.id === body.p_id);
  if (name === "rpc/tick_step") {
    if (!body.p_done) return drop(ticks, (tick) => tick.step_id === body.p_step_id && tick.occurrence_id === body.p_occurrence_id);
    ticks.push({ step_id: body.p_step_id, occurrence_id: body.p_occurrence_id });
    return [204];
  }
}
