-- Chạy file này trong Supabase → SQL Editor SAU khi đã chạy schema.sql. Chạy lại nhiều lần được.
-- CẢNH BÁO: nếu đã chạy cloud-storage.sql thì sau khi chạy lại file này PHẢI chạy lại cloud-storage.sql,
-- vì file này tạo lại policy cũ, KHÔNG kiểm tra tài khoản đã được admin duyệt.
-- Mỗi tài khoản chỉ có MỘT thiết bị "đang hoạt động". Đăng nhập ở máy mới sẽ đá máy cũ ra.

create table if not exists public.active_device (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  device_id  text not null,
  claimed_at timestamptz not null default now()
);
alter table public.active_device enable row level security;

drop policy if exists "active_device_read_own" on public.active_device;
create policy "active_device_read_own" on public.active_device
  for select to authenticated using (user_id = auth.uid());
-- Cố ý KHÔNG có policy ghi: chỉ ghi được qua hàm claim_device bên dưới.

create or replace function public.claim_device(p_device_id text)
returns void language sql security definer set search_path = public as $$
  insert into public.active_device (user_id, device_id)
  values (auth.uid(), p_device_id)
  on conflict (user_id) do update set device_id = excluded.device_id, claimed_at = now();
$$;
revoke all on function public.claim_device(text) from public, anon;
grant execute on function public.claim_device(text) to authenticated;

-- Thiết bị gọi API có phải thiết bị đang hoạt động không? (app gửi header x-device-id)
create or replace function public.device_ok()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.active_device d
    where d.user_id = auth.uid()
      and d.device_id = coalesce((current_setting('request.headers', true)::json ->> 'x-device-id'), '')
  );
$$;
revoke all on function public.device_ok() from public, anon;
grant execute on function public.device_ok() to authenticated;

-- Dữ liệu chỉ ghi/đọc được từ thiết bị đang hoạt động
drop policy if exists "cards_own"    on public.cards;
drop policy if exists "reviews_own"  on public.reviews;
drop policy if exists "settings_own" on public.settings;
create policy "cards_own"    on public.cards    for all to authenticated
  using (user_id = auth.uid() and (select public.device_ok()))
  with check (user_id = auth.uid() and (select public.device_ok()));
create policy "reviews_own"  on public.reviews  for all to authenticated
  using (user_id = auth.uid() and (select public.device_ok()))
  with check (user_id = auth.uid() and (select public.device_ok()));
create policy "settings_own" on public.settings for all to authenticated
  using (user_id = auth.uid() and (select public.device_ok()))
  with check (user_id = auth.uid() and (select public.device_ok()));

-- Bật Realtime để máy cũ biết ngay khi bị đá ra
do $$ begin
  alter publication supabase_realtime add table public.active_device;
exception when duplicate_object then null; end $$;
