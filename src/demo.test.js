import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { gradeQuestion, validateBank } from "./grading.js";
import { validateCards } from "./flashcards.js";

const coursesUrl = new URL("../public/courses/", import.meta.url);
const readJson = (url) => JSON.parse(readFileSync(url, "utf8"));

function expectedAnswer(question) {
  switch (question.type) {
    case "fill_blank":
      return Object.fromEntries(question.blanks.map((blank) => [blank.id, blank.answers[0]]));
    default:
      return question.answer;
  }
}

test("the public course index points to the demo course", () => {
  const index = readJson(new URL("index.json", coursesUrl));
  assert.deepEqual(index.courses.map((course) => course.id), ["demo"]);
  const course = readJson(new URL("demo/course.json", coursesUrl));
  assert.equal(course.id, "demo");
  assert.ok(course.title && course.code && course.description);
});

test("the demo question bank validates and cites the demo note", () => {
  const courseUrl = new URL("demo/", coursesUrl);
  const bank = readJson(new URL("questions.json", courseUrl));
  assert.equal(bank.schemaVersion, 1);
  assert.equal(bank.courseId, "demo");
  assert.deepEqual(validateBank(bank), []);
  assert.ok(bank.questions.length >= 5);

  const resources = readJson(new URL("resources/index.json", courseUrl)).resources;
  const resourceMap = new Map(resources.map((resource) => [resource.id, resource]));
  const note = resourceMap.get("demo-notes");
  assert.ok(note, "The demo note must be registered.");
  assert.equal(note.category, "refined");
  assert.ok(!note.path.startsWith("/") && !note.path.split(/[\\/]/).includes(".."),
    "Resource paths must stay inside the course folder.");
  assert.ok(existsSync(fileURLToPath(new URL(note.path, courseUrl))), "The demo note file is missing.");
  assert.ok(readFileSync(new URL(note.path, courseUrl), "utf8").length > 100);

  const questionIds = new Set();
  const prompts = new Set();
  for (const question of bank.questions) {
    assert.ok(!questionIds.has(question.id), `Duplicate question id ${question.id}`);
    questionIds.add(question.id);
    assert.ok(question.group, `${question.id} needs a group`);
    const normalized = question.prompt.trim().replace(/\s+/g, " ").toLocaleLowerCase();
    assert.ok(!prompts.has(normalized), `Duplicate prompt in ${question.id}`);
    prompts.add(normalized);
    assert.ok(Array.isArray(question.sources) && question.sources.length > 0,
      `${question.id} needs sources`);
    for (const source of question.sources) {
      assert.ok(resourceMap.has(source), `${question.id} cites unknown source ${source}`);
    }
    assert.equal(gradeQuestion(question, expectedAnswer(question)).correct, true,
      `${question.id} does not grade its own answer as correct`);
  }
});

test("the demo flashcards validate and link to demo questions and the note", () => {
  const courseUrl = new URL("demo/", coursesUrl);
  const cards = readJson(new URL("flashcards.json", courseUrl));
  assert.equal(cards.courseId, "demo");
  assert.deepEqual(validateCards(cards), []);
  assert.ok(cards.cards.length >= 2);
  assert.ok(cards.cards.some((card) => card.cloze === true), "Demo set should include a cloze card");

  const resources = new Set(readJson(new URL("resources/index.json", courseUrl)).resources
    .map((resource) => resource.id));
  const questions = new Set(readJson(new URL("questions.json", courseUrl)).questions
    .map((question) => question.id));
  for (const card of cards.cards) {
    for (const source of card.sources) {
      assert.ok(resources.has(source), `${card.id} cites unknown source ${source}`);
    }
    assert.ok(questions.has(card.questionId), `${card.id} links to unknown question ${card.questionId}`);
  }
});
