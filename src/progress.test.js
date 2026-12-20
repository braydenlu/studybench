import assert from "node:assert/strict";
import { test } from "node:test";
import { createProgressTracker } from "./progress.js";
import { questionStatus } from "./deck.js";

function fakeTimers() {
  const callbacks = new Map();
  let id = 0;
  return {
    setTimer(callback) { callbacks.set(++id, callback); return id; },
    clearTimer(key) { callbacks.delete(key); },
    run() {
      const [key, callback] = callbacks.entries().next().value;
      callbacks.delete(key);
      callback();
    },
    get count() { return callbacks.size; },
  };
}

test("marking incomplete preserves history and the next attempt restores a result", async () => {
  const saved = [];
  const tracker = createProgressTracker({
    ...fakeTimers(),
    initialProgress: { q1: { attempts: 2, correct: 1, lastCorrect: true } },
    load: async () => ({}), save: async (patch) => saved.push(patch), onChange() {},
  });
  tracker.markIncomplete("q1");
  assert.equal(questionStatus(tracker.state.progress.q1), "incomplete");
  assert.deepEqual(tracker.state.progress.q1, { attempts: 2, correct: 1, lastCorrect: true, needsReview: true });
  await tracker.checkpoint();
  assert.deepEqual(saved[0].q1, { needsReview: true });
  tracker.recordAttempt("q1", false);
  assert.equal(questionStatus(tracker.state.progress.q1), "wrong");
  await tracker.checkpoint();
  assert.deepEqual(saved[1].q1, { attempts: 3, correct: 1, lastCorrect: false, needsReview: false });
});

test("schedules a non-blocking checkpoint immediately after a change", () => {
  let delay;
  const tracker = createProgressTracker({
    setTimer: (_callback, milliseconds) => { delay = milliseconds; return 1; },
    clearTimer() {},
    load: async () => ({}), save: async () => {}, onChange() {},
  });
  tracker.setCompleted("q1", true);
  assert.equal(delay, 0);
  assert.equal(tracker.state.progress.q1.completed, true);
});

test("updates immediately and retains changes made during a checkpoint", async () => {
  const timers = fakeTimers();
  let resolveSave;
  const snapshots = [];
  const tracker = createProgressTracker({
    ...timers,
    load: async () => ({ progress: {} }),
    save: (snapshot) => {
      snapshots.push(snapshot);
      return new Promise((resolve) => { resolveSave = resolve; });
    },
    onChange() {},
  });
  tracker.recordAttempt("q1", true);
  assert.equal(tracker.state.progress.q1.correct, 1);
  assert.equal(snapshots.length, 0);
  const firstSave = tracker.checkpoint();
  tracker.setCompleted("q1", true);
  assert.equal(tracker.state.progress.q1.completed, true);
  resolveSave();
  await firstSave;
  assert.equal(tracker.state.pending.length, 1);
  assert.deepEqual(snapshots[0].q1, { attempts: 1, correct: 1, lastCorrect: true, needsReview: false });
  const secondSave = tracker.checkpoint();
  assert.deepEqual(snapshots[1].q1, { completed: true });
  resolveSave();
  await secondSave;
  assert.equal(tracker.state.pending.length, 0);
});

test("retries a failed checkpoint without losing changes or incrementing attempts twice", async () => {
  const timers = fakeTimers();
  const snapshots = [];
  const tracker = createProgressTracker({
    ...timers,
    load: async () => ({ progress: {} }),
    save: async (snapshot) => {
      snapshots.push(snapshot);
      if (snapshots.length === 1) throw new Error("offline");
    },
    onChange() {},
  });
  tracker.recordAttempt("q1", false);
  await tracker.checkpoint();
  assert.equal(tracker.state.error, "offline");
  assert.equal(tracker.state.pending.length, 1);
  assert.equal(timers.count, 1);
  await tracker.checkpoint();
  assert.deepEqual(snapshots[1], snapshots[0]);
  assert.equal(tracker.state.pending.length, 0);
  assert.equal(tracker.state.error, "");
});

test("rebases offline changes on existing file progress before saving", async () => {
  const timers = fakeTimers();
  let finishLoad;
  let saved;
  const tracker = createProgressTracker({
    ...timers,
    loaded: false,
    initialError: "offline",
    load: () => new Promise((resolve) => { finishLoad = resolve; }),
    save: async (snapshot) => { saved = snapshot; },
    onChange() {},
  });
  tracker.recordAttempt("q1", true);
  const saving = tracker.checkpoint();
  tracker.setCompleted("q1", false);
  finishLoad({ progress: { q1: { attempts: 4, correct: 2, completed: true } } });
  await saving;
  assert.deepEqual(saved.q1, { attempts: 5, correct: 3, lastCorrect: true, needsReview: false, completed: false });
  assert.equal(tracker.state.loaded, true);
  assert.equal(tracker.state.pending.length, 0);
});

test("refreshes other saved fields after a checkpoint while retaining new edits", async () => {
  const timers = fakeTimers();
  let resolveSave;
  const tracker = createProgressTracker({
    ...timers,
    initialProgress: { q1: { attempts: 0, correct: 0, completed: false } },
    load: async () => ({}),
    save: () => new Promise((resolve) => { resolveSave = resolve; }),
    onChange() {},
  });
  tracker.recordAttempt("q1", false);
  const saving = tracker.checkpoint();
  tracker.recordAttempt("q1", true);
  resolveSave({ progress: { q1: { attempts: 1, correct: 0, completed: true } } });
  await saving;
  assert.deepEqual(tracker.state.progress.q1, { attempts: 2, correct: 1, completed: true, lastCorrect: true, needsReview: false });
  assert.equal(tracker.state.pending.length, 1);
});
