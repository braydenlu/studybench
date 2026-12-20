import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { validateCourses } from "../scripts/validate-courses.js";

const publicCoursesDir = fileURLToPath(new URL("../public/courses/", import.meta.url));

function writeJson(file, value) {
  writeFileSync(file, JSON.stringify(value, null, 2));
}

function validQuestion(overrides = {}) {
  return {
    id: "q1",
    group: "Basics",
    type: "true_false",
    topic: "Terms",
    prompt: "Is this a test question?",
    answer: true,
    explanation: "Yes, it is.",
    sources: ["note"],
    ...overrides,
  };
}

function makeCourse(root, id, overrides = {}) {
  const dir = path.join(root, id);
  mkdirSync(path.join(dir, "resources", "refined"), { recursive: true });
  writeJson(path.join(root, "index.json"), {
    courses: [{ id, title: "Test Course", code: "TEST 101" }],
  });
  writeJson(path.join(dir, "course.json"), overrides.course ?? {
    id, code: "TEST 101", title: "Test Course", description: "A test course.",
  });
  writeFileSync(path.join(dir, "resources", "refined", "note.md"), "# Note\n\nUseful content for the test note.\n");
  writeJson(path.join(dir, "resources", "index.json"), {
    resources: overrides.resources ?? [{
      id: "note", title: "Note", category: "refined",
      path: "resources/refined/note.md", summary: "A note.",
    }],
  });
  writeJson(path.join(dir, "questions.json"), {
    schemaVersion: 1,
    courseId: overrides.bankCourseId ?? id,
    questions: overrides.questions ?? [validQuestion()],
  });
  if (overrides.cards) {
    writeJson(path.join(dir, "flashcards.json"), {
      schemaVersion: 1,
      courseId: id,
      cards: overrides.cards,
    });
  }
  return dir;
}

function withFixture(t, setup) {
  const root = mkdtempSync(path.join(tmpdir(), "studybench-validate-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  setup(root);
  return validateCourses(root);
}

test("the public courses pass validation", () => {
  const result = validateCourses(publicCoursesDir);
  assert.deepEqual(result.errors, []);
  assert.equal(result.ok, true);
  const demo = result.courses.find((course) => course.id === "demo");
  assert.ok(demo, "demo course should be listed in the public index");
  assert.equal(demo.questionCount, 6);
  assert.equal(demo.cardCount, 3);
});

test("a complete course fixture passes validation", (t) => {
  const result = withFixture(t, (root) => {
    makeCourse(root, "sample", {
      cards: [{
        id: "card-1", front: "What is a test?", back: "A check.", topic: "Terms",
        sources: ["note"], questionId: "q1",
      }],
    });
  });
  assert.deepEqual(result.errors, []);
  assert.equal(result.ok, true);
  assert.equal(result.courses[0].questionCount, 1);
  assert.equal(result.courses[0].cardCount, 1);
});

test("validation reports schema errors, duplicate prompts, and missing sources", (t) => {
  const result = withFixture(t, (root) => {
    makeCourse(root, "broken", {
      resources: [
        {
          id: "note", title: "Note", category: "refined",
          path: "resources/refined/note.md", summary: "A note.",
        },
        {
          id: "missing-file", title: "Missing", category: "raw",
          path: "resources/raw/missing.md", summary: "Points nowhere.",
        },
      ],
      questions: [
        validQuestion(),
        validQuestion({ id: "q2", prompt: "A second prompt for another question.", sources: ["ghost"] }),
        validQuestion({ id: "q3", prompt: "A different prompt.", type: "essay", sources: [] }),
        validQuestion({ id: "q4", prompt: "  is THIS a   test question? " }),
      ],
    });
  });
  assert.equal(result.ok, false);
  const errors = result.courses[0].errors.join("\n");
  assert.match(errors, /Duplicate prompt: q1 and q4/);
  assert.match(errors, /Question q2 cites unknown source ghost/);
  assert.match(errors, /Question q3 needs at least one source/);
  assert.match(errors, /Question 3 has an unsupported type/);
  assert.match(errors, /Resource missing-file file is missing/);
});

test("validation reports course id mismatches and broken card links", (t) => {
  const result = withFixture(t, (root) => {
    makeCourse(root, "cards", {
      bankCourseId: "other",
      cards: [
        {
          id: "card-1", front: "What is a test?", back: "A check.", topic: "Terms",
          sources: ["note"], questionId: "ghost-question",
        },
        {
          id: "card-2", front: "what is a test?", back: "A second check.", topic: "Terms",
          sources: ["ghost-source"],
        },
      ],
    });
  });
  assert.equal(result.ok, false);
  const errors = result.courses[0].errors.join("\n");
  assert.match(errors, /questions\.json courseId "other" does not match folder name "cards"/);
  assert.match(errors, /Card card-1 links to unknown question ghost-question/);
  assert.match(errors, /Card card-2 cites unknown source ghost-source/);
  assert.match(errors, /Duplicate card front: card-1 and card-2/);
});
