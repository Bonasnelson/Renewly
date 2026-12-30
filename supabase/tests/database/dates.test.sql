-- Repeat dates: the one function that calculates them. Expected values are worked out by hand.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

-- next_date(due, unit, interval, anchor day, today): first date after both "due" and "today".
select is(private.next_date('2091-01-31', 'month', 1, 31, '2020-01-01'), '2091-02-28'::date,
  'the 31st falls on the last day of February');
select is(private.next_date('2091-02-28', 'month', 1, 31, '2020-01-01'), '2091-03-31'::date,
  'and returns to the 31st');
select is(private.next_date('2091-03-31', 'month', 1, 31, '2020-01-01'), '2091-04-30'::date,
  'the 31st falls on the 30th in April');
select is(private.next_date('2092-01-31', 'month', 1, 31, '2020-01-01'), '2092-02-29'::date,
  'the last day of February is the 29th in a leap year');
select is(private.next_date('2092-02-29', 'year', 1, 29, '2020-01-01'), '2093-02-28'::date,
  '29 February repeats on 28 February in other years');
select is(private.next_date('2095-02-28', 'year', 1, 29, '2020-01-01'), '2096-02-29'::date,
  'and returns to the 29th');
select is(private.next_date('2096-02-29', 'year', 4, 29, '2020-01-01'), '2100-02-28'::date,
  '2100 is not a leap year');
select is(private.next_date('2091-12-15', 'month', 1, 15, '2020-01-01'), '2092-01-15'::date,
  'a month step crosses the year');
select is(private.next_date('2091-11-30', 'month', 3, 30, '2020-01-01'), '2092-02-29'::date,
  'every three months keeps the anchor day');
select is(private.next_date('2091-01-01', 'day', 7, 1, '2020-01-01'), '2091-01-08'::date,
  'every seven days');
select is(private.next_date('2091-12-25', 'week', 2, 25, '2020-01-01'), '2092-01-08'::date,
  'every two weeks');
select is(private.next_date('2026-01-31', 'month', 1, 31, '2026-04-30'), '2026-05-31'::date,
  'several periods late: a date equal to today is not ahead');
select is(private.next_date('2026-01-31', 'month', 1, 31, '2026-04-29'), '2026-04-30'::date,
  'several periods late: the first date still ahead');
select is(private.next_date('2026-01-05', 'week', 1, 5, '2026-01-19'), '2026-01-26'::date,
  'weekly, two weeks late');
select is(private.next_date('2091-01-31', null, null, 31, '2020-01-01'), null::date,
  'an item that does not repeat has no next date');
select throws_ok(
  $$ select private.next_date('2091-01-31', 'month', 0, 31, '2020-01-01') $$,
  '22023', null, 'an interval of zero is refused instead of looping'
);

select * from finish();
rollback;
