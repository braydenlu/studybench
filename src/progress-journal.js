import { progressPatches, validCardPatch, validProgressPatch } from "./progress-patch.js";

function validUpdate(update) {
  if (!update || typeof update !== "object") return false;
  if (update.type === "cardSnapshot") {
    return typeof update.cardId === "string" && update.cardId.trim().length > 0
      && validCardPatch(update.entry);
  }
  if (typeof update.questionId !== "string" || !update.questionId.trim()) return false;
  if (update.type === "attempt") return typeof update.correct === "boolean";
  if (update.type === "completion") return typeof update.completed === "boolean";
  if (update.type === "incomplete") return true;
  if (update.type === "snapshot") return validProgressPatch(update.entry);
  return false;
}

export function readProgressJournal(storage, courseId) {
  const raw = storage.getItem(`studybench-pending:${courseId}`);
  if (raw === null) return [];
  const journal = JSON.parse(raw);
  if (!journal || journal.version !== 1 || !Array.isArray(journal.updates)
    || !journal.updates.every(validUpdate)) {
    throw new Error("Invalid recovery journal.");
  }
  return journal.updates;
}

export function writeProgressJournal(storage, courseId, state) {
  const key = `studybench-pending:${courseId}`;
  if (state.pending.length === 0) {
    storage.removeItem(key);
    return;
  }
  const updates = state.loaded
    ? Object.entries(progressPatches(state.progress, state.pending)).flatMap(([id, entry]) => {
      if (id === "cards") {
        return Object.entries(entry).map(([cardId, patch]) => ({
          type: "cardSnapshot", cardId, entry: patch,
        }));
      }
      return [{ type: "snapshot", questionId: id, entry }];
    })
    : state.pending;
  storage.setItem(key, JSON.stringify({ version: 1, updates }));
}
