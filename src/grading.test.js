import test from "node:test";
import assert from "node:assert/strict";
import { choiceFeedback, gradeQuestion, validateBank } from "./grading.js";

test("multi-select grading ignores order but requires the exact answer set", () => {
  const question = { type: "multi_select", answer: ["a", "b"] };
  assert.equal(gradeQuestion(question, ["b", "a"]).correct, true);
  assert.equal(gradeQuestion(question, ["a"]).correct, false);
  assert.equal(gradeQuestion(question, ["a", "b", "c"]).correct, false);
});

test("fill-blank grading normalizes case and whitespace by default", () => {
  const question = {
    type: "fill_blank",
    blanks: [{ id: "x", answers: ["metadata file"] }],
  };
  assert.equal(gradeQuestion(question, { x: "  METADATA   FILE " }).correct, true);
  assert.equal(gradeQuestion(question, { x: "manifest" }).correct, false);
});

test("numeric grading uses the configured tolerance", () => {
  const question = { type: "numeric", answer: 5, tolerance: 0.1 };
  assert.equal(gradeQuestion(question, "5.09").correct, true);
  assert.equal(gradeQuestion(question, "5.2").correct, false);
  assert.equal(gradeQuestion({ type: "numeric", answer: 0 }, "").correct, false);
});

test("multi-part numeric grading uses each tolerance and rejects missing values", () => {
  const question = {
    type: "numeric_group",
    parts: [{ id: "a", answer: 2, tolerance: 0.1 }, { id: "b", answer: 0 }],
  };
  assert.deepEqual(gradeQuestion(question, { a: "2.05", b: "" }), {
    correct: false, parts: { a: true, b: false },
  });
  assert.equal(gradeQuestion(question, { a: "2.05", b: "0" }).correct, true);
  const bank = { questions: [{
    id: "group", type: "numeric_group", topic: "T", prompt: "Calculate.",
    explanation: "Working.", parts: [{ id: "a", prompt: "A", answer: 2 }, { id: "b", prompt: "B", answer: 0, tolerance: -1 }],
  }] };
  assert.ok(validateBank(bank).some((error) => error.includes("numeric parts")));
});

test("matching and ordering require every match and the exact sequence", () => {
  const matching = {
    type: "matching",
    pairs: [{ id: "a" }, { id: "b" }],
    answer: { a: "x", b: "y" },
  };
  assert.equal(gradeQuestion(matching, { a: "x", b: "y" }).correct, true);
  assert.equal(gradeQuestion(matching, { a: "x", b: "x" }).correct, false);

  const ordering = { type: "ordering", answer: ["first", "second"] };
  assert.equal(gradeQuestion(ordering, ["first", "second"]).correct, true);
  assert.equal(gradeQuestion(ordering, ["second", "first"]).correct, false);
});

test("block ordering accepts alternatives and rejects distractors or duplicated blocks", () => {
  const question = { type: "block_order", solutions: [["a", "b", "end"], ["b", "a", "end"]] };
  assert.equal(gradeQuestion(question, ["b", "a", "end"]).correct, true);
  assert.equal(gradeQuestion(question, ["a", "b", "end", "wrong"]).correct, false);
  assert.equal(gradeQuestion(question, ["a", "a", "end"]).correct, false);
  assert.equal(gradeQuestion(question, ["a", "end"]).correct, false);
});

test("trace table grades numeric and text cells independently", () => {
  const question = { type: "trace_table", rows: [{ cells: [
    { id: "n", answer: 4, tolerance: 0.1 },
    { id: "s", answers: ["Hello World"] },
  ] }] };
  assert.deepEqual(gradeQuestion(question, { n: "4.05", s: "hello   world" }), { correct: true, parts: { n: true, s: true } });
  assert.deepEqual(gradeQuestion(question, { n: "", s: "wrong" }), { correct: false, parts: { n: false, s: false } });
});

test("new question formats reject broken solutions and malformed tables", () => {
  const common = { topic: "T", prompt: "P", explanation: "E" };
  const errors = validateBank({ questions: [
    { ...common, id: "b", type: "block_order", blockMode: "code",
      blocks: [{ id: "a", text: "A" }, { id: "b", text: "B" }], solutions: [["a", "a"], ["missing"]] },
    { ...common, id: "t", type: "trace_table",
      columns: [{ id: "x", label: "X" }], rows: [{ id: "r", label: "R", cells: [{ id: "c", columnId: "missing", answer: 2 }] }] },
  ] });
  assert.ok(errors.some((error) => error.includes("solution sequences")));
  assert.ok(errors.some((error) => error.includes("labeled rows")));
});

test("item feedback distinguishes selected, missed, and excluded choices", () => {
  assert.equal(choiceFeedback(true, true), "Correct choice · selected");
  assert.equal(choiceFeedback(false, true), "Correct choice · missed");
  assert.equal(choiceFeedback(true, false), "Incorrect choice · selected");
  assert.equal(choiceFeedback(false, false), "Incorrect choice · not selected");
});

test("matching and fill-in grades report correctness for each part", () => {
  const matching = {
    type: "matching",
    pairs: [{ id: "a" }, { id: "b" }],
    answer: { a: "x", b: "y" },
  };
  assert.deepEqual(gradeQuestion(matching, { a: "x", b: "x" }), {
    correct: false, parts: { a: true, b: false },
  });
  const blanks = {
    type: "fill_blank",
    blanks: [{ id: "a", answers: ["New York"] }, { id: "b", answers: ["SQL"], caseSensitive: true }],
  };
  assert.deepEqual(gradeQuestion(blanks, { a: "new  york", b: "sql" }), {
    correct: false, parts: { a: true, b: false },
  });
});

test("bank validation rejects duplicate IDs and invalid type-specific answers", () => {
  const errors = validateBank({
    questions: [
      { id: "same", type: "single_choice", prompt: "Pick.", topic: "Basics", options: [{ id: "a" }, { id: "b" }], answer: "missing", explanation: "Because." },
      { id: "same", type: "true_false", prompt: "True?", topic: "Basics", answer: "true", explanation: "Because." },
    ],
  });
  assert.equal(errors.some((error) => error.includes("unique")), true);
  assert.equal(errors.some((error) => error.includes("answer must match an option")), true);
  assert.equal(errors.some((error) => error.includes("true or false")), true);
});

test("bank validation rejects invalid question group metadata", () => {
  const question = { id: "q", type: "true_false", prompt: "True?", topic: "Basics", answer: true, explanation: "Because." };
  for (const group of ["", "  ", null, 3]) {
    assert.ok(validateBank({ questions: [{ ...question, group }] }).some((error) => error.includes("non-empty group")));
    assert.ok(validateBank({ defaultQuestionGroup: group, questions: [question] })
      .some((error) => error.includes("Default question group")));
  }
  assert.deepEqual(validateBank({ questions: [{ ...question, group: "Project" }] }), []);
});
