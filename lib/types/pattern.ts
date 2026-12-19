// Pattern-related types for PDF import and viewing

import type { NoteUsed } from '@/lib/patterns/note-used'
import type { NoteAnchor } from '@/lib/patterns/note-parts'

export interface Pattern {
  id: string
  user_id: string
  name: string
  designer?: string
  difficulty?: 'beginner' | 'easy' | 'intermediate' | 'advanced'
  pattern_type?: string
  /** Legacy public URL. Dead since the bucket went private — use storage_path. */
  pdf_url?: string
  /** Object path within the `pattern-pdfs` bucket. Signed on demand for reads. */
  storage_path?: string
  /** Object path of the card photo in the `pattern-images` bucket; null if none. */
  cover_image_path?: string | null
  pdf_filename?: string
  ravelry_id?: number
  ravelry_url?: string
  notes?: string
  selected_size?: string
  tags?: string[]
  created_at?: Date
  updated_at?: Date
  /** Present when the pattern list is read with its progress row embedded. */
  progress?: UserPatternProgress | null
}

export interface PatternDetails {
  id: string
  pattern_id: string
  sizes?: string[]
  finished_measurements?: Record<string, Record<string, string>>
  gauge_stitches?: number
  gauge_rows?: number
  gauge_needle_size?: string
  gauge_notes?: string
  needles?: Array<{
    size: string
    type: string
    length?: string
  }>
  notions?: string[]
  abbreviations?: Record<string, string>
  raw_extraction?: ExtractedPatternData
  construction_method?: string
  stitch_techniques?: string[]
  created_at?: Date
}

export interface PatternMaterial {
  id: string
  pattern_id: string
  yarn_weight?: string
  yarn_name?: string
  yarn_brand?: string
  yardage_needed?: number
  grams_needed?: number
  skeins_needed?: Record<string, number>
  color_name?: string
  color_order?: number
  suggested_stash_yarn_id?: string
  created_at?: Date
}

// === Section types ===

export type SectionType =
  | 'written_instructions'
  | 'chart'
  | 'stitch_pattern'
  | 'schematic'
  | 'notes'

export interface PatternSection {
  id: string
  pattern_id: string
  section_name: string
  section_order: number
  description?: string
  section_type: SectionType
  content?: ChartContent | StitchPatternContent | SchematicContent | NotesContent
  applicable_sizes?: string[]
  created_at?: Date
}

export interface PatternInstruction {
  id: string
  section_id: string
  step_number: number
  instruction_text: string
  row_start?: number
  row_end?: number
  is_repeat?: boolean
  repeat_count?: string
  is_setup_row?: boolean
  is_decrease_row?: boolean
  is_increase_row?: boolean
  notes?: string
  size_variations?: Record<string, string>
  measurement_target?: string
  stitch_references?: string[]
  created_at?: Date
}

// === Stitch glossary ===

export interface PatternStitchGlossary {
  id: string
  pattern_id: string
  abbreviation: string
  name?: string
  description: string
  stitch_count_change?: number
  category?: 'decrease' | 'increase' | 'cable' | 'lace' | 'texture' | 'other'
  created_at?: Date
}

// === Progress tracking ===

export interface UserPatternProgress {
  id: string
  user_id: string
  pattern_id: string
  project_id?: string
  current_section_id?: string
  current_instruction_id?: string
  completed_instructions?: string[]
  selected_size?: string
  row_counter?: number
  repeat_counter?: number
  progress_notes?: string
  chart_position?: {
    section_id: string
    chart_row: number
    chart_col: number
  }
  completed_sections?: string[]
  started_at?: Date
  last_worked_at?: Date
  completed_at?: Date
}

/**
 * A named tally a knitter keeps while working a pattern — rows, repeats,
 * decreases. Separate from UserPatternProgress.row_counter, which is a single
 * fixed slot; a pattern can have as many of these as the knitter adds.
 */
export interface PatternCounter {
  id: string
  user_id: string
  pattern_id: string
  name: string
  value: number
  position: number
  created_at?: string
  updated_at?: string
}

/**
 * A knitter's note on one part of a pattern, for one size. See
 * lib/patterns/note-parts.ts for how parts are keyed, and the
 * 20261123170000_pattern_notes_parts migration for the table.
 */
export interface PatternNote {
  id: string
  user_id: string
  pattern_id: string
  /** The size being knit when the note was written; null if none was chosen. */
  size: string | null
  /** At most one of these four is set; none means the whole pattern. */
  instruction_id: string | null
  section_id: string | null
  material_id: string | null
  anchor: NoteAnchor | null
  part_key: string
  part_label: string | null
  /** Free text; '' when only `used` was filled in. */
  note_text: string
  /** Gauge, needles and yarn: what the knitter used. See lib/patterns/note-used.ts. */
  used: NoteUsed | null
  created_at: string
  updated_at: string
}

/** Another upload of the same pattern, whose notes are shown alongside. */
export interface LinkedPatternCopy {
  id: string
  name: string
  selected_size: string | null
}

// === Complete pattern with all related data ===

export interface FullPattern {
  pattern: Pattern
  details?: PatternDetails
  materials: PatternMaterial[]
  sections: Array<PatternSection & { instructions: PatternInstruction[] }>
  stitch_glossary: PatternStitchGlossary[]
  progress?: UserPatternProgress
  notes: PatternNote[]
}

// === Section content types ===

export interface ChartContent {
  chart_type: 'knitting' | 'colorwork' | 'lace' | 'cable' | 'other'
  total_rows: number
  total_stitches: number
  grid?: string[][]
  legend?: Record<string, string>
  read_flat?: boolean
  written_equivalent?: Array<{
    row: number
    right_side: boolean
    text: string
  }>
  notes?: string
}

export interface StitchPatternContent {
  stitch_name: string
  panel_width: number
  row_repeat: number
  instructions: Array<{
    row: number
    text: string
    right_side?: boolean
  }>
  chart?: ChartContent
  notes?: string
}

export interface SchematicContent {
  description: string
  measurements: Record<string, Record<string, string>>
  notes?: string
}

export interface NotesContent {
  text: string
  topics?: string[]
}

// === Extraction types (Claude API response) ===

export interface ExtractedInstruction {
  step_number: number
  instruction_text: string
  row_start?: number
  row_end?: number
  is_repeat?: boolean
  repeat_count?: string
  is_setup_row?: boolean
  is_decrease_row?: boolean
  is_increase_row?: boolean
  notes?: string
  size_variations?: Record<string, string>
  measurement_target?: string
  stitch_references?: string[]
}

export interface ExtractedStitchGlossaryEntry {
  abbreviation: string
  name?: string
  description: string
  stitch_count_change?: number
  category?: 'decrease' | 'increase' | 'cable' | 'lace' | 'texture' | 'other'
}

// Discriminated union for sections

interface ExtractedSectionBase {
  section_name: string
  section_order: number
  description?: string
  applicable_sizes?: string[]
}

export interface ExtractedWrittenSection extends ExtractedSectionBase {
  section_type: 'written_instructions'
  instructions: ExtractedInstruction[]
}

export interface ExtractedChartSection extends ExtractedSectionBase {
  section_type: 'chart'
  content: ChartContent
}

export interface ExtractedStitchPatternSection extends ExtractedSectionBase {
  section_type: 'stitch_pattern'
  content: StitchPatternContent
}

export interface ExtractedSchematicSection extends ExtractedSectionBase {
  section_type: 'schematic'
  content: SchematicContent
}

export interface ExtractedNotesSection extends ExtractedSectionBase {
  section_type: 'notes'
  content: NotesContent
}

export type ExtractedSection =
  | ExtractedWrittenSection
  | ExtractedChartSection
  | ExtractedStitchPatternSection
  | ExtractedSchematicSection
  | ExtractedNotesSection

// Top-level extraction result from Claude

export interface ExtractedPatternData {
  name: string
  designer?: string
  difficulty?: 'beginner' | 'easy' | 'intermediate' | 'advanced'
  pattern_type?: string
  construction_method?: string
  stitch_techniques?: string[]
  /** Notes to keep in mind beyond the step they're written in. See lib/patterns/reminders.ts. */
  reminders?: Array<{ text: string; sections: string[]; trigger?: string | null }>
  details: {
    sizes?: string[]
    finished_measurements?: Record<string, Record<string, string>>
    gauge?: {
      stitches?: number
      rows?: number
      needle_size?: string
      notes?: string
    }
    needles?: Array<{
      size: string
      type: string
      length?: string
    }>
    notions?: string[]
    abbreviations?: Record<string, string>
  }
  materials: Array<{
    yarn_weight?: string
    yarn_name?: string
    yarn_brand?: string
    yardage_needed?: number
    grams_needed?: number
    skeins_needed?: Record<string, number>
    color_name?: string
    color_order?: number
  }>
  stitch_glossary?: ExtractedStitchGlossaryEntry[]
  sections: ExtractedSection[]
}
