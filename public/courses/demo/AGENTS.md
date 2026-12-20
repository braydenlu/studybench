# Demo course agent guide

This is the sample course for Studybench. It is not a real course. Its purpose
is to show the authoring workflow: one short refined note, a small question
bank, and flashcards that link back to the note and to matching questions.

## Scope

- Subject: practical study skills (retrieval practice, spaced practice,
  feedback, and mixing topics).
- Audience: anyone opening the app for the first time, and the public tests.
- Size: keep it small. One note, six questions, and three flashcards are enough
  to show several question types and every tab.

## Sources

- Refined note: `resources/refined/study-notes.md`, registered as `demo-notes`
  in `resources/index.json`.
- Raw sources: none. The note is original sample writing, not material from a
  real course. Do not add copyrighted slides, readings, or exam questions.
- Every question and flashcard cites `demo-notes`. Keep that true if you add
  entries.

## Authoring rules

- Draft changes from `study-notes.md` first. If a fact is not in the note, add
  it to the note before you write a question about it.
- Keep the question types varied. Single choice, multi-select, true/false, fill
  blank, ordering, and matching are all covered.
- Each flashcard cites the note and, where one fits, links to a matching
  question with `questionId`.
- Keep IDs stable: `demo-*` question IDs, `demo-card-*` card IDs, and
  `demo-notes`. Saved progress and tests refer to them.
- Do not copy material from another course into the demo.

## Checks

- Run `npm run validate` to check every course listed in
  `public/courses/index.json`, including this one.
- Run `npm test`. `src/demo.test.js` checks the bank, note, and cards, and
  `src/demo-app.test.js` loads the app with the demo course.
- Run `npm run build` after changes to check the site still builds.
- Known gaps: the demo has no raw sources and no
  `resources/refined/learning-objectives.json`, so it does not show the
  objectives overview.
