-- Attachments, for two users: the rows, the limits and the rules on the stored files.
begin;
create extension if not exists pgtap with schema extensions;
set local client_min_messages = error;
do $$
declare f regprocedure;
begin
  for f in select d.objid::regprocedure from pg_depend d join pg_extension e on e.oid = d.refobjid
    where d.classid = 'pg_proc'::regclass and d.refclassid = 'pg_extension'::regclass and d.deptype = 'e' and e.extname = 'pgtap'
  loop
    execute format('grant execute on function %s to anon, authenticated, service_role', f);
  end loop;
end $$;
reset client_min_messages;

select plan(36);

select results_eq(
  $$ select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'documents' $$,
  $$ values (false, 4194304::bigint, array['application/pdf', 'image/jpeg', 'image/png']) $$,
  'the bucket is private and limits size and type');

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', '{"timezone":"America/Toronto"}'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com', '{"timezone":"America/Toronto"}');
insert into public.items (id, user_id, name, category, due_type, currency, anchor_day) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a', 'Lease', 'other', 'expiration', 'CAD', 1),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000b', 'Lease', 'other', 'expiration', 'CAD', 1);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';

select throws_ok($$ select public.reserve_document('00000000-0000-0000-0000-0000000000a1',
  'big.pdf', 'application/pdf', 4194305) $$, '22023', null, '4 MB plus one byte is refused');
select throws_ok($$ select public.reserve_document('00000000-0000-0000-0000-0000000000a1',
  'page.html', 'text/html', 100) $$, '22023', null, 'another type is refused');
select throws_ok($$ select public.reserve_document('00000000-0000-0000-0000-0000000000a1',
  '   ', 'application/pdf', 100) $$, '22023', null, 'an empty name is refused');
select throws_ok($$ select public.reserve_document('00000000-0000-0000-0000-0000000000a1',
  repeat('a', 121), 'application/pdf', 100) $$, '22023', null, 'a long name is refused');
select throws_ok($$ select public.reserve_document('00000000-0000-0000-0000-0000000000b1',
  'lease.pdf', 'application/pdf', 100) $$, 'P0002', null, 'no place on another user''s item');

create temporary table mine on commit drop as
  select public.reserve_document('00000000-0000-0000-0000-0000000000a1', 'lease.pdf', 'application/pdf', 100) as id;
grant select on mine to authenticated, service_role;

select throws_ok($$ select public.document_stored((select id from mine)) $$, 'P0002', null,
  'not stored before the file is there');
select throws_ok($$ insert into storage.objects (bucket_id, name)
  values ('documents', '00000000-0000-0000-0000-00000000000a/other') $$, '42501', null,
  'no file without a reservation');
select lives_ok($$ insert into storage.objects (bucket_id, name, metadata)
  select 'documents', '00000000-0000-0000-0000-00000000000a/' || id, '{"size":2000}' from mine $$,
  'a file at the reserved path');
select lives_ok($$ select public.document_stored((select id from mine)) $$, 'then it is stored');
select results_eq($$ select size, stored_at is not null from public.documents $$,
  $$ values (2000, true) $$, 'with the size of the real file');
select lives_ok($$ select public.note_document_download((select id from mine)) $$, 'a download is noted');
select is_empty($$ update storage.objects set metadata = '{}' where bucket_id = 'documents' returning 1 $$,
  'a stored file cannot be overwritten');
select throws_ok($$ update public.documents set name = 'x' $$, '42501', null,
  'rows are written only through functions');
select results_eq($$ select j -> 'documents' -> 0 ->> 'name', j -> 'documents' -> 0 ->> 'type',
    (j -> 'documents' -> 0 ->> 'size')::int, j -> 'documents' -> 0 ->> 'item_id',
    jsonb_array_length(j -> 'document_events') from public.export_data() j $$,
  $$ values ('lease.pdf', 'application/pdf', 2000, '00000000-0000-0000-0000-0000000000a1', 2) $$,
  'the export lists the file and its history');

-- The owner removes a file, then its row.
set local storage.allow_delete_query = 'true';
create temporary table photo on commit drop as
  select public.reserve_document('00000000-0000-0000-0000-0000000000a1', 'photo.png', 'image/png', 10) as id;
insert into storage.objects (bucket_id, name, metadata)
  select 'documents', '00000000-0000-0000-0000-00000000000a/' || id, '{"size":10}' from photo;
select public.document_stored((select id from photo));
select isnt_empty($$ delete from storage.objects
  where bucket_id = 'documents' and name like '%/' || (select id from photo) returning 1 $$,
  'A removes their own file');
select lives_ok($$ select public.delete_document((select id from photo)) $$, 'and then its row');
select results_eq($$ select action from public.document_events
    where document_id = (select id from photo) order by id $$,
  $$ values ('added'), ('deleted') $$, 'both are kept in the history');

-- The other user.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select is_empty($$ select id from public.documents union all select document_id from public.document_events $$,
  'B sees none of A''s rows');
select is_empty($$ select name from storage.objects where bucket_id = 'documents' $$, 'B lists none of A''s files');
select is_empty($$ delete from storage.objects where bucket_id = 'documents' returning 1 $$,
  'B deletes none of A''s files');
select throws_ok($$ select public.note_document_download((select id from mine)) $$, 'P0002', null,
  'B cannot download');
select throws_ok($$ select public.delete_document((select id from mine)) $$, 'P0002', null, 'B cannot delete');
select throws_ok($$ select * from public.sweep_documents() $$, '42501', null,
  'a signed-in user cannot sweep');

-- Ten places, reserved or stored.
select public.reserve_document('00000000-0000-0000-0000-0000000000b1', 'n' || n, 'image/png', 10)
  from generate_series(1, 10) n;
select throws_ok($$ select public.reserve_document('00000000-0000-0000-0000-0000000000b1',
  'eleventh', 'image/png', 10) $$, 'RN015', null, 'an 11th file is refused');

-- The sweep: an old unfinished reservation goes, with a file or not; a file without a row is handed over.
reset role;
-- n2 was uploaded and never marked stored; n3 was uploaded just now.
insert into storage.objects (bucket_id, name, metadata)
  select 'documents', user_id::text || '/' || id, '{"size":10}' from public.documents
  where user_id = '00000000-0000-0000-0000-00000000000b' and name in ('n2', 'n3');
update public.documents set created_at = now() - interval '2 days'
  where user_id = '00000000-0000-0000-0000-00000000000b' and name in ('n1', 'n2');
create temporary table unfinished on commit drop as
  select user_id::text || '/' || id as path from public.documents
  where user_id = '00000000-0000-0000-0000-00000000000b' and name = 'n2';
grant select on unfinished to service_role;
delete from public.items where id = '00000000-0000-0000-0000-0000000000a1';
select is((select count(*) from public.documents where user_id = '00000000-0000-0000-0000-00000000000a'),
  0::bigint, 'deleting an item removes its rows');
select results_eq($$ select action from public.document_events
    where document_id = (select id from mine) order by id $$,
  $$ values ('added'), ('downloaded'), ('deleted') $$, 'a file that leaves with its item leaves a line');
set local role service_role;
select results_eq($$ select path from public.sweep_documents() $$,
  $$ select '00000000-0000-0000-0000-00000000000a/' || id from mine union all select path from unfinished $$,
  'files without a row are returned, an old unfinished one among them');
reset role;
select is((select count(*) from public.documents where user_id = '00000000-0000-0000-0000-00000000000b'),
  8::bigint, 'only the old reservations are dropped');

-- A still has one file without a row, and nine places beside it.
insert into public.items (id, user_id, name, category, due_type, currency, anchor_day) values
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-00000000000a', 'Car', 'other', 'expiration', 'CAD', 1);
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select public.reserve_document('00000000-0000-0000-0000-0000000000a2', 'm' || n, 'image/png', 10)
  from generate_series(1, 9) n;
select throws_ok($$ select public.reserve_document('00000000-0000-0000-0000-0000000000a2',
  'tenth', 'image/png', 10) $$, 'RN015', null, 'a file waiting for the sweep still takes a place');
reset role;
delete from public.documents where user_id = '00000000-0000-0000-0000-00000000000a';

-- B stores one of the uploaded files, so the account goes with a stored file.
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
set local role authenticated;
select public.document_stored((select id from public.documents where name = 'n3'));
reset role;

-- Storage as a whole.
set local role anon;
select is(public.storage_full(), false, 'not full');
reset role;
insert into storage.objects (bucket_id, name, metadata) values ('documents', 'made-up/big', '{"size":734003200}');
set local role anon;
select is(public.storage_full(), true, 'full at 700 MB');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select throws_ok($$ select public.reserve_document('00000000-0000-0000-0000-0000000000b1',
  'late', 'image/png', 10) $$, 'RN016', null, 'no new file when storage is full');

-- Account deletion.
select lives_ok($$ select public.delete_account() $$, 'the account is deleted');
reset role;
select is((select count(*) from public.documents), 0::bigint, 'and no row of its files remains');
select is((select count(*) from public.document_events where user_id = '00000000-0000-0000-0000-00000000000b'),
  0::bigint, 'nor any line about them');

select * from finish();
rollback;
