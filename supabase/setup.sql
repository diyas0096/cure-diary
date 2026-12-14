-- Начальная схема для отдельного пустого проекта Supabase. Выполните через SQL Editor.
-- Email provider: разрешите регистрацию и отключите Confirm email для учебных
-- синтетических адресов. В HTML укажите Project URL и публичный ключ приложения.
begin;

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  ix_i text not null unique check (ix_i ~ '^[0-9a-f]{64}$'),
  ix_p text not null unique check (ix_p ~ '^[0-9a-f]{64}$'),
  ix_n text not null unique check (ix_n ~ '^[0-9a-f]{64}$'),
  ix_m text unique check (ix_m ~ '^[0-9a-f]{64}$'),
  salt text not null check (salt ~ '^[A-Za-z0-9+/]{22}==$'),
  blob text not null check (blob ~ '^[A-Za-z0-9+/]{16}[.][A-Za-z0-9+/]+={0,2}$')
);

alter table public.profiles enable row level security;

revoke all on public.profiles from public, anon, authenticated;
grant usage on schema public to anon, authenticated;
grant select (user_id, blob) on public.profiles to authenticated;
grant insert (user_id, ix_i, ix_p, ix_n, ix_m, salt, blob) on public.profiles to authenticated;
grant update (blob) on public.profiles to authenticated;

create policy profiles_read_own on public.profiles
  for select to authenticated using (user_id = (select auth.uid()));
create policy profiles_create_own on public.profiles
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy profiles_update_own on public.profiles
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Метаданные, необходимые для авторизации и выведения ключа из пароля.
create function public.login_info(kind text, h text)
returns table(ix_i text, salt text)
language sql stable security definer set search_path = ''
as $function$
  select p.ix_i, p.salt from public.profiles as p
  where h ~ '^[0-9a-f]{64}$'
    and ((kind = 'i' and p.ix_i = h)
      or (kind = 'p' and p.ix_p = h)
      or (kind = 'm' and p.ix_m = h))
  limit 1;
$function$;

revoke all on function public.login_info(text, text) from public, anon, authenticated, service_role;
grant execute on function public.login_info(text, text) to anon, authenticated;

-- Идентификатор владельца берётся из авторизованного сеанса. Удаление
-- профиля с зашифрованным дневником обеспечивает внешний ключ ON DELETE CASCADE.
create function public.delete_me()
returns void
language plpgsql security definer set search_path = ''
as $function$
declare
  owner_id uuid := auth.uid();
begin
  if owner_id is null then
    raise exception 'Требуется активный сеанс' using errcode = '42501';
  end if;
  delete from auth.users as u where u.id = owner_id;
  if not found then
    raise exception 'Аккаунт не найден' using errcode = 'P0002';
  end if;
end;
$function$;

revoke all on function public.delete_me() from public, anon, authenticated, service_role;
grant execute on function public.delete_me() to authenticated;

notify pgrst, 'reload schema';
commit;
