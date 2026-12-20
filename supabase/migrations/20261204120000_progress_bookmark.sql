-- A bookmark: one place in a pattern's text, set by tapping a word.
--
-- Kept on the knitter's progress row, so there is one per user per pattern
-- copy and placing it again moves it. `bookmark_offset` is the character
-- position, within that step's instruction text, of the word the bookmark
-- sits on. Placing a bookmark also moves `current_instruction_id` there (in
-- the API), so Continue opens step-by-step at it.

alter table user_pattern_progress
  add column if not exists bookmark_instruction_id uuid
    references pattern_instructions(id) on delete set null,
  add column if not exists bookmark_offset integer,
  add column if not exists bookmark_set_at timestamptz;

alter table user_pattern_progress
  drop constraint if exists user_pattern_progress_bookmark_offset_check;
alter table user_pattern_progress
  add constraint user_pattern_progress_bookmark_offset_check
  check (bookmark_offset is null or bookmark_offset >= 0);

comment on column user_pattern_progress.bookmark_instruction_id is
  'The step the bookmark is in. Null when no bookmark is set.';
comment on column user_pattern_progress.bookmark_offset is
  'Character offset of the bookmarked word within that step''s instruction text.';
