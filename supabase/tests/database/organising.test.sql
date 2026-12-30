-- Own categories, extra fields, risk level and dashboard cards, for two users.
begin;
create extension if not exists pgtap with schema extensions;
set local client_min_messages = error;
do $$
declare f regprocedure;
begin
  for f in select d.objid::regprocedure from pg_depend d join pg_extension e on e.oid = d.refobjid
    where d.classid = 'pg_proc'::regclass and d.refclassid = 'pg_extension'::regclass and d.deptype = 'e' and e.extname = 'pgtap'
  loop
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
end $$;
reset client_min_messages;

select plan(17);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', '{"timezone":"America/Toronto"}'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com', '{"timezone":"America/Toronto"}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select public.save_category('00000000-0000-0000-0000-0000000000c1', ' Boat ', 'teal', 'anchor');
select public.save_field('00000000-0000-0000-0000-0000000000f1', 'Policy number', 'text');
select public.save_field('00000000-0000-0000-0000-0000000000f2', 'Bought on', 'date');
select public.add_item(p_id => '00000000-0000-0000-0000-000000000a01', p_name => 'Mooring',
  p_category => 'other', p_due_type => 'billing', p_due_date => '2091-01-01',
  p_terms => '{"custom_category_id":"00000000-0000-0000-0000-0000000000c1","risk":"high",
    "fields":{"00000000-0000-0000-0000-0000000000f1":" AB-12 ",
      "00000000-0000-0000-0000-0000000000f2":"2090-03-01"}}');

select results_eq(
  $$ select risk_override, custom_category_id from public.item_list $$,
  $$ values ('high', '00000000-0000-0000-0000-0000000000c1'::uuid) $$,
  'the item keeps its own category and risk level');
select results_eq($$ select name from public.user_categories $$, $$ values ('Boat') $$,
  'the name is trimmed');
select results_eq($$ select value from public.field_values order by field_id $$,
  $$ values ('AB-12'), ('2090-03-01') $$, 'the values are kept');

select throws_ok(
  $$ select public.edit_item(p_id => '00000000-0000-0000-0000-000000000a01', p_version => 1,
       p_name => 'Mooring', p_category => 'other', p_due_type => 'billing', p_due_date => '2091-01-01',
       p_terms => '{"fields":{"00000000-0000-0000-0000-0000000000f2":"2090-02-30"}}') $$,
  '22008', null, 'a day that does not exist is refused');
select throws_ok(
  $$ select public.edit_item(p_id => '00000000-0000-0000-0000-000000000a01', p_version => 1,
       p_name => 'Mooring', p_category => 'other', p_due_type => 'billing', p_due_date => '2091-01-01',
       p_terms => '{"fields":{"00000000-0000-0000-0000-0000000000f2":"soon"}}') $$,
  '22023', null, 'a value of the wrong type is refused');

select public.delete_category('00000000-0000-0000-0000-0000000000c1');
select results_eq($$ select category, custom_category_id is null from public.items $$,
  $$ values ('other', true) $$, 'deleting a category leaves the item in its built-in one');

select public.save_dashboard_cards(array['total', 'next_due']);
select results_eq($$ select dashboard_cards from public.profiles $$,
  $$ values (array['total', 'next_due']) $$, 'the cards and their order are kept');
select throws_ok($$ select public.save_dashboard_cards(array['<b>']) $$, '23514', null,
  'a card is only a name');
select lives_ok(
  $$ select public.save_dashboard_cards(array['decide', 'next90', 'coming', 'figures', 'readiness',
       'sameDay', 'costs', 'categories', 'activity']) $$,
  'every card of the dashboard is accepted');

-- The limits
select lives_ok(
  $$ select public.save_category(gen_random_uuid(), 'c' || n, 'teal', 'anchor')
     from generate_series(1, 20) n $$,
  'twenty categories');
select throws_ok($$ select public.save_category(gen_random_uuid(), 'c21', 'teal', 'anchor') $$,
  'RN011', null, 'not twenty-one');
select lives_ok(
  $$ select public.save_field(gen_random_uuid(), 'x' || n, 'text')
     from generate_series((select count(*) + 1 from public.field_definitions)::int, 10) n $$,
  'ten extra fields');
select throws_ok($$ select public.save_field(gen_random_uuid(), 'x11', 'text') $$,
  'RN012', null, 'not eleven');

-- Separation
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select is_empty(
  $$ select user_id from public.user_categories union all select user_id from public.field_definitions
     union all select user_id from public.field_values $$,
  'B sees none of A''s categories, fields or values');
select throws_ok(
  $$ select public.add_item(p_id => '00000000-0000-0000-0000-000000000b01', p_name => 'x',
       p_category => 'other', p_due_type => 'billing', p_due_date => '2091-01-01',
       p_terms => '{"fields":{"00000000-0000-0000-0000-0000000000f1":"mine now"}}') $$,
  'P0002', null, 'B cannot fill A''s field');
reset role;
create temporary table a_category as select id from public.user_categories where name = 'c1';
grant select on a_category to authenticated;
set local role authenticated;
select throws_ok(
  $$ select public.add_item(p_id => '00000000-0000-0000-0000-000000000b01', p_name => 'x',
       p_category => 'other', p_due_type => 'billing', p_due_date => '2091-01-01',
       p_terms => jsonb_build_object('custom_category_id', (select id from a_category))) $$,
  '23503', null, 'B cannot file an item under A''s category');
select throws_ok(
  $$ select public.delete_field('00000000-0000-0000-0000-0000000000f1') $$,
  'P0002', null, 'B cannot delete A''s field');

select * from finish();
rollback;
