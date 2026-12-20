# Studybench

A local-first practice app for multiple courses. Question banks and course resources are plain files so they can be reviewed and edited directly or by an agent. The browser does not call a model provider; use an agent to draft bank entries from the course's refined notes, then review them before adding them to the bank.

For agent handoffs, see the [project guide](AGENTS.md) and each course's
`AGENTS.md`. Keep these concise guides up to date as the project or course
context changes.

## Run locally

Use Node.js 20 or newer.

```
npm install
npm run dev
```

Open the local URL printed by Vite. The public copy includes a small original demo course (`public/courses/demo/`) with sample questions, one note, and flashcards, so the app works on the first run. Delete it or replace it when you add your own course. Run `npm run validate` to check every course in `public/courses/index.json` for schema errors, missing source files, duplicate prompts, and broken card or question links. Run `npm test` for tests and `npm run build` to create the site in `dist/`. Automatic progress saving requires the local Vite server (`npm run dev` or `npx vite preview`); serving `dist/` with a generic static server does not provide the progress service.

## Add a course

1. Copy `public/courses/_template/` to `public/courses/<course-id>/`.
2. Set matching IDs in `course.json` and `questions.json`, and replace the template `AGENTS.md` with the course's context and known gaps.
3. Add source material under `resources/raw/` and concise, organized notes under `resources/refined/`.
4. Register Markdown resources in `resources/index.json`.
5. Add the course to `public/courses/index.json`, and remove the demo course from that list if you do not need it.

### Objectives overview

To show a learning-objectives dashboard instead of the question list, set
`"overview": "objectives"` in `course.json` and add
`resources/refined/learning-objectives.json`. The file lists modules, each with
an `id`, a `title`, and `objectives` with `id` and `text`. Every question
needs a `moduleId` that matches a module `id`, and `objectiveIds` that match
objective `id` values. For example:

```json
{
  "modules": [
    {
      "id": "unit-1",
      "title": "Unit 1",
      "objectives": [
        { "id": "u1-main-idea", "text": "Explain the main idea in your own words." }
      ]
    }
  ]
}
```

Markdown resources are rendered in the browser. The app sanitizes rendered HTML; keep secrets and private student data out of course files.
The IBM Plex Sans interface font is bundled locally; using the app does not
require an external font service.

## Agent-assisted authoring

Studybench keeps all course material as plain JSON and Markdown files. You can
use an AI agent (for example Claude Code, Codex, or Cursor) to gather and
organize material and to draft questions and flashcards for you to review. The
app does not call a model provider and needs no API key. The agent works on the
files in your repo, so the app itself stays local.

A typical loop:

1. **Gather sources.** Put slides, readings, and notes under
   `resources/raw/`, and register each file in `resources/index.json`.
2. **Refine notes.** Ask the agent to turn the raw sources into short,
   organized notes under `resources/refined/`. Record gaps and uncertainties
   in the course `AGENTS.md`.
3. **Draft practice material.** Ask the agent to draft questions and flashcards
   from the refined notes. Require an explanation, topic, difficulty, and
   source IDs for every question, and follow the field rules in this README.
4. **Validate and review.** Run `npm run validate` and `npm test`, then open the
   app to check the bank. The app validates the bank on load and reports errors
   instead of skipping entries. Read each generated question and explanation for correctness
   before you rely on it.
5. **Practice.** Use the Practice, Flashcards, and Notes & resources tabs.

Start each agent session with the [project guide](AGENTS.md) and the course's
own `AGENTS.md`. The demo course has one:
[`public/courses/demo/AGENTS.md`](public/courses/demo/AGENTS.md). Keep the
course guide current when sources, scope, or gaps change.

For a ready-to-use prompt, see
[`prompts/draft-from-notes.md`](prompts/draft-from-notes.md).

The demo course follows this pattern: one short note is the source for all six
questions and three flashcards.

## Formatting content

Question prompts, explanations, and Markdown resources support inline math
(`$T_P$`), display math (`$$ ... $$`, including multiline), inline code, and
fenced code blocks. Name a language after the opening fence for syntax
highlighting, for example ` ```erlang `; unrecognized languages stay plain text.
Choice text, part prompts, matching prompts, and ordering items support inline
Markdown and math. Native matching dropdown options and overview previews show
a plain-text representation instead of typeset math.

Escape literal dollar signs as `\$` in Markdown when they could be mistaken for
math delimiters. In JSON, escape backslashes again: for example,
`"prompt": "Compute $\\frac{N}{P}$"` or
`"prompt": "The cost is \\$5."`. Math and code are rendered locally, without
calling an external service. Malformed math is shown as an error rather than
silently omitted.

## Question-bank workflow

Ask an agent to draft questions using the course's `resources/refined/` notes first, consulting raw resources only to resolve gaps. Require a learning objective, plausible distractors, explanation, topic, difficulty, and source resource IDs for every question. Review correctness and add approved questions to `questions.json`. The app validates the bank shape on load and reports errors rather than silently skipping entries.

Supported statically graded types:

- `single_choice`: `options` with IDs and one `answer` ID.
- `multi_select`: `options` and an `answer` array of IDs; the selected set must match exactly.
- `true_false`: boolean `answer`.
- `fill_blank`: `blanks` with IDs and accepted `answers`; matching trims and collapses whitespace and is case-insensitive by default. Set `caseSensitive: true` per blank when needed.
- `numeric`: numeric `answer`, optional non-negative `tolerance`, and optional `unit`.
- `numeric_group`: `parts` with unique IDs, prompts, numeric answers, and optional per-part `tolerance`, `unit`, and `explanation`. All parts must be correct.
- `matching`: `pairs` with IDs and left labels, `matchOptions`, and an `answer` map from pair IDs to option IDs.
- `ordering`: `items` with IDs and an `answer` array in the required order.
- `block_order`: `blocks` with unique IDs and text, `blockMode` (`code` or
  `proof`), and `solutions` containing one or more valid sequences of block
  IDs. Sequences can omit distractors. Code blocks may specify `language`.
- `trace_table`: labeled `columns` and `rows`; each row has a cell for every
  column. Cells have unique IDs, a `columnId`, and either a numeric `answer`
  with optional `tolerance`, or an array of accepted text `answers`.

Every question needs a unique `id`, `topic`, `prompt`, `explanation`, and optional `sources` array containing resource IDs. An optional short `title` improves overview scanning. Set a non-empty `group` per question or a `defaultQuestionGroup` for the bank; a question's group overrides the default. Group names are course-defined. Older `style` and `defaultQuestionStyle` values remain supported as legacy groups. See the demo course for examples.

After checking, answers show item-level feedback where applicable. A matching pair, fill-in blank, numeric-group part, or choice option may also have an `explanation` field. The question's shared explanation appears once in the main feedback, rather than beneath each item.

## Flashcards

Courses can add a `flashcards.json` next to `questions.json` with `schemaVersion: 1`, a matching `courseId`, and a `cards` array. Each card needs a unique `id`, `front`, `back`, `topic`, and one or more registered `sources`. Optional fields: `moduleId`, `group`, `difficulty`, `objectiveIds`, `questionId`, and `cloze`. Set `cloze: true` when the front hides answers in `{{...}}` blanks; the back shows the complete text. Cards use the same Markdown and math rendering as questions. The validator is in `src/flashcards.js`.

The Flashcards tab opens with a card overview. Filter cards by module, topic, group, status (new, learning, known), and due now. Each filter option shows its card count, and each overview group shows its status counts. Pick a card to start there, or choose Start studying to review all matching cards. The study view shows one card at a time. Use Show answer (Space) to reveal the back, then rate recall with Again, Hard, Good, or Easy (keys 1–4). Again repeats the card later in the same session. Ratings save to the course's entry in `data/progress.json` under `cards`, next to question progress. Cards have due dates: new cards are not due, a card rated Again is due now, and the other ratings set a due date one or more days ahead. Use the due filter to study only cards due now.

## Progress and privacy

The overview separates questions by their course-defined groups and offers
multi-select group, topic, and result filters. Topics are limited to the
selected groups; topic selections outside those groups are retained when the
groups change. Use the topic search to find options, and Select all or Clear
to change a whole filter. No selections means no matches. Within each group,
incomplete questions
appear first, then incorrect and correct; each group is ordered by topic or
shuffled. Previous and Next follow the overview order, and status changes are
regrouped only when you return to the overview.

The overview also provides title/topic/prompt/type search, a clear-filters
action, and collapsible group and result sections. A visible status legend
identifies incomplete, incorrect, and correct questions. Unfinished answers are kept
while switching filters or moving away and back in the current course; returning
to a submitted question restores its answer and feedback.
On narrow screens, group, topic, result, and shuffle controls start collapsed
under **More filters**. Its active count includes those controls; search and
**Clear filters** remain visible.

The latest checked answer determines the correct or incorrect indicator. After
checking, use **Try again** to clear the answer and try another attempt without
changing that indicator. Use **Mark incomplete** to put a question back in the
incomplete group for review; a checked answer is cleared so it can be retried
immediately, while an unfinished draft is preserved. Both preserve attempt
history, and the next checked answer replaces the previous status. Older progress without a recorded latest
result appears incomplete rather than guessing from historical totals.
Changes take effect immediately and start a background checkpoint to
`data/progress.json` without waiting. **Save now** retries pending checkpoints.

Flashcard ratings use the same checkpoint, retry, recovery journal, and **Save now** controls as question progress, stored under a `cards` key in each course's progress entry. Older progress files without `cards` continue to load.

The status shows whether changes are saved. The local file survives app rebuilds,
code edits, and server restarts; preserve and back up `data/progress.json`
separately because it is outside public assets and ignored by Git. Keep course
and question IDs stable so saved progress remains connected.

If the service is unavailable, saving retries automatically. Pending changes
also have a browser-local recovery journal, reapplied after a reload at the
same browser origin, without counting attempts twice. Browser storage may be
unavailable, cleared, or ephemeral (including in some VS Code browsers), so it
is a fallback rather than a replacement for the file: keep the page open until
the status confirms saving. Storage and save errors are displayed. Changes made
before the file could be loaded are rebased on it when the service returns.
Closing the browser while both saving and recovery storage are unavailable can
lose pending changes; already saved file-backed progress is not affected.
Clearing browser storage does not delete file-backed progress.

To migrate older browser-local progress, open the app in the same browser and origin (including port) that held it **before saving new progress for that course**. If the file has no entry for the course, the app imports the old progress automatically and leaves the browser copy untouched. If file progress already exists for that course, it takes precedence and the browser copy is not imported or merged.

Save and load errors are shown in the app rather than silently discarded. Restart an older Vite server after updating the app so it loads the progress service. If a save reports a persistent lock after a server crash, stop all Studybench servers and remove only `data/progress.json.lock`, then restart the app. Do not remove the progress file. The file is intended for local use, not concurrent editing or synchronization across machines.
