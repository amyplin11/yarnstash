# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

YarnStash is a knitting project manager built with Next.js 16 (App Router), Supabase, and Tailwind CSS 4. It lets users manage their yarn stash, track knitting projects, browse a global yarn catalog (imported from Ravelry), and upload knitting pattern PDFs for AI-powered extraction.

## Commands

- `npm run dev` — Start dev server (Next.js)
- `npm run build` — Production build
- `npm run lint` — ESLint (flat config, next/core-web-vitals + typescript)
- `npm run typecheck` — Run `tsc --noEmit` (check types without building)
- `npm run import:yarns` — Import yarns from Ravelry API into Supabase
- `npm run import:yarns:resume` — Resume a previously interrupted import

### Database (Supabase CLI)

The CLI is pinned as a dev dependency. Run `npx supabase login` and `npm run db:link` once per checkout, then:

- `npm run db:pull` — Write a migration from the live schema (**do this first** — see the warning below)
- `npm run db:push` — Apply pending migrations to the hosted project
- `npm run db:diff -- <name>` — Generate a migration from dashboard changes
- `npm run db:migrations` — Compare applied migrations, local vs remote

Local stack (Docker), so development doesn't have to run against production:

- `npm run db:start` / `db:stop` / `db:status` — Boot, halt, and inspect the local stack
- `npm run db:reset` — Rebuild the local database: migrations, then `supabase/seed.sql`. Local only; resetting the hosted database would need an explicit `--linked`, which no script passes.
- `npm run db:seed:generate` — Regenerate `supabase/seed.sql` from the hosted catalog (~300 yarns sampled across weight categories)

`db:link` targets the production ref by default; set `SUPABASE_PROJECT_REF` to point a checkout at a different project.

⚠️ The hosted database predates migration tracking: every table exists in production but none is described in this repo, so the schema **cannot currently be recreated from source**. Until `npm run db:pull` has been run and its baseline committed, **the local stack does not work** — `db:reset` would produce a database holding only `pattern_jobs`, and the seed would fail against it. Details in `supabase/README.md`.

### Validation workflow

Always run before committing: `npm run lint && npm run typecheck`. The build (`npm run build`) is the definitive check — if it passes, the code is shippable. No test framework is configured yet (Vitest is planned).

## Architecture

### Data layer: two kinds of Supabase clients

- `lib/supabase/client.ts` — Browser client (uses cookie-based auth storage). Import the singleton `supabase`.
- `lib/supabase/server.ts` — Server-side client (reads auth from `next/headers` cookies). Call `createServerClient()` in API routes and server components.
- The import script (`scripts/import-yarns.ts`) uses a separate admin client with `SUPABASE_SERVICE_ROLE_KEY` to bypass RLS.

### Database tables (Supabase)

**User-scoped (RLS by `user_id`):** `stash_yarns`, `projects`, `project_yarns`, `patterns`, `pattern_details`, `pattern_materials`, `pattern_sections`, `pattern_instructions`, `pattern_stitch_glossary`, `user_pattern_progress`, `pattern_notes`, `pattern_jobs`, `pattern_counters`

`pattern_jobs` is read-only to users (select policy only) — it is written by the background extraction worker via the service-role client.

**Global (read-only for authenticated users):** `yarns`, `yarn_fibers`, `yarn_photos` — populated via the Ravelry import script. The `yarns` table has a `search_vector` tsvector column for full-text search and a `raw_data` JSONB column with the complete Ravelry API response.

Migrations are in `supabase/migrations/`, managed by the Supabase CLI and applied with `npm run db:push`. See `supabase/README.md` — the existing schema has not been captured as a baseline yet.

### API routes (`app/api/`)

- `/api/yarns` — Search the global yarn catalog (full-text search, weight/brand filters, pagination). Brands are matched exactly and the `brand` param may repeat to select several
- `/api/yarns/[id]` — Single yarn detail
- `/api/yarns/brands` — Distinct brand list for the brand filter, ranked by match quality then popularity (auth required)
- `/api/yarns/suggest` — Search-bar autocomplete: brand + yarn suggestions for a partial query (auth required)

The brand list behind those last two routes is derived, not stored. There is no `yarn_companies` table, PostgREST has no DISTINCT, and aggregate functions are disabled on this project, so `lib/yarns/brand-index.ts` sweeps the catalog once and caches the ~13k distinct brands in memory for 6 hours. Autocomplete only uses the index once it is warm, so a keystroke never waits on that sweep. Two performance constraints drive the rest: brand filtering uses exact matching because `ILIKE` with a leading wildcard forces a sequential scan (~2.2s vs ~0.3s), and suggestions go through `search_vector` with a `to_tsquery` prefix (`malab:*`) because `ILIKE` name search measured ~7.5s.
- `/api/stash` — CRUD for user's personal yarn stash (auth required)
- `/api/stash/[id]` — Single stash yarn
- `/api/projects` — List (GET) and create (POST) the user's projects; each row carries its `project_yarns` via a PostgREST embed
- `/api/projects/[id]` — Single project: GET, PATCH (a `yarns` array replaces the project's yarn list), DELETE

The projects routes speak the database's snake_case shape, like `/api/stash`; `projectRowToProject()` converts to the camelCase `Project` the UI uses. Body → column mapping is shared between the two route files by `lib/projects/columns.ts`, which lives outside `app/api/` because a Next route file may only export route handlers.
- `/api/patterns` — User's patterns
- `/api/patterns/upload` — PDF upload → store in Supabase Storage → detect available sizes (phase 1)
- `/api/patterns/upload/extract` — Queue a full extraction for a selected size; returns `202 { jobId }` (phase 2)
- `/api/patterns/jobs/[id]` — Poll extraction job status
- `/api/patterns/[id]/pdf` — Redirects to a 60-second signed URL for the stored PDF. The `pattern-pdfs` bucket is private, so this route is the only read path; `patterns.storage_path` (not the legacy `pdf_url`) is the source of truth
- `/api/patterns/[id]/cover` — Redirects to a signed URL for the pattern's card photo (`patterns.cover_image_path` in the private `pattern-images` bucket); 404 when there is none
- `/api/patterns/[id]/images` — Images embedded in the pattern PDF, as signed URLs. The extraction job stores them alongside the pattern (`lib/patterns/pattern-images.ts`, under `<userId>/pattern-images/<patternId>/` in `pattern-pdfs`, with a `manifest.json` instead of a table); patterns that predate this are processed on first request. Only raster images are found — vector-drawn charts are not images in the PDF. This gallery (unpdf + sharp) is separate from the single cover photo below (mupdf)

Cover photos come from the PDF itself. `lib/patterns/cover-image.ts` (mupdf + sharp) finds the largest image on the first page or two, renders that region of the page and saves it as a WebP keyed by the PDF's hash, so copies of one PDF share a cover. The extraction worker does this after saving a pattern; a failure is logged, never fatal. `npm run covers:backfill` fills in patterns that have none. A PDF with no photo gets no cover, and its card shows `PatternDoodle`, a line drawing picked from `pattern_type` (then the name). `mupdf` is listed in `serverExternalPackages` because it loads a WASM file from next to itself.
- `/api/patterns/[id]/counters` — List (GET) and add (POST) a pattern's stitch counters
- `/api/patterns/[id]/counters/[counterId]` — Rename or set the value (PATCH), remove (DELETE)

Counters are named tallies a knitter keeps while working a pattern, stored one row per counter in `pattern_counters` — `user_pattern_progress.row_counter` / `repeat_counter` are two fixed unnamed slots and can't be renamed or multiplied. `StitchCounters` (`app/components/patterns/`) renders them as a card in the pattern overview's side panel (under the notes) and as a compact strip in follow-along mode; taps update locally and the write is debounced, with pending values flushed on unmount.
- `/api/patterns/[id]/bookmark` — Place or move (PUT `{ instruction_id, offset }`) or remove (DELETE) the one bookmark per pattern: a word in a step, stored on `user_pattern_progress` as the step plus the word's character offset. Placing it also moves the saved place there, so Continue opens at it. Clicking the bookmarked word removes it, with an Undo for a few seconds. `lib/patterns/instruction-text.ts` keeps offsets stable however the step is laid out

Every pattern with a gauge opens with a "Gauge swatch" section (knit, block, measure), written by `lib/patterns/gauge-swatch.ts` from the pattern's gauge and stored as an ordinary section at `section_order` 0, so notes, bookmarks and progress work on it. The extraction worker adds it after saving a pattern (skipped when the pattern has its own swatch/gauge section or no gauge); `npm run swatch:backfill` adds it to older patterns.

Reminders are notes a pattern expects you to remember after reading past them ("Use the German Short Row technique … when the pattern says to 'turn'"). Extraction returns them as `reminders` (`{ text, sections, trigger? }`), stored in `pattern_details.reminders`; null means not yet checked, and `npm run reminders:backfill` fills older patterns from their extracted text. `lib/patterns/reminders.ts` decides placement: the note is shaded where it is written, its trigger word is picked out in the sections it covers, and a Remember card (`ReminderCallout`) repeats it at the top of those sections and above each step-by-step step that uses the trigger.
- `/api/patterns/[id]/notes` — List (GET) this pattern's notes plus its linked copies'; set one part's note for one size (PUT `{ target, size, text }`, empty text deletes)

Notes live in `pattern_notes`: one note per part per size (unique on `user_id, pattern_id, size, part_key`, nulls not distinct). A note attaches to a step (`instruction_id`), a section (`section_id`), a yarn (`material_id`), or a block with no row of its own (`anchor`: `gauge` / `needles` / `notions`); none set means the whole pattern. Gauge, needles and yarn notes also carry `used` (JSONB), the knitter's "what I used" against what the pattern calls for, filled in through a small form (`UsedNote`); its shape and validation live in `lib/patterns/note-used.ts`. `part_key` names the part without row ids (`needles`, `section:body#1`, `step:body#1/12`), computed server-side by `lib/patterns/note-parts.ts`, so a note can be matched on another copy of the pattern. A pattern extracted for one size is its own `patterns` row, so knitting a second size means a second upload; `lib/patterns/linked-copies.ts` links copies by `patterns.pdf_sha256` (set by the extraction worker) or by same name + designer. The page renders `PartNote` under each part and `AllNotesView` for the full list, both fed by one `usePatternNotes(patternId, size)`; notes for other sizes or copies show beneath, read-only, as "For size S".

The yarn form's Yarn and Colorway fields (`YarnUsedFields`, on the shared `ComboField`) suggest but never restrict: yarn from the stash, then the catalog through `/api/yarns/suggest?scope=all` (which includes discontinued yarn); colorway from the stash, then `lib/yarns/common-colors.ts`, because the catalog stores no colorways.

A designer's name links to `/patterns/designer/[name]`, the user's patterns by that designer. Designers are free text on `patterns`, matched ignoring case, spacing and punctuation by `lib/patterns/designer.ts`.

Step-by-step shows the current step between faded previews of its neighbours (`StepPreview`), which are plain text so the current step's card stands out. The card grows with its step: one too long for the screen scrolls together with the previews and fades out at the edges (`trackOverflow`). `StepProgress` runs down the left edge (a mark per step, widening toward the current one; a ribbon on the bookmarked one; hover names the step, click goes; on wide screens the bookmark buttons are pinned beside its top). It hides the floating feedback button, which would cover Previous.

### Context providers

Layout wraps the app in a provider hierarchy: `AuthProvider` → `ProjectsProvider` → `UploadProvider` → Navbar + children + `UploadStatusBar`.

`ProjectsProvider` (`lib/projects/ProjectsContext.tsx`) holds one shared read of the user's projects behind a `useProjects()` hook. The dashboard, the queue page and the sidebar's queued-count badge all want the same list, and the sidebar is mounted on every route, so fetching once here keeps it to a single request per session. It keys its effect off `user.id` rather than the `user` object, which Supabase replaces on every token refresh, and stays signed-out-quiet: no user means no request.

The upload flow uses `useUpload()` hook (from `lib/upload/UploadContext.tsx`) to manage file validation, the two upload phases, and status transitions (`idle` → `uploading` → `selecting_size` → `extracting` → `success`/`error`). The `UploadStatusBar` component renders fixed bottom-right feedback based on this state.

While a job is running, its id is persisted to `localStorage`, so reloading the page rejoins the in-flight extraction rather than orphaning it.

### Pattern PDF extraction

See `docs/pattern-upload-flow.md` for the end-to-end flow, diagrams, failure modes, and known limitations.

`app/api/patterns/upload/route.ts` sends uploaded PDFs to the Anthropic API (Claude Sonnet 4) for structured extraction. The response is parsed as `ExtractedPatternData` and decomposed across multiple tables (pattern_details, pattern_materials, pattern_sections, pattern_instructions, pattern_stitch_glossary).

**Section content polymorphism:** Sections use a `section_type` discriminator. `written_instructions` sections store rows in the `pattern_instructions` table; other types (`chart`, `stitch_pattern`, `schematic`, `notes`) store data as JSONB in the `content` column of `pattern_sections`. The TypeScript types mirror this with a discriminated union on `section_type`.

### What counts as a project "in progress"

Two tables can each claim to describe a project, and they are not the same thing:

- **A pattern you are knitting** — a `patterns` row whose `user_pattern_progress` has `current_instruction_id` set and no `completed_at`. This is what "Start project" on a pattern page creates, and it drives the dashboard's *In progress* stat and the *Current Projects* section on both the dashboard and `/patterns`.
- **A row in `projects`** — the queue. Drives the dashboard's *Queued projects* stat, the sidebar badge and `/queue`. Nothing writes to it yet; there is no create-project UI.

The rule lives in one place, `lib/patterns/progress.ts` (`isActiveProject` / `activeProjects`), because the dashboard and the patterns library once defined it differently and visibly disagreed. A progress row on its own is not enough — one is written as soon as a size is picked, so a pattern that was only opened and sized is not a project yet. Both pages render active projects with the shared `ActiveProjectCard`.

`user_pattern_progress` has a `project_id` column, so a pattern's progress can eventually be tied to a real `projects` row; nothing sets it today.

### Type system

Types are in `lib/types/` and re-exported from `lib/types/index.ts`:
- `yarn.ts` — `Yarn` (UI), `CatalogYarn` (DB/Ravelry), `StashYarn`, plus `catalogYarnToYarn()` converter
- `pattern.ts` — Full pattern model with `ExtractedPatternData` (Claude API response shape) and sections as a discriminated union on `section_type`
- `project.ts` — `Project`, `YarnInProject`

### Component conventions

- All user-facing pages are `'use client'` components
- UI primitives (`Button`, `Card`, `Badge` in `app/components/ui/`) use composition with `variant`/`size`/`className` props
- Pages follow a consistent pattern: auth check → loading skeleton → error card → content
- Never use the browser's `confirm()` / `alert()` (ESLint's `no-alert` rejects them). `useDialog()` from `app/components/ui/DialogProvider.tsx` opens the app's shared modal: `await confirm({ title, message, confirmLabel, destructive })` or `notify({ title, message })`
- New components go in `app/components/<domain>/` (e.g., `yarns/`, `patterns/`). Shared UI primitives go in `app/components/ui/`.

### Auth

`lib/auth/AuthContext.tsx` provides `AuthProvider` and `useAuth()` hook. Wraps the entire app in `layout.tsx`. Uses Supabase email/password auth.

`middleware.ts` guards routing: a signed-out visitor can reach only `/`, `/auth/login`, and `/auth/reset-password`; every other page redirects to login before it renders. It reads the Supabase session cookie directly (deriving `sb-<ref>-auth-token` from `NEXT_PUBLIC_SUPABASE_URL`, matching the storage adapters in `lib/supabase/`) and checks expiry locally — no network call per navigation. An unreadable cookie counts as signed out, so a hand-set junk cookie cannot walk past it.

`/api/*` is deliberately exempt: those routes authenticate themselves and answer `401` in JSON, and redirecting them to an HTML login page would break that contract.

Treat the middleware as a routing gate, not the security boundary. Real enforcement remains RLS on every user-scoped table plus the per-route `getRequestUser()` checks. Pages still run their own `useAuth()` checks, which now act as a second layer rather than the only one.

### Environment variables

Required in `.env.local` (see `.env.example` for the template):
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — Supabase client
- `SUPABASE_SERVICE_ROLE_KEY` — Admin access for import scripts
- `ANTHROPIC_API_KEY` — Pattern PDF extraction
- `RAVELRY_USERNAME`, `RAVELRY_PASSWORD` — Only needed for the yarn import script (not required at runtime)

### Path alias

`@/*` maps to the project root (configured in `tsconfig.json`).

### Yarn import script

`scripts/import-yarns.ts` fetches yarns from the Ravelry API segmented by weight category, with resume support via `.import-progress.json`. It handles rate limiting (429 retry), upserts yarns/fibers/photos, and uses the `SUPABASE_SERVICE_ROLE_KEY` admin client to bypass RLS.

## Coding Conventions

### Naming

- Files/directories: `kebab-case` for routes, `PascalCase` for components (e.g., `YarnCard.tsx`)
- Types/interfaces: `PascalCase` (`CatalogYarn`, `ExtractedPatternData`)
- Functions/variables: `camelCase`
- Database columns: `snake_case` (Supabase/Postgres convention)

### API route patterns

All API routes in `app/api/` follow this structure:
1. Parse request (searchParams for GET, body for POST/PUT/DELETE)
2. Auth check via `getRequestUser()` from `lib/auth/require-user.ts` for user-scoped routes — it returns `{ supabase, userId }`; answer `401` when `userId` is `null`. Do **not** call `supabase.auth.getUser()` per request: it is a network call to `/auth/v1/user`, which Supabase caps at 30 requests per 5 minutes per IP, and one request per route blows that budget during ordinary use. `getRequestUser()` validates a given access token once and caches the answer for 60s (bounded by the token's own expiry)
3. Database operation
4. Return `NextResponse.json()` with appropriate status codes

Return `401` for unauthenticated, `400` for bad input, `404` for missing resources, `500` for unexpected errors. Always return JSON, never throw unhandled.

### Database / migrations

- Create migrations with `npx supabase migration new <name>`; the CLI prefixes a UTC timestamp (`20260726123045_name.sql`), which keeps ordering unambiguous when two people add one at once. Older files used a sequential `001_` prefix — prefer timestamps for anything new.
- New migrations should be additive (add columns/tables, don't drop/rename existing ones in production)
- All user-scoped tables must have RLS policies enforcing `auth.uid() = user_id`
- Use `ON CONFLICT ... DO UPDATE` (upsert) for idempotent imports

### Error handling

- API routes: catch errors and return JSON error responses, never let exceptions propagate as HTML
- Client pages: use the loading/error/content pattern — show a skeleton while loading, an error card on failure
- Supabase calls: always check `{ data, error }` — Supabase client never throws, it returns errors in the response object

## Known Gaps / Planned Improvements

These are documented so Claude knows the current state and can suggest or implement them when relevant:

- **No test framework** — Vitest is the planned choice (fast, ESM-native, works well with Next.js). The middleware route guard is the obvious first thing to cover: its table of path × cookie-state → redirect is pure and easy to assert.
- **Login ignores the intended destination** — the route guard redirects to `/auth/login`, and login always lands on `/stash` afterwards, so a visitor bounced from `/yarns` does not return there. Wiring a `redirectTo` param through the login page would close the loop.
- **No CI/CD** — No GitHub Actions; lint + typecheck + build should run on PRs
- **No Prettier** — Only ESLint; formatting is not enforced
- **No error boundaries** — No React error boundary components for graceful crash recovery
- **Schema not captured in source** — No baseline migration has been generated, so the hosted schema can't be recreated from the repo. This is the single blocker for local development: the scripts, seed data and docs for a local stack are all in place, but `db:reset` can't build a usable database until the baseline exists. Unblocking it needs `npx supabase login` (browser) and the database password, then `npm run db:pull` — commit the result.
- **Dev runs against production** — There is one hosted Supabase project and it holds real data. Until the baseline above is captured and the local stack is usable, editing anything destructive (notably the pattern delete path, which removes storage objects) is being done against live data.
