-- Chạy trong Supabase → SQL Editor, SAU schema.sql và single-device.sql. Chạy lại nhiều lần được.
-- Thêm: duyệt tài khoản bởi admin + kho lưu dữ liệu theo tài khoản (user_kv).

-- ============ 1) Hồ sơ + duyệt tài khoản ============
create table if not exists public.profiles (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  email      text not null,
  status     text not null default 'pending' check (status in ('pending','approved','rejected')),
  is_admin   boolean not null default false,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
alter table public.profiles enable row level security;
revoke all on public.profiles from anon;

-- Đăng ký mới luôn ở trạng thái "pending"
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, email) values (new.id, new.email) on conflict do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Tài khoản đã tồn tại từ trước: coi như đã duyệt
insert into public.profiles (user_id, email, status)
  select id, coalesce(email, ''), 'approved' from auth.users
  on conflict do nothing;

create or replace function public.is_approved()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where user_id = auth.uid() and status = 'approved');
$$;
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where user_id = auth.uid() and status = 'approved' and is_admin);
$$;
revoke all on function public.is_approved(), public.is_admin() from public, anon;
grant execute on function public.is_approved(), public.is_admin() to authenticated;

-- Mỗi người xem hồ sơ của mình; admin xem tất cả. KHÔNG có policy ghi: chỉ đổi trạng thái qua hàm bên dưới.
drop policy if exists "profiles_read" on public.profiles;
create policy "profiles_read" on public.profiles for select to authenticated
  using (user_id = auth.uid() or (select public.is_admin()));

create or replace function public.admin_set_status(p_user uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if p_status not in ('approved','rejected','pending') then raise exception 'bad status'; end if;
  if p_user = auth.uid() then raise exception 'cannot change own status'; end if;
  update public.profiles set status = p_status, decided_at = now() where user_id = p_user;
  if p_status <> 'approved' then
    delete from public.active_device where user_id = p_user;  -- đá thiết bị đang dùng
  end if;
end $$;
revoke all on function public.admin_set_status(uuid, text) from public, anon;
grant execute on function public.admin_set_status(uuid, text) to authenticated;

-- ============ 2) Chiếm thiết bị chỉ dành cho tài khoản đã duyệt ============
create or replace function public.claim_device(p_device_id text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_approved() then raise exception 'not approved'; end if;
  insert into public.active_device (user_id, device_id) values (auth.uid(), p_device_id)
  on conflict (user_id) do update set device_id = excluded.device_id, claimed_at = now();
end $$;

-- Một lần gọi cho: trạng thái duyệt, quyền admin, thiết bị đang hoạt động
create or replace function public.session_check(p_device_id text)
returns table (status text, is_admin boolean, device text)
language sql stable security definer set search_path = public as $$
  select p.status, p.is_admin,
         case when d.device_id is null then 'none'
              when d.device_id = p_device_id then 'yes' else 'no' end
  from public.profiles p
  left join public.active_device d on d.user_id = p.user_id
  where p.user_id = auth.uid();
$$;
revoke all on function public.session_check(text) from public, anon;
grant execute on function public.session_check(text) to authenticated;

-- ============ 3) Kho dữ liệu theo tài khoản ============
-- key = 'meta' (thống kê, danh sách riêng, cài đặt, thám hiểm...), 'exam:attempts', 'exam:mistakes', 'exam:set:<id>'
create table if not exists public.user_kv (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  key        text not null,
  data       jsonb not null,
  updated_at bigint not null,
  primary key (user_id, key)
);
alter table public.user_kv enable row level security;
revoke all on public.user_kv from anon;

-- Chỉ tài khoản đã duyệt VÀ đang ở đúng thiết bị mới đọc/ghi được dữ liệu
create or replace function public.access_ok()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_approved() and public.device_ok();
$$;
revoke all on function public.access_ok() from public, anon;
grant execute on function public.access_ok() to authenticated;

drop policy if exists "cards_own"    on public.cards;
drop policy if exists "reviews_own"  on public.reviews;
drop policy if exists "settings_own" on public.settings;
drop policy if exists "kv_own"       on public.user_kv;
create policy "cards_own"    on public.cards    for all to authenticated
  using (user_id = auth.uid() and (select public.access_ok()))
  with check (user_id = auth.uid() and (select public.access_ok()));
create policy "reviews_own"  on public.reviews  for all to authenticated
  using (user_id = auth.uid() and (select public.access_ok()))
  with check (user_id = auth.uid() and (select public.access_ok()));
create policy "settings_own" on public.settings for all to authenticated
  using (user_id = auth.uid() and (select public.access_ok()))
  with check (user_id = auth.uid() and (select public.access_ok()));
create policy "kv_own"       on public.user_kv  for all to authenticated
  using (user_id = auth.uid() and (select public.access_ok()))
  with check (user_id = auth.uid() and (select public.access_ok()));

-- ============ 4) TẠO ADMIN ĐẦU TIÊN ============
-- Đăng ký tài khoản của bạn trong app trước, rồi chạy (đổi email):
--   update public.profiles set is_admin = true, status = 'approved' where email = 'ban@example.com';
