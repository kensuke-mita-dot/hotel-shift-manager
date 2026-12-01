-- ============================================================
-- 014: 使わなくなったカレンダー購読用トークンを削除
-- （Googleカレンダー連携はボタン一発の反映に変更し、購読URLはやめた）
-- ============================================================
drop index if exists idx_profiles_calendar_token;
alter table profiles drop column if exists calendar_token;
