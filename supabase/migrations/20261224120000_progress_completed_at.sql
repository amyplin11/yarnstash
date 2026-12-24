-- When a pattern was finished; null while it isn't. The app has read this
-- column since the start, but it was created outside these migrations (or not
-- at all), so make sure it is there now that something writes it.

alter table user_pattern_progress
  add column if not exists completed_at timestamptz;

comment on column user_pattern_progress.completed_at is
  'When the knitter marked the pattern done. Null while it is not.';
