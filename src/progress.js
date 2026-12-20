import { progressPatches } from "./progress-patch.js";

function applyUpdate(progress, update) {
  if (update.type === "cardSnapshot") {
    if (!progress.cards || typeof progress.cards !== "object") progress.cards = Object.create(null);
    const previous = Object.hasOwn(progress.cards, update.cardId) ? progress.cards[update.cardId] : {};
    progress.cards[update.cardId] = { ...previous, ...update.entry };
    return;
  }
  if (update.type === "snapshot") {
    const previous = Object.hasOwn(progress, update.questionId)
      ? progress[update.questionId] : { attempts: 0, correct: 0, completed: false };
    progress[update.questionId] = { ...previous, ...update.entry };
    return;
  }
  const entry = Object.hasOwn(progress, update.questionId)
    ? { ...progress[update.questionId] }
    : { attempts: 0, correct: 0, completed: false };
  if (update.type === "attempt") {
    entry.attempts += 1;
    if (update.correct) entry.correct += 1;
    entry.lastCorrect = update.correct;
    entry.needsReview = false;
  } else if (update.type === "incomplete") {
    entry.needsReview = true;
  } else {
    entry.completed = update.completed;
  }
  progress[update.questionId] = entry;
}

export function createProgressTracker({
  initialProgress = {}, initialUpdates = [], loaded = true, initialError = "", load, save, onChange,
  setTimer = setTimeout, clearTimer = clearTimeout,
  checkpointDelay = 0, retryDelay = 10000,
}) {
  const state = {
    progress: Object.assign(Object.create(null), initialProgress),
    loaded,
    pending: [...initialUpdates],
    saving: false,
    error: initialError,
  };
  state.pending.forEach((update) => applyUpdate(state.progress, update));
  let timer = null;

  function schedule(delay) {
    if (timer !== null || state.saving) return;
    timer = setTimer(() => {
      timer = null;
      checkpoint();
    }, delay);
  }

  function record(update) {
    applyUpdate(state.progress, update);
    state.pending.push(update);
    onChange(state);
    schedule(checkpointDelay);
  }

  async function checkpoint() {
    if (state.saving) return;
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
    state.saving = true;
    onChange(state);
    let rebased = false;
    try {
      if (!state.loaded) {
        const result = await load();
        const progress = Object.assign(Object.create(null), result.progress);
        state.pending.forEach((update) => applyUpdate(progress, update));
        state.progress = progress;
        state.loaded = true;
        onChange(state, { rebased: true, message: result.message });
      }

      const count = state.pending.length;
      if (count > 0) {
        const updates = progressPatches(state.progress, state.pending.slice(0, count));
        const result = await save(updates);
        state.pending.splice(0, count);
        if (result?.progress) {
          state.progress = Object.assign(Object.create(null), result.progress);
          state.pending.forEach((update) => applyUpdate(state.progress, update));
          rebased = true;
        }
      }
      state.error = "";
    } catch (error) {
      state.error = error.message;
    } finally {
      state.saving = false;
      onChange(state, { rebased });
      if (!state.loaded || state.pending.length > 0) {
        schedule(state.error ? retryDelay : checkpointDelay);
      }
    }
  }

  if (!loaded) schedule(retryDelay);
  else if (state.pending.length > 0) schedule(checkpointDelay);
  return {
    state,
    recordAttempt: (questionId, correct) => record({ type: "attempt", questionId, correct }),
    markIncomplete: (questionId) => record({ type: "incomplete", questionId }),
    setCompleted: (questionId, completed) => record({ type: "completion", questionId, completed }),
    recordCard: (cardId, entry) => record({ type: "cardSnapshot", cardId, entry }),
    checkpoint,
  };
}
