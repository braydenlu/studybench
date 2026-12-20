export const CARD_RATINGS = ["again", "hard", "good", "easy"];

const CARD_FIELDS = ["box", "reviews", "lapses", "lastRating", "lastReviewedAt", "dueAt"];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

function validDate(value) {
  return typeof value === "string" && ISO_DATE.test(value) && !Number.isNaN(Date.parse(value));
}

export function validCardPatch(entry) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return false;
  const keys = Object.keys(entry);
  if (keys.length === 0) return false;
  return keys.every((key) => CARD_FIELDS.includes(key))
    && (!Object.hasOwn(entry, "box") || (Number.isSafeInteger(entry.box) && entry.box >= 0 && entry.box <= 2))
    && (!Object.hasOwn(entry, "reviews") || (Number.isSafeInteger(entry.reviews) && entry.reviews >= 0))
    && (!Object.hasOwn(entry, "lapses") || (Number.isSafeInteger(entry.lapses) && entry.lapses >= 0))
    && (!Object.hasOwn(entry, "lastRating") || CARD_RATINGS.includes(entry.lastRating))
    && (!Object.hasOwn(entry, "lastReviewedAt") || validDate(entry.lastReviewedAt))
    && (!Object.hasOwn(entry, "dueAt") || validDate(entry.dueAt));
}

export function validProgressPatch(entry) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return false;
  const hasAttempts = Object.hasOwn(entry, "attempts");
  const hasCorrect = Object.hasOwn(entry, "correct");
  const hasCompleted = Object.hasOwn(entry, "completed");
  const hasLastCorrect = Object.hasOwn(entry, "lastCorrect");
  const hasNeedsReview = Object.hasOwn(entry, "needsReview");
  return (hasAttempts || hasCompleted || hasNeedsReview)
    && hasAttempts === hasCorrect
    && (!hasAttempts || (Number.isSafeInteger(entry.attempts) && entry.attempts >= 0
      && Number.isSafeInteger(entry.correct) && entry.correct >= 0 && entry.correct <= entry.attempts))
    && (!hasCompleted || typeof entry.completed === "boolean")
    && (!hasNeedsReview || typeof entry.needsReview === "boolean")
    && (!hasLastCorrect || (hasAttempts && typeof entry.lastCorrect === "boolean"
      && (entry.lastCorrect ? entry.correct > 0 : entry.attempts > entry.correct)))
    && Object.keys(entry).every((key) => ["attempts", "correct", "completed", "lastCorrect", "needsReview"].includes(key));
}

export function progressPatches(progress, updates) {
  const patches = Object.create(null);
  for (const update of updates) {
    if (update.type === "cardSnapshot") {
      const card = progress.cards && Object.hasOwn(progress.cards, update.cardId)
        ? progress.cards[update.cardId] : null;
      if (!card) continue;
      const cards = patches.cards || (patches.cards = Object.create(null));
      cards[update.cardId] = { ...card };
      continue;
    }
    const patch = patches[update.questionId] || (patches[update.questionId] = {});
    const entry = progress[update.questionId];
    if (update.type === "attempt" || (update.type === "snapshot" && Object.hasOwn(update.entry, "attempts"))) {
      patch.attempts = entry.attempts;
      patch.correct = entry.correct;
      if (update.type === "attempt" || Object.hasOwn(update.entry, "lastCorrect")) {
        patch.lastCorrect = entry.lastCorrect;
      }
    }
    if (update.type === "completion" || (update.type === "snapshot" && Object.hasOwn(update.entry, "completed"))) {
      patch.completed = entry.completed;
    }
    if (update.type === "attempt" || update.type === "incomplete"
      || (update.type === "snapshot" && Object.hasOwn(update.entry, "needsReview"))) {
      patch.needsReview = entry.needsReview;
    }
  }
  return patches;
}
