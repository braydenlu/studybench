import test from "node:test";
import assert from "node:assert/strict";
import { availableTopics, availableObjectives, availableSkills, availableProvenance, availableDifficulties, availableExamFits, buildQuestionDeck, questionGroup, questionGroups, questionStatus } from "./deck.js";

const bank = {
  defaultQuestionGroup: "Exam-style",
  questions: [
    { id: "z1", topic: "Z" },
    { id: "a1", topic: "A" },
    { id: "z2", topic: "Z", group: "Concept practice" },
    { id: "a2", topic: "A", group: "Concept practice" },
    { id: "p1", topic: "Project A", group: "Project" },
    { id: "p2", topic: "Project B", group: "Project" },
  ],
};
const progress = { a1: { lastCorrect: true }, z2: { lastCorrect: false } };
const filters = { groups: null, topics: null, statuses: null, randomize: false };
const ids = (options = filters) => buildQuestionDeck(bank, progress, options, () => 0).map((question) => question.id);

test("deck groups by course-defined group and result without mutating questions", () => {
  assert.deepEqual(ids(), ["a2", "z2", "z1", "a1", "p1", "p2"]);
  assert.deepEqual(bank.questions.map((question) => question.id), ["z1", "a1", "z2", "a2", "p1", "p2"]);
  assert.deepEqual(questionGroups(bank), ["Concept practice", "Exam-style", "Project"]);
});

test("multiple groups, topics and results combine, and empty selections match nothing", () => {
  const selected = {
    ...filters,
    groups: new Set(["Concept practice", "Exam-style"]),
    topics: new Set(["A", "Z"]),
    statuses: new Set(["wrong", "right"]),
  };
  assert.deepEqual(ids(selected), ["z2", "a1"]);
  assert.deepEqual(ids({ ...selected, groups: new Set() }), []);
  assert.deepEqual(ids({ ...selected, topics: new Set() }), []);
  assert.deepEqual(ids({ ...selected, statuses: new Set() }), []);
  assert.deepEqual(availableTopics(bank, new Set(["Project"])), ["Project A", "Project B"]);
});

test("search matches title, topic, prompt and question type", () => {
  const searchable = { questions: [
    { id: "s1", title: "Cache latency", topic: "Storage", prompt: "Which cache tier is fastest?", type: "single_choice", group: "Custom" },
    { id: "s2", topic: "Networking", prompt: "Trace a packet", type: "trace_table", group: "Custom" },
  ] };
  assert.deepEqual(buildQuestionDeck(searchable, {}, { ...filters, search: "CACHE" }).map((q) => q.id), ["s1"]);
  assert.deepEqual(buildQuestionDeck(searchable, {}, { ...filters, search: "trace_table" }).map((q) => q.id), ["s2"]);
});

test("old progress is incomplete rather than guessing the latest result", () => {
  assert.equal(questionStatus({ attempts: 4, correct: 2, completed: true }), "incomplete");
  assert.equal(questionStatus({ lastCorrect: false }), "wrong");
  assert.equal(questionStatus({ lastCorrect: true }), "right");
});

test("objective and assessment metadata filters combine independently", () => {
  const tagged = { questions: [
    { id: "one", topic: "A", type: "single_choice", moduleId: "algorithms", objectiveIds: ["pa-3"], skill: "derive", provenance: ["midterm"], difficulty: "intermediate", examFit: "core" },
    { id: "two", topic: "B", type: "numeric", moduleId: "data-parallel", objectiveIds: ["dp-6"], skill: "trace", provenance: ["homework-core"], difficulty: "challenging", examFit: "enrichment" },
  ] };
  assert.deepEqual(availableObjectives(tagged), ["dp-6", "pa-3"]);
  assert.deepEqual(availableSkills(tagged), ["derive", "trace"]);
  assert.deepEqual(availableProvenance(tagged), ["homework-core", "midterm"]);
  assert.deepEqual(availableDifficulties(tagged), ["challenging", "intermediate"]);
  assert.deepEqual(availableExamFits(tagged), ["core", "enrichment"]);
  const filtered = buildQuestionDeck(tagged, {}, {
    ...filters,
    objectives: new Set(["pa-3"]),
    skills: new Set(["derive"]),
    provenance: new Set(["midterm"]),
    difficulties: new Set(["intermediate"]),
    examFits: new Set(["core"]),
  });
  assert.deepEqual(filtered.map((q) => q.id), ["one"]);
});

test("randomization stays within group and result", () => {
  assert.deepEqual(ids({ ...filters, randomize: true }), ["a2", "z2", "z1", "a1", "p2", "p1"]);
});

test("legacy styles remain usable and explicit course groups take precedence", () => {
  const legacy = { defaultQuestionStyle: "exam", questions: [
    { id: "one", topic: "A" },
    { id: "two", topic: "B", style: "practice" },
    { id: "three", topic: "C", style: "exam", group: "Project" },
  ] };
  assert.deepEqual(questionGroups(legacy), ["Concept practice", "Exam-style", "Project"]);
  assert.equal(questionGroup(legacy.questions[2], legacy), "Project");
  assert.equal(questionGroup({ topic: "A" }, { questions: [] }), "Ungrouped");
});
