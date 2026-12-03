-- Behavioural test of the security model. Needs a LOCAL throw-away Postgres with qa/stub-supabase.sql,
-- then supabase/schema.sql + supabase/seed.sql. Do NOT run against your real Supabase project.
-- Prints one line per check; any FAIL aborts with an error.
\set ON_ERROR_STOP on
delete from public.admins; delete from auth.users;
insert into auth.users (id,email) values
 ('00000000-0000-0000-0000-0000000000a1','owner@x.dz'),('00000000-0000-0000-0000-0000000000a2','editor@x.dz'),('00000000-0000-0000-0000-0000000000a3','stranger@x.dz');
insert into public.admins (user_id,email,role) values
 ('00000000-0000-0000-0000-0000000000a1','owner@x.dz','owner'),('00000000-0000-0000-0000-0000000000a2','editor@x.dz','editor');
grant all on all tables in schema public to authenticated;  -- as Supabase does; RLS is what must protect

create or replace function pg_temp.as_(role_ text, uid text, stmt text, out ok boolean, out n bigint, out err text) language plpgsql as $f$
declare r bigint;
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid,''), true);
  execute 'set local role ' || role_;
  begin execute stmt; get diagnostics r = row_count; ok := true; n := r; err := null;
  exception when others then ok := false; n := 0; err := sqlerrm; end;
  execute 'reset role';
end $f$;

create or replace function pg_temp.check_(label text, cond boolean, detail text default '') returns void language plpgsql as $f$
begin
  if cond then raise notice 'PASS  %', label; else raise exception 'FAIL  % %', label, detail; end if;
end $f$;

do $t$
declare r record; cnt int; cat jsonb;
  OWN constant text := '00000000-0000-0000-0000-0000000000a1'; EDT constant text := '00000000-0000-0000-0000-0000000000a2'; STR constant text := '00000000-0000-0000-0000-0000000000a3';
begin
  -- public reads
  set local role anon; select count(*) into cnt from public.products; reset role;
  perform pg_temp.check_('anon sees all 10 visible products', cnt = 10, cnt::text);
  set local role anon; select public.get_catalog() into cat; reset role;
  perform pg_temp.check_('get_catalog(): 10 products, 4 categories, 12 builder options, settings present',
    jsonb_array_length(cat->'products')=10 and jsonb_array_length(cat->'categories')=4 and jsonb_array_length(cat->'builder')=12 and cat->'settings'->>'whatsapp' is not null, cat::text);
  perform pg_temp.check_('get_catalog(): created_at/updated_at are not leaked', not (cat->'products'->0 ? 'created_at'));

  -- anonymous writes are impossible
  select * into r from pg_temp.as_('anon', null, $$update public.products set options='[{"id":"a","label":"x","price":1}]'$$);
  perform pg_temp.check_('anon cannot UPDATE products', not r.ok or r.n = 0, coalesce(r.err,'rows='||r.n));
  select * into r from pg_temp.as_('anon', null, $$insert into public.products (id,category,name,options) values ('evil','bonbons','Evil','[{"id":"a","label":"x","price":1}]')$$);
  perform pg_temp.check_('anon cannot INSERT products', not r.ok, coalesce(r.err,'inserted'));
  select * into r from pg_temp.as_('anon', null, $$delete from public.products$$);
  perform pg_temp.check_('anon cannot DELETE products', not r.ok or r.n = 0, coalesce(r.err,'rows='||r.n));
  select * into r from pg_temp.as_('anon', null, $$update public.settings set value='{"whatsapp":"1"}'$$);
  perform pg_temp.check_('anon cannot change settings (WhatsApp number)', not r.ok or r.n = 0, coalesce(r.err,'rows='||r.n));
  select * into r from pg_temp.as_('anon', null, $$select * from public.admins$$);
  perform pg_temp.check_('anon cannot read admins', not r.ok or r.n = 0, coalesce(r.err,'rows='||r.n));
  select * into r from pg_temp.as_('anon', null, $$insert into storage.objects (bucket_id,name) values ('product-images','x.webp')$$);
  perform pg_temp.check_('anon cannot upload images', not r.ok, coalesce(r.err,'uploaded'));

  -- signed-in but NOT an admin (e.g. someone who somehow got an account)
  select * into r from pg_temp.as_('authenticated', STR, $$update public.products set featured=true$$);
  perform pg_temp.check_('signed-in non-admin cannot UPDATE products', not r.ok or r.n = 0, coalesce(r.err,'rows='||r.n));
  select * into r from pg_temp.as_('authenticated', STR, $$insert into public.categories (id,name) values ('hack','Hack')$$);
  perform pg_temp.check_('signed-in non-admin cannot INSERT categories', not r.ok, coalesce(r.err,'inserted'));
  select * into r from pg_temp.as_('authenticated', STR, $$insert into storage.objects (bucket_id,name) values ('product-images','y.webp')$$);
  perform pg_temp.check_('signed-in non-admin cannot upload images', not r.ok, coalesce(r.err,'uploaded'));
  select * into r from pg_temp.as_('authenticated', STR, $$select * from public.admins$$);
  perform pg_temp.check_('non-admin sees no admins rows', r.n = 0, 'rows='||r.n);

  -- editor
  select * into r from pg_temp.as_('authenticated', EDT, $$update public.products set featured=true where id='dark-72'$$);
  perform pg_temp.check_('editor can UPDATE a product', r.ok and r.n = 1, coalesce(r.err,'rows='||r.n));
  select * into r from pg_temp.as_('authenticated', EDT, $$insert into public.products (id,category,name,options,visible) values ('new-one','bars','New one','[{"id":"80-g","label":"80 g","price":950}]',false)$$);
  perform pg_temp.check_('editor can INSERT a (hidden) product', r.ok and r.n = 1, coalesce(r.err,''));
  perform set_config('request.jwt.claim.sub','',true);  -- a real anonymous request carries no user id
  set local role anon; select count(*) into cnt from public.products where id='new-one'; reset role;
  perform pg_temp.check_('hidden product is invisible to the public', cnt = 0, cnt::text);
  set local role anon; select public.get_catalog() into cat; reset role;
  perform pg_temp.check_('hidden product is absent from get_catalog()', jsonb_array_length(cat->'products') = 10);
  select * into r from pg_temp.as_('authenticated', EDT, $$select * from public.products where id='new-one'$$);
  perform pg_temp.check_('editor can still see the hidden product', r.n = 1, 'rows='||r.n);
  select * into r from pg_temp.as_('authenticated', EDT, $$update public.settings set value=value||'{"whatsapp":"213555000000"}' where key='site'$$);
  perform pg_temp.check_('editor CANNOT change settings', not r.ok or r.n = 0, coalesce(r.err,'rows='||r.n));
  select * into r from pg_temp.as_('authenticated', EDT, $$insert into storage.objects (bucket_id,name) values ('product-images','z.webp')$$);
  perform pg_temp.check_('editor can upload images', r.ok, coalesce(r.err,''));
  select * into r from pg_temp.as_('authenticated', EDT, $$insert into storage.objects (bucket_id,name) values ('other-bucket','z.webp')$$);
  perform pg_temp.check_('editor cannot write to other buckets', not r.ok, coalesce(r.err,'uploaded'));
  select * into r from pg_temp.as_('authenticated', EDT, $$select * from public.admins$$);
  perform pg_temp.check_('editor sees only their own admins row', r.n = 1, 'rows='||r.n);
  select * into r from pg_temp.as_('authenticated', EDT, $$update public.admins set role='owner'$$);
  perform pg_temp.check_('editor cannot promote themselves', not r.ok or r.n = 0, coalesce(r.err,'rows='||r.n));

  -- owner
  select * into r from pg_temp.as_('authenticated', OWN, $$update public.settings set value=value||'{"homeFee":700}' where key='site'$$);
  perform pg_temp.check_('owner can change settings', r.ok and r.n = 1, coalesce(r.err,'rows='||r.n));
  select * into r from pg_temp.as_('authenticated', OWN, $$delete from public.products where id='new-one'$$);
  perform pg_temp.check_('owner can DELETE a product', r.ok and r.n = 1, coalesce(r.err,'rows='||r.n));

  -- data integrity (even an admin cannot store malformed data)
  select * into r from pg_temp.as_('authenticated', OWN, $$update public.products set options='[{"id":"a","label":"x","price":-5}]' where id='dark-72'$$);
  perform pg_temp.check_('rejects negative price', not r.ok, coalesce(r.err,'accepted'));
  select * into r from pg_temp.as_('authenticated', OWN, $$update public.products set options='[{"id":"a","label":"x","price":1},{"id":"a","label":"y","price":2}]' where id='dark-72'$$);
  perform pg_temp.check_('rejects duplicate option ids', not r.ok, coalesce(r.err,'accepted'));
  select * into r from pg_temp.as_('authenticated', OWN, $$update public.products set options='[]' where id='dark-72'$$);
  perform pg_temp.check_('rejects a product with no options', not r.ok, coalesce(r.err,'accepted'));
  select * into r from pg_temp.as_('authenticated', OWN, $$update public.products set options='[{"id":"a","label":"x","price":"free"}]' where id='dark-72'$$);
  perform pg_temp.check_('rejects non-numeric price', not r.ok, coalesce(r.err,'accepted'));
  select * into r from pg_temp.as_('authenticated', OWN, $$update public.products set options='[{"id":"a","label":"x","price":12.5}]' where id='dark-72'$$);
  perform pg_temp.check_('rejects fractional DZD price', not r.ok, coalesce(r.err,'accepted'));
  select * into r from pg_temp.as_('authenticated', OWN, $$insert into public.products (id,category,name,options) values ('Bad ID!','bars','x','[{"id":"a","label":"x","price":1}]')$$);
  perform pg_temp.check_('rejects malformed URL id', not r.ok, coalesce(r.err,'accepted'));
  select * into r from pg_temp.as_('authenticated', OWN, $$insert into public.products (id,category,name,options) values ('ok-id','nope','x','[{"id":"a","label":"x","price":1}]')$$);
  perform pg_temp.check_('rejects unknown category', not r.ok, coalesce(r.err,'accepted'));
  select * into r from pg_temp.as_('authenticated', OWN, $$delete from public.categories where id='bars'$$);
  perform pg_temp.check_('cannot delete a category that still has products', not r.ok, coalesce(r.err,'deleted'));
  select * into r from pg_temp.as_('authenticated', OWN, $$update public.products set images='[{"src":"a.jpg"},{"nope":1}]' where id='dark-72'$$);
  perform pg_temp.check_('rejects malformed images json', not r.ok, coalesce(r.err,'accepted'));
  select * into r from pg_temp.as_('authenticated', OWN, $$insert into public.builder_options (id,kind,name,price) values ('sz','size','Big',100)$$);
  perform pg_temp.check_('a builder size must declare its piece count', not r.ok, coalesce(r.err,'accepted'));

  -- audit trail column
  perform pg_temp.check_('updated_at trigger fires', (select updated_at > created_at from public.products where id='dark-72'));
end $t$;
