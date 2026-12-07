-- Run this once in Supabase SQL Editor before deploying the API.
create table if not exists public.app_documents (
  collection text not null,
  doc_id text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (collection, doc_id)
);
create index if not exists app_documents_collection_idx on public.app_documents (collection);
create index if not exists app_documents_data_gin_idx on public.app_documents using gin (data jsonb_path_ops);
create unique index if not exists app_documents_counter_key_uq on public.app_documents ((data->>'key')) where collection='counters';
create unique index if not exists app_documents_users_email_uq on public.app_documents (lower(data->>'email')) where collection='users';
create unique index if not exists app_documents_settings_key_uq on public.app_documents ((data->>'key')) where collection='settings';
create unique index if not exists app_documents_login_identifier_uq on public.app_documents ((data->>'identifier')) where collection='login_attempts';
alter table public.app_documents enable row level security;
revoke all on public.app_documents from anon, authenticated;
grant all on public.app_documents to service_role;

create or replace function public.app_json_value(p_doc jsonb, p_expr jsonb)
returns jsonb language plpgsql immutable as $$
declare v jsonb; k text;
begin
  if jsonb_typeof(p_expr) = 'string' and left(p_expr #>> '{}', 1) = '$' then
    return p_doc -> substring(p_expr #>> '{}' from 2);
  end if;
  if jsonb_typeof(p_expr) = 'object' then
    if p_expr ? '$ifNull' then
      v := public.app_json_value(p_doc, p_expr->'$ifNull'->0);
      if v is null or v = 'null'::jsonb then return public.app_json_value(p_doc, p_expr->'$ifNull'->1); end if;
      return v;
    end if;
    if p_expr ? '$subtract' then
      return to_jsonb(coalesce((public.app_json_value(p_doc,p_expr->'$subtract'->0)#>>'{}')::numeric,0) - coalesce((public.app_json_value(p_doc,p_expr->'$subtract'->1)#>>'{}')::numeric,0));
    end if;
    if p_expr ? '$multiply' then
      return to_jsonb(coalesce((public.app_json_value(p_doc,p_expr->'$multiply'->0)#>>'{}')::numeric,0) * coalesce((public.app_json_value(p_doc,p_expr->'$multiply'->1)#>>'{}')::numeric,0));
    end if;
  end if;
  return p_expr;
end $$;

create or replace function public.app_json_compare(p_left jsonb, p_op text, p_right jsonb)
returns boolean language plpgsql immutable as $$
declare l numeric; r numeric;
begin
  if p_op = '$eq' then return p_left is not distinct from p_right; end if;
  if p_op = '$ne' then return p_left is distinct from p_right; end if;
  if p_op = '$in' then return exists(select 1 from jsonb_array_elements(p_right) as items(value) where items.value = p_left); end if;
  if p_op = '$nin' then return not exists(select 1 from jsonb_array_elements(p_right) as items(value) where items.value = p_left); end if;
  if p_op = '$regex' then
    if p_right is null or p_right = 'null'::jsonb then return false; end if;
    return coalesce(p_left #>> '{}','') ~* (p_right #>> '{}');
  end if;
  if p_left is null or p_left = 'null'::jsonb or p_right is null or p_right = 'null'::jsonb then
    if p_op = '$lte' or p_op = '$lt' then return p_left is null or p_left = 'null'::jsonb; end if;
    return false;
  end if;
  if jsonb_typeof(p_left) = 'number' and jsonb_typeof(p_right) = 'number' then
    l := (p_left #>> '{}')::numeric; r := (p_right #>> '{}')::numeric;
  else
    -- ISO date/time values are stored as strings and compare correctly lexically.
    if p_op = '$gt' then return (p_left #>> '{}') > (p_right #>> '{}'); end if;
    if p_op = '$gte' then return (p_left #>> '{}') >= (p_right #>> '{}'); end if;
    if p_op = '$lt' then return (p_left #>> '{}') < (p_right #>> '{}'); end if;
    if p_op = '$lte' then return (p_left #>> '{}') <= (p_right #>> '{}'); end if;
    return false;
  end if;
  if p_op = '$gt' then return l > r; end if;
  if p_op = '$gte' then return l >= r; end if;
  if p_op = '$lt' then return l < r; end if;
  if p_op = '$lte' then return l <= r; end if;
  return false;
end $$;

create or replace function public.app_matches(p_doc jsonb, p_filter jsonb)
returns boolean language plpgsql immutable as $$
declare entry record; opentry record; expected jsonb; actual jsonb; op text; opval jsonb; options text;
begin
  if p_filter is null or p_filter = '{}'::jsonb then return true; end if;
  for entry in select key,value from jsonb_each(p_filter) loop
    if entry.key = '$or' then
      if not exists(select 1 from jsonb_array_elements(entry.value) as clauses(filter) where public.app_matches(p_doc,clauses.filter)) then return false; end if;
    elsif entry.key = '$and' then
      if exists(select 1 from jsonb_array_elements(entry.value) as clauses(filter) where not public.app_matches(p_doc,clauses.filter)) then return false; end if;
    elsif entry.key = '$expr' then
      select key,value into op,opval from jsonb_each(entry.value) limit 1;
      if not public.app_json_compare(public.app_json_value(p_doc,opval->0), op, public.app_json_value(p_doc,opval->1)) then return false; end if;
    else
      actual := p_doc -> entry.key; expected := entry.value;
      if jsonb_typeof(expected) = 'object' and exists(select 1 from jsonb_object_keys(expected) as keys(key) where left(keys.key,1)='$') then
        for opentry in select key,value from jsonb_each(expected) loop
          op:=opentry.key; opval:=opentry.value;
          if op = '$options' then continue; end if;
          if op = '$regex' then
            options := expected->>'$options';
            if actual is null then return false; end if;
            if options like '%i%' then
              if not public.app_json_compare(actual, '$regex', opval) then return false; end if;
            elsif not (coalesce(actual #>> '{}','') ~ (opval #>> '{}')) then return false;
            end if;
          elsif not public.app_json_compare(actual, op, opval) then return false;
          end if;
        end loop;
      elsif actual is distinct from expected then return false;
      end if;
    end if;
  end loop;
  return true;
end $$;

create or replace function public.app_find_docs(p_collection text, p_filter jsonb default '{}', p_sort jsonb default '[]', p_limit integer default 10000)
returns jsonb language plpgsql security definer set search_path=public as $$
declare sort_expr text := ''; item jsonb; key text; direction integer; query text; result jsonb;
begin
  for item in select value from jsonb_array_elements(coalesce(p_sort,'[]')) loop
    key := item->>0; direction := coalesce((item->>1)::integer,1);
    if sort_expr <> '' then sort_expr := sort_expr || ', '; end if;
    sort_expr := sort_expr || format('(data -> %L) %s nulls last', key, case when direction < 0 then 'desc' else 'asc' end);
  end loop;
  query := 'select data from public.app_documents where collection = $1 and public.app_matches(data,$2)';
  if sort_expr <> '' then query := query || ' order by ' || sort_expr; end if;
  query := query || ' limit ' || greatest(1,least(coalesce(p_limit,10000),50000));
  execute 'select coalesce(jsonb_agg(data), ''[]''::jsonb) from (' || query || ') rows_' into result using p_collection,p_filter;
  return result;
end $$;

create or replace function public.app_count_docs(p_collection text, p_filter jsonb default '{}')
returns bigint language sql security definer set search_path=public as $$
 select count(*) from public.app_documents where collection=p_collection and public.app_matches(data,p_filter)
$$;

create or replace function public.app_apply_update(p_doc jsonb, p_update jsonb)
returns jsonb language plpgsql immutable as $$
declare result jsonb:=p_doc; section text; field record; oldval numeric; addval numeric;
begin
  if p_update ? '$set' then
    for field in select key,value from jsonb_each(p_update->'$set') loop result:=jsonb_set(result,array[field.key],field.value,true); end loop;
  end if;
  if p_update ? '$inc' then
    for field in select key,value from jsonb_each(p_update->'$inc') loop
      oldval:=coalesce((result->>field.key)::numeric,0); addval:=(field.value#>>'{}')::numeric;
      result:=jsonb_set(result,array[field.key],to_jsonb(oldval+addval),true);
    end loop;
  end if;
  if p_update ? '$push' then
    for field in select key,value from jsonb_each(p_update->'$push') loop
      result:=jsonb_set(result,array[field.key],coalesce(result->field.key,'[]'::jsonb)||jsonb_build_array(field.value),true);
    end loop;
  end if;
  return result;
end $$;

create or replace function public.app_update_docs(p_collection text,p_filter jsonb,p_update jsonb,p_upsert boolean default false,p_many boolean default false)
returns jsonb language plpgsql security definer set search_path=public as $$
declare row_ record; n integer:=0; changed integer:=0; newdoc jsonb; seed jsonb:='{}'; kv record;
begin
  for row_ in select * from public.app_documents where collection=p_collection and public.app_matches(data,p_filter) for update loop
    n:=n+1; newdoc:=public.app_apply_update(row_.data,p_update);
    update public.app_documents set data=newdoc,updated_at=now() where collection=p_collection and doc_id=row_.doc_id;
    changed:=changed+1;
    if not p_many then exit; end if;
  end loop;
  if n=0 and p_upsert then
    for kv in select key,value from jsonb_each(coalesce(p_filter,'{}')) where left(key,1)<>'$' and jsonb_typeof(value)<>'object' loop seed:=jsonb_set(seed,array[kv.key],kv.value,true); end loop;
    newdoc:=public.app_apply_update(seed,p_update);
    insert into public.app_documents(collection,doc_id,data) values(p_collection,coalesce(newdoc->>'id',md5(random()::text || clock_timestamp()::text)),newdoc);
    n:=1; changed:=1;
  end if;
  return jsonb_build_object('matched',n,'modified',changed);
end $$;

create or replace function public.app_delete_docs(p_collection text,p_filter jsonb,p_many boolean default false)
returns integer language plpgsql security definer set search_path=public as $$
declare row_ record; n integer:=0;
begin
  for row_ in select doc_id from public.app_documents where collection=p_collection and public.app_matches(data,p_filter) loop
    delete from public.app_documents where collection=p_collection and doc_id=row_.doc_id;
    n:=n+1; if not p_many then exit; end if;
  end loop;
  return n;
end $$;

grant execute on function public.app_find_docs(text,jsonb,jsonb,integer) to service_role;
grant execute on function public.app_count_docs(text,jsonb) to service_role;
grant execute on function public.app_update_docs(text,jsonb,jsonb,boolean,boolean) to service_role;
grant execute on function public.app_delete_docs(text,jsonb,boolean) to service_role;
grant execute on function public.app_matches(jsonb,jsonb) to service_role;
revoke all on function public.app_find_docs(text,jsonb,jsonb,integer) from public,anon,authenticated;
revoke all on function public.app_count_docs(text,jsonb) from public,anon,authenticated;
revoke all on function public.app_update_docs(text,jsonb,jsonb,boolean,boolean) from public,anon,authenticated;
revoke all on function public.app_delete_docs(text,jsonb,boolean) from public,anon,authenticated;

create or replace function public.app_adjust_stock(p_id text,p_delta numeric,p_require_stock boolean default true)
returns jsonb language plpgsql security definer set search_path=public as $$
declare updated jsonb;
begin
  update public.app_documents
    set data=jsonb_set(data,'{stock}',to_jsonb(coalesce((data->>'stock')::numeric,0)+p_delta),true),updated_at=now()
    where collection='products' and doc_id=p_id and public.app_matches(data,'{"deleted":{"$ne":true}}'::jsonb)
      and (not p_require_stock or coalesce((data->>'stock')::numeric,0)+p_delta>=0)
    returning data into updated;
  return updated;
end $$;

create or replace function public.app_next_counter(p_key text)
returns bigint language plpgsql security definer set search_path=public as $$
declare value_ bigint;
begin
  insert into public.app_documents(collection,doc_id,data)
    values('counters',p_key,jsonb_build_object('key',p_key,'count',1))
    on conflict (collection,doc_id) do update
      set data=jsonb_set(public.app_documents.data,'{count}',to_jsonb(coalesce((public.app_documents.data->>'count')::bigint,0)+1),true),updated_at=now()
    returning (data->>'count')::bigint into value_;
  return value_;
end $$;

grant execute on function public.app_adjust_stock(text,numeric,boolean) to service_role;
grant execute on function public.app_next_counter(text) to service_role;
revoke all on function public.app_adjust_stock(text,numeric,boolean) from public,anon,authenticated;
revoke all on function public.app_next_counter(text) from public,anon,authenticated;

-- Private bucket for product photos, served through the authenticated FastAPI route.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('product-images','product-images',false,5242880,array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do update set public=false,file_size_limit=5242880,
  allowed_mime_types=array['image/jpeg','image/png','image/webp','image/gif'];
