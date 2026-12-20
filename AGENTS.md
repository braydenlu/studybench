# Studybench agent guide

Studybench is a local-first, reusable practice app for multiple courses. Agents
author questions from course materials offline; the app does not call an AI
provider. Keep course content separate from app behavior.

## Start here

- Read [README.md](README.md) for running the app, question formats, progress,
  and course setup.
- For course-specific work, read that course's
  `public/courses/<course-id>/AGENTS.md` first. Use its refined notes before
  consulting raw sources; verify uncertain claims against the source material.
- Keep this guide and the relevant course guide current when durable project
  behavior, course context, sources, or known coverage gaps change. Avoid
  duplicating detailed notes or recording temporary session state.
- When adding a course, adapt the guide copied from
  [the course template](public/courses/_template/AGENTS.md).

## Project map

- `index.html`, `src/main.js`, and `src/styles.css`: interface and interaction.
- `src/grading.js`: bank validation, grading, and item-level feedback data.
- `src/flashcards.js` and `src/cards.js`: flashcard schema validation, cloze parsing, card status, and rating transitions for per-course `flashcards.json`. Flashcards have a study tab with an overview, module/topic/group/status/due-now filters with counts, an optional shuffle queue, reveal, rating, and keyboard shortcuts. Revealed cards link to their source notes and, when `questionId` is set, to a matching practice question.
- `src/content.js`: shared Markdown, KaTeX math, and syntax highlighting renderer.
- `src/deck.js`: multi-select filtering, question/result grouping, and ordering.
- `progress-server.js` and `vite.config.js`: local file-backed progress service
  for the Vite dev and preview servers.
- `src/progress.js`, `src/progress-journal.js`, and `src/progress-patch.js`:
  immediate non-blocking checkpoints, browser recovery, retry, and field-level
  progress updates.
- `src/*.test.js` and `progress-server.test.js`: Node tests for grading, deck
  behavior, and progress storage.
- `public/courses/index.json`: course registry. Each course has `course.json`,
  `questions.json`, and `resources/index.json` with raw and refined material.
  Courses with flashcards also have `flashcards.json` (authored set, optional cloze).
- `public/courses/demo/`: a small original sample course with questions, one
  note, and flashcards. It keeps the public app and tests non-empty; replace or
  remove it when you add real courses.

Markdown and math are rendered locally and sanitized with DOMPurify; preserve
the MathML needed for accessible equations. See the README for authoring syntax,
JSON escaping, and plain-text dropdown limitations. Files under `public/` are
served as static assets; do not put secrets or private student data in them.

## Behavior to preserve

- Question grading is all-or-nothing. Item-level feedback explains individual
  responses when individual explanations exist; the shared question explanation
  appears once in the main feedback.
- The overview supports search, clear-filters, course-defined question groups,
  multi-select group/topic/result filters, collapsible group/result sections,
  and visible status legends with type icons. Preserve unfinished answer drafts
  when filters rebuild or navigation changes the deck; restore checked answers
  and feedback when revisiting.
- The overview groups by course-defined question group, then
  incomplete/incorrect/correct, sorting by topic or shuffling within each
  subgroup. Legacy style metadata still maps to groups for existing banks.
  Checking an answer records its latest
  result; Try again clears checked answers without changing that status. Mark
  incomplete overrides the status for review, clears checked answers, and
  preserves unfinished drafts and attempt history. The next check replaces the
  override. Older entries without
  a latest result are incomplete, not inferred from totals. Previous/Next follows
  the displayed deck; regrouping waits until returning to the overview.
- Flashcard ratings are stored in the same per-course progress entry under
  the reserved `cards` key, beside question IDs. Keep card IDs stable so saved
  ratings stay connected. Card status is `new`, `learning`, or `known` by box.
- Progress changes are immediate and checkpoint to Git-ignored
  `data/progress.json` in the background, per course. A browser-local journal
  recovers unacknowledged changes when available; it is not a substitute for
  the file because browser storage can be ephemeral. Preserve unsaved changes
  across course switches and show errors without blocking practice. Older
  browser-local progress is imported only if the file has no entry for that
  course. Do not clear existing browser storage or modify real progress during
  testing; use an isolated progress file and browser context. Changing question
  or course IDs can disconnect saved progress. See the README for migration,
  backup, server requirements, and recovery.

Run `npm test` and `npm run build` for app changes. For course-bank changes,
also validate the bank and check the affected questions in the app as appropriate.
