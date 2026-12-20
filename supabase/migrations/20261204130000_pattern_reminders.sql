-- Reminders: notes in a pattern the knitter has to keep in mind beyond the
-- step they appear in, e.g. "Use the German Short Row technique ... when the
-- pattern says to 'turn'". The pattern page highlights each one where it is
-- written and repeats it on the steps it applies to.
--
-- A JSON array of { text, sections, trigger? }:
--   text      the note, verbatim from the pattern
--   sections  names of the sections (pattern_sections.section_name) it covers
--   trigger   optional word in the instructions that calls for it ("turn");
--             when set, step-by-step repeats the note only on steps using it
--
-- Null means the pattern has not been checked for reminders yet (patterns
-- extracted before this column; see scripts/backfill-reminders.ts); an empty
-- array means it was checked and has none.

alter table pattern_details
  add column if not exists reminders jsonb;

comment on column pattern_details.reminders is
  'Notes to keep in mind across steps: [{ text, sections, trigger? }]. Null = not yet checked.';
