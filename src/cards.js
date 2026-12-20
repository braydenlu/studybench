import { CARD_RATINGS } from "./progress-patch.js";
import { shuffle } from "./deck.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const BOX_REVIEW_DAYS = { 1: 1, 2: 3 };
export const CARD_STATUS_LABELS = { new: "New", learning: "Learning", known: "Known" };
export const NO_MODULE_FILTER = "__none__";

export function cardGroup(card) {
  return card.group || "Ungrouped";
}

export function cardBox(entry) {
  return entry?.box === 2 ? 2 : entry?.box === 1 ? 1 : 0;
}

export function cardStatus(entry) {
  const box = cardBox(entry);
  if (box === 2) return "known";
  if (box === 1) return "learning";
  return "new";
}

export function rateCard(previous, rating, now = new Date().toISOString()) {
  if (!CARD_RATINGS.includes(rating)) throw new Error(`Unsupported card rating: ${rating}`);
  const timestamp = Date.parse(now);
  if (Number.isNaN(timestamp)) throw new Error("Invalid review time.");
  const previousBox = cardBox(previous);
  let box;
  if (rating === "again" || rating === "hard") box = 1;
  else if (rating === "good") box = Math.min(2, previousBox + 1);
  else box = 2;
  const days = rating === "again" ? 0 : BOX_REVIEW_DAYS[box];
  return {
    box,
    reviews: (previous?.reviews || 0) + 1,
    lapses: (previous?.lapses || 0) + (rating === "again" && previousBox === 2 ? 1 : 0),
    lastRating: rating,
    lastReviewedAt: new Date(timestamp).toISOString(),
    dueAt: new Date(timestamp + days * DAY_MS).toISOString(),
  };
}

export function isCardDue(entry, now = Date.now()) {
  const due = Date.parse(entry?.dueAt);
  const current = typeof now === "number" ? now : Date.parse(now);
  return !Number.isNaN(due) && !Number.isNaN(current) && due <= current;
}

export function cardQueue(cards, { pinIndex = null, shuffled = false, random = Math.random } = {}) {
  const list = [...cards];
  if (!shuffled) return list;
  if (pinIndex === null || pinIndex < 0 || pinIndex >= list.length) return shuffle(list, random);
  const [pinned] = list.splice(pinIndex, 1);
  return [pinned, ...shuffle(list, random)];
}

export function cardCounts(cards, cardProgress) {
  const counts = { new: 0, learning: 0, known: 0 };
  for (const card of cards) {
    counts[cardStatus(cardProgress?.[card.id])] += 1;
  }
  return counts;
}

export function filterCards(cards, cardProgress, filters = {}, now = Date.now()) {
  return cards.filter((card) => {
    if (filters.moduleId && (card.moduleId || NO_MODULE_FILTER) !== filters.moduleId) return false;
    if (filters.topic && card.topic !== filters.topic) return false;
    if (filters.group && cardGroup(card) !== filters.group) return false;
    if (filters.status && cardStatus(cardProgress?.[card.id]) !== filters.status) return false;
    if (filters.due && !isCardDue(cardProgress?.[card.id], now)) return false;
    return true;
  });
}
