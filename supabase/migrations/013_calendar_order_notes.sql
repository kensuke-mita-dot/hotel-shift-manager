-- ============================================================
-- 013: Googleカレンダー連携・並び順・人×日のメモ
-- ============================================================

-- 1. カレンダー購読URL用の秘密のトークン（管理者が発行。再発行で古いURLは使えなくなる）
alter table profiles add column if not exists calendar_token text;
create unique index if not exists idx_profiles_calendar_token on profiles (calendar_token) where calendar_token is not null;

-- 2. 施設の中での並び順（小さいほど上。未設定は自動の並び：管理者→ログインID順）
alter table staff_facilities add column if not exists sort_order integer;

-- 3. 人×日のメモ（研修・遅刻予定など）。本人と管理者が見られる。書けるのは管理者だけ
create table if not exists shift_notes (
  staff_id    uuid not null references profiles(id) on delete cascade,
  date        date not null,
  note        text not null check (char_length(note) between 1 and 200),
  updated_by  uuid references profiles(id),
  updated_at  timestamptz not null default now(),
  primary key (staff_id, date)
);
create index if not exists idx_shift_notes_date on shift_notes (date);
alter table shift_notes enable row level security;
drop policy if exists "own notes read" on shift_notes;
drop policy if exists "admin notes" on shift_notes;
create policy "own notes read" on shift_notes for select to authenticated using (staff_id = auth.uid());
create policy "admin notes"    on shift_notes for all    to authenticated using (is_admin()) with check (is_admin());
