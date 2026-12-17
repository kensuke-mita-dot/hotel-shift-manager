-- ============================================================
-- 015: 希望のコメント（人×日）
--   スタッフが希望を出すときに、日ごとにひとこと添えられる（例：19時以降なら可）
--   本人は提出期限内なら書ける。管理者は読み書きできる
-- ============================================================
create table if not exists request_comments (
  staff_id    uuid not null references profiles(id) on delete cascade,
  date        date not null,
  comment     text not null check (char_length(comment) between 1 and 100),
  updated_at  timestamptz not null default now(),
  primary key (staff_id, date)
);
create index if not exists idx_request_comments_date on request_comments (date);
alter table request_comments enable row level security;
drop policy if exists "own comments read"  on request_comments;
drop policy if exists "own comments write" on request_comments;
drop policy if exists "admin comments"     on request_comments;
create policy "own comments read"  on request_comments for select to authenticated using (staff_id = auth.uid());
create policy "own comments write" on request_comments for all    to authenticated
  using (staff_id = auth.uid() and can_edit_requests(staff_id, date))
  with check (staff_id = auth.uid() and can_edit_requests(staff_id, date));
create policy "admin comments"     on request_comments for all    to authenticated using (is_admin()) with check (is_admin());
