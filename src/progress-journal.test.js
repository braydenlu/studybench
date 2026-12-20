import assert from "node:assert/strict";
import { test } from "node:test";
import { readProgressJournal, writeProgressJournal } from "./progress-journal.js";
import { createProgressTracker } from "./progress.js";

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

const timers = { setTimer: () => 1, clearTimer() {} };

test("recovery after an unacknowledged save is idempotent and preserves unrelated completion", async () => {
  const storage = memoryStorage();
  const course = "course";
  const initial = { q1: { attempts: 3, correct: 1, completed: false } };
  const tracker = createProgressTracker({
    ...timers, initialProgress: initial, load: async () => ({ progress: initial }),
    save: async () => {}, onChange: (state) => writeProgressJournal(storage, course, state),
  });
  tracker.recordAttempt("q1", true);
  const pending = readProgressJournal(storage, course);
  assert.deepEqual(pending, [{ type: "snapshot", questionId: "q1", entry: { attempts: 4, correct: 2, lastCorrect: true, needsReview: false } }]);

  let saved;
  const restored = createProgressTracker({
    ...timers,
    initialProgress: { q1: { attempts: 4, correct: 2, completed: true } },
    initialUpdates: pending,
    load: async () => ({}), save: async (patch) => { saved = patch; },
    onChange: (state) => writeProgressJournal(storage, course, state),
  });
  assert.deepEqual(restored.state.progress.q1, { attempts: 4, correct: 2, completed: true, lastCorrect: true, needsReview: false });
  await restored.checkpoint();
  assert.deepEqual(saved.q1, { attempts: 4, correct: 2, lastCorrect: true, needsReview: false });
  assert.deepEqual(readProgressJournal(storage, course), []);
});

test("unloaded changes survive reload and rebase before becoming snapshots", async () => {
  const storage = memoryStorage();
  const course = "course";
  const persist = (state) => writeProgressJournal(storage, course, state);
  const offline = createProgressTracker({
    ...timers, loaded: false, load: async () => ({}), save: async () => {}, onChange: persist,
  });
  offline.setCompleted("q1", true);
  offline.recordAttempt("q1", true);
  const pending = readProgressJournal(storage, course);
  let journalAtSave;
  const restored = createProgressTracker({
    ...timers, loaded: false, initialUpdates: pending,
    load: async () => ({ progress: { q1: { attempts: 3, correct: 1, completed: false } } }),
    save: async () => { journalAtSave = readProgressJournal(storage, course); },
    onChange: persist,
  });
  await restored.checkpoint();
  assert.deepEqual(journalAtSave, [{
    type: "snapshot", questionId: "q1", entry: { completed: true, attempts: 4, correct: 2, lastCorrect: true, needsReview: false },
  }]);
  assert.deepEqual(readProgressJournal(storage, course), []);
});

test("invalid recovery data is rejected without being overwritten", () => {
  const storage = memoryStorage();
  const raw = '{"version":1,"updates":[{"type":"snapshot","questionId":"q","entry":{"completed":"yes"}}]}';
  storage.setItem("studybench-pending:course", raw);
  assert.throws(() => readProgressJournal(storage, "course"), /Invalid recovery journal/);
  assert.equal(storage.getItem("studybench-pending:course"), raw);
});

test("manual incomplete survives recovery both before and after the first load", async () => {
  for (const loaded of [false, true]) {
    const storage = memoryStorage();
    const progress = { q1: { attempts: 1, correct: 1, lastCorrect: true } };
    const offline = createProgressTracker({
      ...timers, loaded, initialProgress: loaded ? progress : {},
      load: async () => ({ progress }), save: async () => {},
      onChange: (state) => writeProgressJournal(storage, "course", state),
    });
    offline.markIncomplete("q1");
    const restored = createProgressTracker({
      ...timers, loaded: false, initialUpdates: readProgressJournal(storage, "course"),
      load: async () => ({ progress }), save: async () => {}, onChange() {},
    });
    await restored.checkpoint();
    assert.deepEqual(restored.state.progress.q1, { ...progress.q1, needsReview: true });
  }
});
