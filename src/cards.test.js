import assert from "node:assert/strict";
import { test } from "node:test";

import { NO_MODULE_FILTER, cardCounts, cardQueue, cardStatus, filterCards, isCardDue, rateCard } from "./cards.js";
import { progressPatches, validCardPatch } from "./progress-patch.js";
import { createProgressTracker } from "./progress.js";
import { readProgressJournal, writeProgressJournal } from "./progress-journal.js";

const NOW = "2026-12-18T12:00:00.000Z";

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: (key) => { data.delete(key); },
  };
}

test("new cards start new and ratings move them through the boxes", () => {
  assert.equal(cardStatus(undefined), "new");
  const good = rateCard(undefined, "good", NOW);
  assert.deepEqual(good, {
    box: 1,
    reviews: 1,
    lapses: 0,
    lastRating: "good",
    lastReviewedAt: NOW,
    dueAt: "2026-12-19T12:00:00.000Z",
  });
  assert.equal(cardStatus(good), "learning");
  assert.ok(validCardPatch(good));

  const known = rateCard(good, "good", NOW);
  assert.equal(known.box, 2);
  assert.equal(cardStatus(known), "known");
  assert.equal(known.dueAt, "2026-12-21T12:00:00.000Z");

  const lapsed = rateCard(known, "again", NOW);
  assert.equal(lapsed.box, 1);
  assert.equal(lapsed.lapses, 1);
  assert.equal(lapsed.reviews, 3);
  assert.equal(lapsed.dueAt, NOW);

  const easy = rateCard(undefined, "easy", NOW);
  assert.equal(easy.box, 2);
  assert.equal(easy.reviews, 1);

  const hard = rateCard(good, "hard", NOW);
  assert.equal(hard.box, 1);
  assert.equal(cardStatus(hard), "learning");
  assert.throws(() => rateCard(undefined, "perfect", NOW), /Unsupported card rating/);

  assert.ok(!validCardPatch({ box: 3 }));
  assert.ok(!validCardPatch({ lastRating: "perfect" }));
  assert.ok(!validCardPatch({ dueAt: "tomorrow" }));
  assert.ok(!validCardPatch({}));
  assert.deepEqual(cardCounts([{ id: "a" }, { id: "b" }, { id: "c" }], { a: good, b: known }),
    { new: 1, learning: 1, known: 1 });
});

test("filterCards filters cards by module, topic, group, and status", () => {
  const cards = [
    { id: "a", topic: "T1", moduleId: "ch01", group: "Midterm" },
    { id: "b", topic: "T2", moduleId: "ch01", group: "Final" },
    { id: "c", topic: "T1" },
  ];
  const progress = { a: rateCard(undefined, "good", NOW), b: rateCard(undefined, "easy", NOW) };
  const ids = (filters) => filterCards(cards, progress, filters).map((card) => card.id);
  assert.deepEqual(ids({}), ["a", "b", "c"]);
  assert.deepEqual(ids({ moduleId: "ch01" }), ["a", "b"]);
  assert.deepEqual(ids({ moduleId: NO_MODULE_FILTER }), ["c"]);
  assert.deepEqual(ids({ topic: "T1" }), ["a", "c"]);
  assert.deepEqual(ids({ group: "Ungrouped" }), ["c"]);
  assert.deepEqual(ids({ status: "learning" }), ["a"]);
  assert.deepEqual(ids({ status: "known" }), ["b"]);
  assert.deepEqual(ids({ status: "new" }), ["c"]);
  assert.deepEqual(ids({ moduleId: "ch01", topic: "T2", group: "Final", status: "known" }), ["b"]);
});

test("card ratings save through the tracker under the cards key", async () => {
  const saved = [];
  const tracker = createProgressTracker({
    setTimer: () => 1,
    clearTimer() {},
    initialProgress: { q1: { attempts: 1, correct: 1, lastCorrect: true } },
    load: async () => ({}),
    save: async (patch) => { saved.push(patch); },
    onChange() {},
  });
  const entry = rateCard(undefined, "easy", NOW);
  tracker.recordCard("card-1", entry);
  assert.deepEqual(tracker.state.progress.cards["card-1"], entry);
  await tracker.checkpoint();
  assert.deepEqual(saved[0].cards["card-1"], entry);
  assert.equal(saved[0].q1, undefined);
  assert.deepEqual({ ...progressPatches(tracker.state.progress, [
    { type: "cardSnapshot", cardId: "card-1", entry },
  ]).cards }["card-1"], { ...entry });
});

test("pending card ratings survive in the recovery journal", async () => {
  const storage = memoryStorage();
  const tracker = createProgressTracker({
    setTimer: () => 1,
    clearTimer() {},
    load: async () => ({}),
    save: async () => {},
    onChange: (state) => writeProgressJournal(storage, "course", state),
  });
  const entry = rateCard(undefined, "good", NOW);
  tracker.recordCard("card-1", entry);
  const pending = readProgressJournal(storage, "course");
  assert.deepEqual(pending, [{ type: "cardSnapshot", cardId: "card-1", entry }]);

  const restored = createProgressTracker({
    setTimer: () => 1,
    clearTimer() {},
    initialProgress: { q1: { attempts: 1, correct: 0 } },
    initialUpdates: pending,
    load: async () => ({}),
    save: async () => {},
    onChange() {},
  });
  assert.deepEqual(restored.state.progress.cards["card-1"], entry);
      assert.equal(restored.state.progress.q1.attempts, 1);
});

test("due-now filter keeps cards whose dueAt is at or before now", () => {
  const cards = [
    { id: "again", topic: "T" },
    { id: "learning", topic: "T" },
    { id: "known", topic: "T" },
    { id: "new", topic: "T" },
    { id: "bad", topic: "T" },
  ];
  const progress = {
    again: rateCard(undefined, "again", NOW),
    learning: rateCard(undefined, "good", NOW),
    known: rateCard(undefined, "easy", NOW),
    bad: { box: 1, dueAt: "not-a-date" },
  };
  const dueIds = (now) => filterCards(cards, progress, { due: "due" }, now).map((card) => card.id);
  assert.deepEqual(dueIds(NOW), ["again"]);
  assert.deepEqual(dueIds("2026-12-19T11:59:59.999Z"), ["again"]);
  assert.deepEqual(dueIds("2026-12-19T12:00:00.000Z"), ["again", "learning"]);
  assert.deepEqual(dueIds("2026-12-21T12:00:00.000Z"), ["again", "learning", "known"]);
  assert.equal(isCardDue(undefined, NOW), false);
  assert.equal(isCardDue({ dueAt: NOW }, NOW), true);
  assert.equal(isCardDue({}, NOW), false);
  assert.deepEqual(filterCards(cards, progress, { due: "" }, NOW).map((card) => card.id),
    ["again", "learning", "known", "new", "bad"]);
});

test("cardQueue shuffles cards and can pin the chosen card first", () => {
  const cards = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];
  const random = () => 0;
  assert.deepEqual(cardQueue(cards).map((card) => card.id), ["a", "b", "c", "d"]);
  assert.deepEqual(cardQueue(cards, { pinIndex: 2 }).map((card) => card.id), ["a", "b", "c", "d"]);
  const shuffled = cardQueue(cards, { shuffled: true, random }).map((card) => card.id);
  assert.deepEqual([...shuffled].sort(), ["a", "b", "c", "d"]);
  assert.notDeepEqual(shuffled, ["a", "b", "c", "d"]);
  const pinned = cardQueue(cards, { pinIndex: 2, shuffled: true, random }).map((card) => card.id);
  assert.equal(pinned[0], "c");
  assert.deepEqual(pinned.slice(1).sort(), ["a", "b", "d"]);
  assert.equal(cardQueue([], { shuffled: true }).length, 0);
});
