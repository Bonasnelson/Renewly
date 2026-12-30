-- The check on the dashboard cards refused two real card names, "next90" and "sameDay", so no
-- choice that held one could be saved. Widens the check to digits and capitals. Every saved row
-- already passes, having passed the narrower one. Going back means restoring the check from
-- 20270109000000.
alter table public.profiles
  drop constraint profiles_dashboard_cards_check,
  add constraint profiles_dashboard_cards_check check (cardinality(dashboard_cards) <= 12
    and array_to_string(dashboard_cards, ',', '?') ~ '^([a-zA-Z0-9_]{1,30}(,[a-zA-Z0-9_]{1,30})*)?$');
