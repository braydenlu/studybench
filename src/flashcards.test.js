import assert from "node:assert/strict";
import { test } from "node:test";

import { clozeParts, validClozeFront, validateCards } from "./flashcards.js";

function minimalCard(overrides = {}) {
  return {
    id: "card-1",
    front: "What is a term?",
    back: "A definition.",
    topic: "Terms",
    sources: ["exam-terms"],
    ...overrides,
  };
}

test("flashcard validator accepts a complete card set", () => {
  assert.deepEqual(validateCards({
    schemaVersion: 1,
    courseId: "course-a",
    cards: [minimalCard(), minimalCard({
      id: "card-2",
      front: "A {{term}} appears in a cloze card.",
      back: "A term appears in a cloze card.",
      cloze: true,
      objectiveIds: ["obj-1"],
      moduleId: "m01",
      group: "Unit 1",
    })],
  }), []);
});

test("flashcard validator rejects malformed card sets", () => {
  assert.deepEqual(validateCards(null), ["Flashcard file must contain a cards array."]);
  assert.ok(validateCards({ schemaVersion: 2, courseId: "x", cards: [] })
    .includes("Unsupported flashcard schema version."));
  assert.ok(validateCards({ cards: [] }).includes("Flashcard file needs a courseId."));

  const errors = validateCards({
    courseId: "x",
    cards: [
      minimalCard({ sources: [] }),
      minimalCard({ id: "card-1", topic: "", back: " " }),
      minimalCard({
        id: "card-3",
        front: "A {{term}} card.",
        cloze: true,
        sources: ["a", "a"],
        objectiveIds: [],
        moduleId: "",
        group: 4,
        cloze2: false,
      }),
    ],
  });
  assert.ok(errors.some((error) => error.includes("unique, non-empty id")));
  assert.ok(errors.some((error) => error.includes("needs a back")));
  assert.ok(errors.some((error) => error.includes("needs a topic")));
  assert.ok(errors.some((error) => error.includes("one or more unique, non-empty sources")));
  assert.ok(errors.some((error) => error.includes("objectiveIds")));
  assert.ok(errors.some((error) => error.includes("moduleId")));
  assert.ok(errors.some((error) => error.includes("group")));
});

test("cloze cards require well-formed hidden answers", () => {
  assert.equal(validClozeFront("Erikson's first stage is {{trust vs mistrust}}."), true);
  assert.equal(validClozeFront("{{A}} and {{B}} are terms."), true);
  assert.equal(validClozeFront("No blanks here."), false);
  assert.equal(validClozeFront("An empty {{ }} blank."), false);
  assert.equal(validClozeFront("Unclosed {{term."), false);
  assert.equal(validClozeFront("Stray close term}}."), false);

  assert.ok(validateCards({
    courseId: "x",
    cards: [minimalCard({ cloze: true })],
  }).some((error) => error.includes("{{blank}}")));

  assert.deepEqual(clozeParts("Uses {{one}} and {{two}} schemes."), [
    { type: "text", text: "Uses " },
    { type: "blank", answer: "one" },
    { type: "text", text: " and " },
    { type: "blank", answer: "two" },
    { type: "text", text: " schemes." },
  ]);
});
