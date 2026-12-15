-- TOEIC Recall: schema đồng bộ tiến độ.
-- Chạy toàn bộ file này trong Supabase → SQL Editor → New query → Run.
-- Có thể chạy lại nhiều lần (idempotent).
-- CẢNH BÁO: nếu đã chạy cloud-storage.sql thì sau khi chạy lại file này PHẢI chạy lại cloud-storage.sql,
-- vì file này tạo lại policy cũ, KHÔNG kiểm tra tài khoản đã được admin duyệt.

-- Mỗi thẻ: toàn bộ trạng thái thẻ ở dạng JSON (không phụ thuộc cấu trúc nội bộ của app).
create table if not exists public.cards (
  user_id    uuid   not null default auth.uid() references auth.users(id) on delete cascade,
  word_id    text   not null,
  data       jsonb  not null,
  updated_at bigint not null,            -- mili-giây; bản mới hơn thắng khi gộp
  primary key (user_id, word_id)
);

-- Nhật ký ôn: chỉ thêm, không sửa.
create table if not exists public.reviews (
  user_id uuid   not null default auth.uid() references auth.users(id) on delete cascade,
  word_id text   not null,
  ts      bigint not null,               -- thời điểm chấm (ms)
  data    jsonb  not null,               -- rating, n, ...
  primary key (user_id, word_id, ts)
);

-- Cài đặt: một dòng mỗi người (mức nhớ mục tiêu, từ mới/ngày, tham số FSRS cá nhân, mục tiêu tuần...).
create table if not exists public.settings (
  user_id    uuid   primary key default auth.uid() references auth.users(id) on delete cascade,
  data       jsonb  not null,
  updated_at bigint not null
);

-- Bật Row Level Security: mỗi người chỉ thấy và sửa dữ liệu của chính mình.
alter table public.cards    enable row level security;
alter table public.reviews  enable row level security;
alter table public.settings enable row level security;

drop policy if exists "cards_own"    on public.cards;
drop policy if exists "reviews_own"  on public.reviews;
drop policy if exists "settings_own" on public.settings;

create policy "cards_own"    on public.cards    for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "reviews_own"  on public.reviews  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "settings_own" on public.settings for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Người chưa đăng nhập (anon) không có quyền gì trên các bảng này.
revoke all on public.cards, public.reviews, public.settings from anon;

-- Cho phép người dùng tự xóa tài khoản (kèm toàn bộ dữ liệu nhờ on delete cascade).
create or replace function public.delete_my_account()
returns void
language sql
security definer
set search_path = public, auth
as $$
  delete from auth.users where id = auth.uid();
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
