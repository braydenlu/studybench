# Prompt: draft questions and cards from refined notes

Copy this prompt into your AI agent (Claude Code, Codex, Cursor, and so on) from
the Studybench repo root. Fill in the bracketed parts.

---

You are helping me author practice material for Studybench in this repository.

Read `AGENTS.md` and `public/courses/<course-id>/AGENTS.md` first. Use only
`public/courses/<course-id>/resources/refined/` as the source of truth. Open
files under `resources/raw/` only when the refined notes are unclear.

Task: draft [number] practice questions and [number] flashcards for course
`<course-id>`.

Questions:

- Follow the fields and types in `README.md`.
- Use a mix of question types. Give each question a unique `id`, a short
  `title`, `topic`, `difficulty`, `explanation`, and one or more `sources` that
  match resource ids in `resources/index.json`.
- Set `group` to one of: [group names].
- Do not copy the prompt wording from the notes.
- If a fact is not in the refined notes, do not write a question about it.
  List the gap instead.

Flashcards:

- Each card needs a unique `id`, `front`, `back`, `topic`, and `sources`.
- Link a card to a matching question with `questionId` when one fits.
- Use `cloze: true` with `{{...}}` blanks only on the front, and write the full
  text on the back.

Before you finish:

- Add the entries to `questions.json` and `flashcards.json` without changing
  existing ids.
- Run `npm run validate` and `npm test`, and fix any errors.
- Give me a short list of what you added and any facts you could not support
  from the notes. Do not mark the work as reviewed; I will review it.

---
